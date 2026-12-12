import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/src/index.js";
import { handleAsaasWebhook } from "../worker/src/asaas.js";
import {
  ESPACO_ANGELICA_PRICE_MINOR,
  ESPACO_ANGELICA_TENANT_ID,
  createEspacoAngelicaAsaasCharge,
  evaluateEspacoAngelicaCycle,
  getEspacoAngelicaBillingStatus,
  resetOwnerTokenVerificationCache
} from "../worker/src/espaco-angelica-billing.js";

function brMs(isoDate, time = "12:00:00") {
  return Date.parse(`${isoDate}T${time}-03:00`);
}

test("espaco-angelica cycle: Dec 2026 is paid/hidden; from Jan 2027 days 1..6 hidden, 7..10 due_soon/due_today, 11..12 grace_period, 13+ locked", () => {
  // December 2026 is already paid — MUST NOT show notice or lock on Dec 12/13 even if doc had old start cycle
  const dec12 = evaluateEspacoAngelicaCycle({ billingStartCycle: "2026-12", asaasPaidCycles: [] }, brMs("2026-12-12"));
  assert.equal(dec12.showNotice, false);
  assert.equal(dec12.locked, false);
  const dec13 = evaluateEspacoAngelicaCycle({ billingStartCycle: "2026-12", asaasPaidCycles: [] }, brMs("2026-12-13"));
  assert.equal(dec13.showNotice, false);
  assert.equal(dec13.locked, false);

  const baseTenant = {
    billingDayOfMonth: 10,
    billingStartCycle: "2027-01",
    asaasPaidCycles: ["2026-12"]
  };

  // Jan 6 -> hidden (upcoming)
  const day6 = evaluateEspacoAngelicaCycle(baseTenant, brMs("2027-01-06"));
  assert.equal(day6.phase, "upcoming");
  assert.equal(day6.showNotice, false);
  assert.equal(day6.locked, false);

  // Jan 7 -> due_soon (3 days until day 10)
  const day7 = evaluateEspacoAngelicaCycle(baseTenant, brMs("2027-01-07"));
  assert.equal(day7.phase, "due_soon");
  assert.equal(day7.showNotice, true);
  assert.equal(day7.locked, false);
  assert.equal(day7.daysUntilDue, 3);
  assert.match(day7.headline, /Fechamento do mês chegando/i);

  // Jan 10 -> due_today
  const day10 = evaluateEspacoAngelicaCycle(baseTenant, brMs("2027-01-10"));
  assert.equal(day10.phase, "due_today");
  assert.equal(day10.showNotice, true);
  assert.equal(day10.locked, false);
  assert.equal(day10.daysUntilDue, 0);

  // Jan 11 -> grace_period (2 extra days remaining: 11 & 12)
  const day11 = evaluateEspacoAngelicaCycle(baseTenant, brMs("2027-01-11"));
  assert.equal(day11.phase, "grace_period");
  assert.equal(day11.showNotice, true);
  assert.equal(day11.locked, false);
  assert.equal(day11.graceDaysRemaining, 2);
  assert.match(day11.headline, /Prazo extra de 2 dias antes do bloqueio/i);

  // Jan 12 -> grace_period (1 extra day remaining — last day before lock)
  const day12 = evaluateEspacoAngelicaCycle(baseTenant, brMs("2027-01-12"));
  assert.equal(day12.phase, "grace_period");
  assert.equal(day12.showNotice, true);
  assert.equal(day12.locked, false);
  assert.equal(day12.graceDaysRemaining, 1);
  assert.match(day12.headline, /Último dia antes do bloqueio/i);

  // Jan 13 -> locked!
  const day13 = evaluateEspacoAngelicaCycle(baseTenant, brMs("2027-01-13"));
  assert.equal(day13.phase, "locked");
  assert.equal(day13.showNotice, true);
  assert.equal(day13.locked, true);

  // Paid on Jan 8 -> hidden immediately!
  const paidTenant = { ...baseTenant, asaasPaidCycles: ["2026-12", "2027-01"], asaasLastPaidCycle: "2027-01" };
  const paidDay8 = evaluateEspacoAngelicaCycle(paidTenant, brMs("2027-01-08"));
  assert.equal(paidDay8.phase, "paid");
  assert.equal(paidDay8.showNotice, false);
  assert.equal(paidDay8.locked, false);
  assert.equal(paidDay8.paid, true);

  // Manual Super Admin activation (+30d on Jan 12 -> ends Feb 11) marks Jan paid but still triggers Feb 7..10
  const manualApprovedTenant = {
    billingDayOfMonth: 10,
    billingStartCycle: "2027-01",
    subscriptionStatus: "active",
    subscriptionEndsAt: "2027-02-11T15:00:00.000Z"
  };
  assert.equal(evaluateEspacoAngelicaCycle(manualApprovedTenant, brMs("2027-01-12")).paid, true);
  assert.equal(evaluateEspacoAngelicaCycle(manualApprovedTenant, brMs("2027-02-07")).phase, "due_soon");

  // Unpaid Jan 2027 stays locked even on days 1..6 of Feb 2027
  const unpaidJanTenant = { billingDayOfMonth: 10, billingStartCycle: "2027-01", asaasPaidCycles: ["2026-12"] };
  const feb2Locked = evaluateEspacoAngelicaCycle(unpaidJanTenant, brMs("2027-02-02"));
  assert.equal(feb2Locked.phase, "locked");
  assert.equal(feb2Locked.locked, true);
  assert.equal(feb2Locked.cycleMonth, "2027-01");
});

