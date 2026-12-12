import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidCpfCnpj,
  maskCpfCnpj,
  parseExternalReference,
  getAsaasBaseUrl,
  getBrPlansCatalog,
  handleAsaasWebhook
} from "../worker/src/asaas.js";

test("asaas: validates Brazilian CPF and CNPJ check digits accurately", () => {
  assert.equal(isValidCpfCnpj("52998224725"), true);
  assert.equal(isValidCpfCnpj("529.982.247-25"), true);
  assert.equal(isValidCpfCnpj("11111111111"), false);
  assert.equal(isValidCpfCnpj("52998224720"), false);
  assert.equal(isValidCpfCnpj("11222333000181"), true);
  assert.equal(isValidCpfCnpj("11.222.333/0001-81"), true);
  assert.equal(isValidCpfCnpj("11222333000180"), false);
  assert.equal(maskCpfCnpj("52998224725"), "529.***.***-25");
  assert.equal(maskCpfCnpj("11222333000181"), "11.***.***/0001-81");
});

test("asaas: switches between production and sandbox base URLs cleanly", () => {
  assert.equal(getAsaasBaseUrl({}), "https://api.asaas.com/v3");
  assert.equal(getAsaasBaseUrl({ ASAAS_ENV: "production" }), "https://api.asaas.com/v3");
  assert.equal(getAsaasBaseUrl({ ASAAS_ENV: "sandbox" }), "https://api-sandbox.asaas.com/v3");
});

test("asaas: parses externalReference and exposes BR Solo/Studio catalog", () => {
  assert.deepEqual(parseExternalReference("bookei:ten_abc123:studio-br"), {
    tenantId: "ten_abc123",
    planId: "studio-br"
  });
  assert.equal(parseExternalReference("invalid-ref"), null);

  const founderCatalog = getBrPlansCatalog({ founderEligible: true });
  assert.equal(founderCatalog[0].id, "founder-20");
  assert.equal(founderCatalog[0].priceMinor, 2000);
  assert.equal(founderCatalog[1].id, "studio-br");
  assert.equal(founderCatalog[1].priceMinor, 15000);

  const regularCatalog = getBrPlansCatalog({ founderEligible: false });
  assert.equal(regularCatalog[0].id, "solo-br");
  assert.equal(regularCatalog[0].priceMinor, 2900);
});

test("asaas webhook: rejects missing or invalid asaas-access-token with 401", async () => {
  const req = new Request("https://worker.example/webhooks/asaas", {
    method: "POST",
    headers: { "content-type": "application/json", "asaas-access-token": "wrong-token" },
    body: JSON.stringify({ event: "PAYMENT_RECEIVED", payment: { id: "pay_1" } })
  });
  await assert.rejects(
    () => handleAsaasWebhook(req, { ASAAS_WEBHOOK_TOKEN: "expected-secret-123" }),
    (err) => err.status === 401 && err.code === "unauthenticated"
  );
});

test("asaas webhook: activates tenant +30d on PAYMENT_RECEIVED and ignores duplicate deliveries", async () => {
  let committedWrites = [];
  let savedConfirmedPaymentId = "";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith(":beginTransaction")) {
      return new Response(JSON.stringify({ transaction: "tx_mock_1" }), { status: 200 });
    }
    if (u.endsWith(":rollback")) {
      return new Response("{}", { status: 200 });
    }
    if (u.endsWith(":commit")) {
      const body = JSON.parse(init.body);
      committedWrites.push(...(body.writes || []));
      savedConfirmedPaymentId = "pay_asaas_999";
      return new Response("{}", { status: 200 });
    }
    if (u.endsWith(":batchGet")) {
      return new Response(
        JSON.stringify([
          {
            found: {
              name: "projects/gen-lang-client-0623364466/databases/(default)/documents/tenants/ten_barber1",
              fields: {
                status: { stringValue: "active" },
                name: { stringValue: "Barbearia Modelo" },
                slug: { stringValue: "barbearia-modelo" },
                subscriptionStatus: { stringValue: "expired" },
                asaasLastConfirmedPaymentId: { stringValue: savedConfirmedPaymentId }
              }
            }
          }
        ]),
        { status: 200 }
      );
    }
    return new Response("{}", { status: 200 });
  };

  try {
    const env = {
      ASAAS_WEBHOOK_TOKEN: "whsec_test_999",
      getGoogleAccessToken: async () => "fake-google-token"
    };
    const makeReq = () =>
      new Request("https://worker.example/webhooks/asaas", {
        method: "POST",
        headers: { "content-type": "application/json", "asaas-access-token": "whsec_test_999" },
        body: JSON.stringify({
          event: "PAYMENT_RECEIVED",
          payment: {
            id: "pay_asaas_999",
            customer: "cus_123",
            subscription: "sub_123",
            value: 20.0,
            externalReference: "bookei:ten_barber1:founder-20"
          }
        })
      });

    // First delivery activates tenant
    const first = await handleAsaasWebhook(makeReq(), env, null);
    assert.equal(first.ok, true);
    assert.equal(first.tenantId, "ten_barber1");
    assert.equal(first.planId, "founder-20");
    assert.equal(first.subscriptionStatus, "active");
    assert.ok(Date.parse(first.subscriptionEndsAt) > Date.now() + 29 * 86400000);
    assert.ok(committedWrites.length >= 2);

    // Duplicate delivery is safely ignored (idempotent)
    const countBefore = committedWrites.length;
    const second = await handleAsaasWebhook(makeReq(), env, null);
    assert.equal(second.ok, true);
    assert.equal(second.duplicate, true);
    assert.equal(committedWrites.length, countBefore);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