test("espaco-angelica auth: rejects missing token (401), professional token Angelina (403), and allows owner token", async () => {
  resetOwnerTokenVerificationCache();

  // 1. Missing Authorization header -> 401 via worker.fetch
  const noAuthRes = await worker.fetch(
    new Request("https://api.example/api/espaco-angelica/billing-status", {
      method: "POST",
      headers: { Origin: "https://espacoangelica.alansmsolutions.com", "content-type": "application/json" },
      body: "{}"
    }),
    { ALLOWED_ORIGINS: "https://espacoangelica.alansmsolutions.com" }
  );
  assert.equal(noAuthRes.status, 401);
  assert.equal(noAuthRes.headers.get("access-control-allow-origin"), "https://espacoangelica.alansmsolutions.com");

  // 2. Angelina professional token -> Apps Script returns FORBIDDEN_FOR_PROFESSIONAL -> 403
  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("script.google.com")) {
      const parsed = JSON.parse(init.body || "{}");
      if (parsed.token === "angelina-prof-token-12345") {
        return new Response(
          JSON.stringify({ status: "error", success: false, code: "FORBIDDEN_FOR_PROFESSIONAL", message: "Acesso restrito à administradora titular." }),
          { status: 200 }
        );
      }
      if (parsed.token === "angelica-owner-token-99999") {
        return new Response(JSON.stringify({ status: "success", success: true, configured: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ status: "error", message: "Sessão inválida" }), { status: 200 });
    }
    if (u.endsWith(":beginTransaction")) return new Response(JSON.stringify({ transaction: "tx_1" }), { status: 200 });
    if (u.endsWith(":rollback") || u.endsWith(":commit")) return new Response("{}", { status: 200 });
    if (u.endsWith(":batchGet")) {
      return new Response(
        JSON.stringify([
          {
            found: {
              name: `projects/gen-lang-client-0623364466/databases/(default)/documents/tenants/${ESPACO_ANGELICA_TENANT_ID}`,
              fields: {
                name: { stringValue: "Espaço Angélica do Carmo" },
                billingDayOfMonth: { integerValue: "10" },
                billingStartCycle: { stringValue: "2027-01" }
              }
            }
          }
        ]),
        { status: 200 }
      );
    }
    return new Response("{}", { status: 200 });
  };

  const env = {
    ASAAS_API_KEY: "asaas_test_key",
    getGoogleAccessToken: async () => "fake-token",
    fetchFn: mockFetch
  };

  await assert.rejects(
    () => getEspacoAngelicaBillingStatus("angelina-prof-token-12345", env, { nowMs: brMs("2027-01-12") }),
    (err) => err.status === 403 && err.code === "permission-denied"
  );

  const ownerDecResult = await getEspacoAngelicaBillingStatus("angelica-owner-token-99999", env, { nowMs: brMs("2026-12-12") });
  assert.equal(ownerDecResult.ok, true);
  assert.equal(ownerDecResult.cycle.showNotice, false);
  assert.equal(ownerDecResult.cycle.locked, false);

  const ownerResult = await getEspacoAngelicaBillingStatus("angelica-owner-token-99999", env, { nowMs: brMs("2027-01-12") });
  assert.equal(ownerResult.ok, true);
  assert.equal(ownerResult.amountMinor, ESPACO_ANGELICA_PRICE_MINOR);
  assert.equal(ownerResult.amountFormatted, "R$ 150,00");
  assert.equal(ownerResult.cycle.phase, "grace_period");
  assert.equal(ownerResult.cycle.showNotice, true);
  assert.equal(ownerResult.cycle.locked, false);
});

test("espaco-angelica Asaas charge on Jan 12 creates overdue one-time Pix + Feb 10 recurring subscription, and webhook unlocks immediately", async () => {
  resetOwnerTokenVerificationCache();

  const storedTenant = {
    name: { stringValue: "Espaço Angélica do Carmo" },
    slug: { stringValue: "espaco-angelica" },
    status: { stringValue: "active" },
    planId: { stringValue: "studio-br" },
    billingDayOfMonth: { integerValue: "10" },
    billingStartCycle: { stringValue: "2027-01" }
  };

  const asaasCalls = [];
  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    const method = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(init.body) : null;

    if (u.includes("script.google.com")) {
      return new Response(JSON.stringify({ status: "success", success: true }), { status: 200 });
    }
    if (u.includes("api.asaas.com/v3")) {
      const path = u.split("api.asaas.com/v3")[1];
      asaasCalls.push({ method, path, body });
      if (method === "POST" && path === "/customers") {
        return new Response(JSON.stringify({ id: "cus_angelica_1" }), { status: 200 });
      }
      if (method === "POST" && path === "/subscriptions") {
        return new Response(JSON.stringify({ id: "sub_angelica_1", nextDueDate: body.nextDueDate }), { status: 200 });
      }
      if (method === "POST" && path === "/payments") {
        return new Response(
          JSON.stringify({
            id: "pay_jan_overdue_1",
            status: "PENDING",
            value: 150.0,
            dueDate: body.dueDate,
            invoiceUrl: "https://www.asaas.com/i/pay_jan_overdue_1"
          }),
          { status: 200 }
        );
      }
      if (method === "GET" && path === "/payments/pay_jan_overdue_1/pixQrCode") {
        return new Response(
          JSON.stringify({
            encodedImage: "iVBORw0KGgoAAAANSUhEUg==",
            payload: "00020101021226830014br.gov.bcb.pix2561pix.asaas.com/jan12",
            expirationDate: "2027-01-13 23:59:59"
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    if (u.endsWith(":beginTransaction")) return new Response(JSON.stringify({ transaction: "tx_2" }), { status: 200 });
    if (u.endsWith(":rollback")) return new Response("{}", { status: 200 });
    if (u.endsWith(":batchGet")) {
      return new Response(
        JSON.stringify([
          {
            found: {
              name: `projects/gen-lang-client-0623364466/databases/(default)/documents/tenants/${ESPACO_ANGELICA_TENANT_ID}`,
              fields: storedTenant
            }
          }
        ]),
        { status: 200 }
      );
    }
    if (u.endsWith(":commit")) {
      for (const write of body?.writes || []) {
        if (write.update?.name?.endsWith(`/tenants/${ESPACO_ANGELICA_TENANT_ID}`)) {
          Object.assign(storedTenant, write.update.fields || {});
        }
      }
      return new Response("{}", { status: 200 });
    }
    return new Response("{}", { status: 200 });
  };

  const env = {
    ASAAS_API_KEY: "asaas_live_test_key",
    ASAAS_WEBHOOK_TOKEN: "whsec_angelica_123",
    getGoogleAccessToken: async () => "fake-google-token",
    fetchFn: mockFetch
  };

  // 1. Generate charge on Jan 12 (past Jan 10):
  // Must create recurring subscription starting 2027-02-10 + immediate one-time Pix for 2027-01-12
  const charge = await createEspacoAngelicaAsaasCharge(
    "angelica-owner-token-valid",
    { payerName: "Espaço Angélica do Carmo", cpfCnpj: "52998224725" },
    env,
    { nowMs: brMs("2027-01-12") }
  );
  assert.equal(charge.ok, true);
  assert.equal(charge.alreadyPaid, false);
  assert.equal(charge.asaas.pendingPayment.paymentId, "pay_jan_overdue_1");
  assert.equal(charge.asaas.pendingPayment.encodedImage, "iVBORw0KGgoAAAANSUhEUg==");
  assert.match(charge.asaas.pendingPayment.pixPayload, /pix\.asaas\.com/);

  const subCall = asaasCalls.find((c) => c.method === "POST" && c.path === "/subscriptions");
  assert.equal(subCall.body.nextDueDate, "2027-02-10");
  assert.equal(subCall.body.value, 150);
  assert.equal(subCall.body.billingType, "PIX");
  assert.equal(subCall.body.cycle, "MONTHLY");

  const oneTimeCall = asaasCalls.find((c) => c.method === "POST" && c.path === "/payments");
  assert.equal(oneTimeCall.body.dueDate, "2027-01-12");
  assert.equal(oneTimeCall.body.value, 150);
  assert.equal(oneTimeCall.body.externalReference, "bookei:espaco-angelica:studio-br");

  // 2. Simulate Asaas webhook PAYMENT_RECEIVED for pay_jan_overdue_1
  const origFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  try {
    const whRes = await handleAsaasWebhook(
      new Request("https://api.example/webhooks/asaas", {
        method: "POST",
        headers: { "content-type": "application/json", "asaas-access-token": "whsec_angelica_123" },
        body: JSON.stringify({
          event: "PAYMENT_RECEIVED",
          payment: {
            id: "pay_jan_overdue_1",
            customer: "cus_angelica_1",
            value: 150.0,
            dueDate: "2027-01-12",
            externalReference: "bookei:espaco-angelica:studio-br"
          }
        })
      }),
      env,
      null
    );
    assert.equal(whRes.ok, true);
    assert.equal(whRes.tenantId, ESPACO_ANGELICA_TENANT_ID);
    assert.equal(whRes.subscriptionStatus, "active");
  } finally {
    globalThis.fetch = origFetch;
  }

  // 3. Re-checking status on Jan 12 now shows PAID & hidden!
  const afterPaid = await getEspacoAngelicaBillingStatus("angelica-owner-token-valid", env, { nowMs: brMs("2027-01-12") });
  assert.equal(afterPaid.cycle.phase, "paid");
  assert.equal(afterPaid.cycle.showNotice, false);
  assert.equal(afterPaid.cycle.locked, false);

  // 4. Next month Feb 7 triggers due_soon again!
  const nextMonthDay7 = await getEspacoAngelicaBillingStatus("angelica-owner-token-valid", env, { nowMs: brMs("2027-02-07") });
  assert.equal(nextMonthDay7.cycle.phase, "due_soon");
  assert.equal(nextMonthDay7.cycle.showNotice, true);
  assert.equal(nextMonthDay7.cycle.dueDate, "2027-02-10");
});
