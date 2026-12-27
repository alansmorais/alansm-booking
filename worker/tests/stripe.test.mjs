import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  formatMoneyMinor,
  getStripePlansCatalog,
  sanitizeReturnUrl,
  verifyStripeSignature,
  createStripeCheckoutSession,
  createStripePortalSession,
  handleStripeWebhook
} from "../src/stripe.js";

function makeStripeSig(rawBody, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const sig = crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return `t=${timestamp},v1=${sig}`;
}

function makeDoc(name, fieldsObj) {
  const fields = {};
  for (const [k, v] of Object.entries(fieldsObj)) {
    if (typeof v === "string") fields[k] = { stringValue: v };
    else if (typeof v === "number") fields[k] = { integerValue: String(v) };
    else if (typeof v === "boolean") fields[k] = { booleanValue: v };
  }
  return { name: `projects/gen-lang-client-0623364466/databases/(default)/documents/${name}`, fields };
}

test("stripe: plan catalog formats BRL, PLN, NOK, EUR, USD accurately", () => {
  const catalog = getStripePlansCatalog({ founderEligibleBr: true, founderEligiblePl: true });
  assert.equal(catalog.BRL[0].priceMinor, 2000);
  assert.equal(catalog.BRL[0].priceFormatted, "R$ 20,00");
  assert.equal(catalog.BRL[1].priceMinor, 15000);
  assert.equal(catalog.PLN[0].priceMinor, 2000);
  assert.equal(catalog.PLN[1].priceMinor, 9900);
  assert.equal(catalog.NOK[0].priceMinor, 9900);
  assert.equal(catalog.NOK[0].priceFormatted, "99 kr");
  assert.equal(catalog.NOK[1].priceMinor, 29900);
  assert.equal(catalog.EUR[0].priceMinor, 900);
  assert.equal(catalog.EUR[1].priceMinor, 2500);
  assert.equal(catalog.USD[0].priceMinor, 900);
  assert.equal(catalog.USD[1].priceMinor, 2700);
  assert.equal(formatMoneyMinor(9900, "NOK"), "99 kr");
  for (const cur of ["BRL", "PLN", "NOK", "EUR", "USD", "GBP", "AUD", "CAD", "AED"]) {
    assert.ok(Array.isArray(catalog[cur]), `Expected plans for ${cur}`);
    assert.deepEqual(catalog[cur].map((p) => p.tier), ["solo", "studio", "clinic"]);
  }
  assert.equal(catalog.GBP[2].priceFormatted, "£59.00");
  assert.equal(catalog.USD[2].priceFormatted, "$79.00");
  assert.equal(catalog.AED[2].priceFormatted, "AED 289");
});

test("stripe: sanitizeReturnUrl blocks untrusted origins and allows bookei.app.br / alansmsolutions.com", () => {
  assert.equal(sanitizeReturnUrl("https://evil.example/phish"), "https://alansmsolutions.com/bookei/");
  assert.equal(sanitizeReturnUrl("javascript:alert(1)"), "https://alansmsolutions.com/bookei/");
  assert.equal(
    sanitizeReturnUrl("https://alansmsolutions.com/bookei/?foo=1#bar"),
    "https://alansmsolutions.com/bookei/"
  );
  assert.equal(
    sanitizeReturnUrl("https://bookei.app.br/no/"),
    "https://bookei.app.br/no/"
  );
});

test("stripe: verifyStripeSignature validates HMAC-SHA256, rejects tampered body and expired timestamps", async () => {
  const secret = "whsec_test_secret_123456";
  const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const now = Math.floor(Date.now() / 1000);
  const validSig = makeStripeSig(body, secret, now);
  assert.equal(await verifyStripeSignature(body, validSig, secret, now), true);
  assert.equal(await verifyStripeSignature(body + " ", validSig, secret, now), false);
  assert.equal(await verifyStripeSignature(body, validSig, "whsec_wrong", now), false);
  const expiredSig = makeStripeSig(body, secret, now - 400);
  assert.equal(await verifyStripeSignature(body, expiredSig, secret, now), false);
});

test("stripe: createStripeCheckoutSession creates customer + subscription checkout in NOK and persists tenant metadata", async () => {
  const origFetch = globalThis.fetch;
  const calls = [];
  const committedWrites = [];

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    calls.push({ u, method: init.method || "GET", body: init.body });

    if (u.includes(":beginTransaction")) {
      return new Response(JSON.stringify({ transaction: "tx-1" }), { status: 200 });
    }
    if (u.includes(":rollback")) {
      return new Response("{}", { status: 200 });
    }
    if (u.includes(":batchGet")) {
      const reqBody = JSON.parse(init.body || "{}");
      const out = (reqBody.documents || []).map((docPath) => {
        if (docPath.endsWith("tenants/t-oslo")) {
          return { found: makeDoc("tenants/t-oslo", { status: "active", name: "Oslo Barber", slug: "oslo-barber", market: "br", subscriptionStatus: "trialing" }) };
        }
        if (docPath.endsWith("members/uid-1")) {
          return { found: makeDoc("tenants/t-oslo/members/uid-1", { status: "active", role: "owner" }) };
        }
        return { missing: docPath };
      });
      return new Response(JSON.stringify(out), { status: 200 });
    }
    if (u.includes(":commit")) {
      committedWrites.push(JSON.parse(init.body || "{}"));
      return new Response(JSON.stringify({ writeResults: [{}] }), { status: 200 });
    }
    if (u === "https://api.stripe.com/v1/customers") {
      return new Response(JSON.stringify({ id: "cus_oslo_123" }), { status: 200 });
    }
    if (u === "https://api.stripe.com/v1/checkout/sessions") {
      return new Response(JSON.stringify({ id: "cs_test_999", url: "https://checkout.stripe.com/c/pay/cs_test_999" }), { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };

  try {
    const env = {
      STRIPE_SECRET_KEY: "sk_test_123",
      getGoogleAccessToken: async () => "fake-google-token"
    };
    const res = await createStripeCheckoutSession(
      { sub: "uid-1", email: "owner@oslo.no" },
      { tenantId: "t-oslo", currency: "NOK", tier: "studio", returnUrl: "https://alansmsolutions.com/bookei/" },
      env
    );
    assert.equal(res.ok, true);
    assert.equal(res.checkoutUrl, "https://checkout.stripe.com/c/pay/cs_test_999");
    assert.equal(res.currency, "NOK");
    assert.equal(res.amountMinor, 29900);
    assert.equal(res.planId, "studio-no");

    const sessionCall = calls.find((c) => c.u === "https://api.stripe.com/v1/checkout/sessions");
    assert.ok(sessionCall);
    const params = new URLSearchParams(sessionCall.body);
    assert.equal(params.get("mode"), "subscription");
    assert.equal(params.get("customer"), "cus_oslo_123");
    assert.equal(params.get("line_items[0][price_data][currency]"), "nok");
    assert.equal(params.get("line_items[0][price_data][unit_amount]"), "29900");
    assert.equal(params.get("metadata[tenantId]"), "t-oslo");
    assert.equal(committedWrites.length, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("stripe: createStripePortalSession returns Stripe billing portal URL for existing customer", async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes(":beginTransaction")) return new Response(JSON.stringify({ transaction: "tx-p" }), { status: 200 });
    if (u.includes(":rollback")) return new Response("{}", { status: 200 });
    if (u.includes(":batchGet")) {
      const reqBody = JSON.parse(init.body || "{}");
      const out = (reqBody.documents || []).map((docPath) => {
        if (docPath.endsWith("tenants/t-oslo")) {
          return { found: makeDoc("tenants/t-oslo", { status: "active", stripeCustomerId: "cus_oslo_123" }) };
        }
        return { found: makeDoc("tenants/t-oslo/members/uid-1", { status: "active", role: "owner" }) };
      });
      return new Response(JSON.stringify(out), { status: 200 });
    }
    if (u === "https://api.stripe.com/v1/billing_portal/sessions") {
      return new Response(JSON.stringify({ url: "https://billing.stripe.com/p/session/test_1" }), { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };
  try {
    const res = await createStripePortalSession(
      { sub: "uid-1" },
      { tenantId: "t-oslo", returnUrl: "https://alansmsolutions.com/bookei/" },
      { STRIPE_SECRET_KEY: "sk_test_123", getGoogleAccessToken: async () => "tok" }
    );
    assert.equal(res.ok, true);
    assert.equal(res.portalUrl, "https://billing.stripe.com/p/session/test_1");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("stripe: webhook rejects invalid signature (401) and activates tenant idempotently on checkout.session.completed + invoice.paid", async () => {
  const origFetch = globalThis.fetch;
  const webhookSecret = "whsec_unit_test_secret";
  let storedTenant = {
    status: "active",
    name: "Oslo Barber",
    slug: "oslo-barber",
    subscriptionStatus: "expired",
    planId: "solo-no",
    stripeCurrency: "NOK",
    stripeExpectedMinor: 9900
  };

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes(":beginTransaction")) return new Response(JSON.stringify({ transaction: "tx-w" }), { status: 200 });
    if (u.includes(":rollback")) return new Response("{}", { status: 200 });
    if (u.includes(":batchGet")) {
      return new Response(JSON.stringify([{ found: makeDoc("tenants/t-oslo", storedTenant) }]), { status: 200 });
    }
    if (u.includes(":commit")) {
      const body = JSON.parse(init.body || "{}");
      const update = body.writes?.[0]?.update?.fields || {};
      for (const [k, v] of Object.entries(update)) {
        storedTenant[k] = v.stringValue ?? Number(v.integerValue ?? 0);
      }
      return new Response(JSON.stringify({ writeResults: [{}] }), { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };

  try {
    const env = {
      STRIPE_WEBHOOK_SECRET: webhookSecret,
      getGoogleAccessToken: async () => "tok"
    };

    // 1. Invalid signature -> 401
    const badReq = new Request("https://worker.test/webhooks/stripe", {
      method: "POST",
      headers: { "Stripe-Signature": "t=123,v1=deadbeef" },
      body: "{}"
    });
    await assert.rejects(() => handleStripeWebhook(badReq, env), (err) => err.status === 401);

    // 2. Valid checkout.session.completed -> activates tenant
    const event1 = {
      id: "evt_checkout_1",
      type: "checkout.session.completed",
      data: {
        object: {
          mode: "subscription",
          payment_status: "paid",
          client_reference_id: "t-oslo",
          customer: "cus_oslo_123",
          subscription: "sub_oslo_123",
          invoice: "in_001",
          currency: "nok",
          amount_total: 9900,
          metadata: { tenantId: "t-oslo", planId: "solo-no", currency: "NOK" }
        }
      }
    };
    const raw1 = JSON.stringify(event1);
    const req1 = new Request("https://worker.test/webhooks/stripe", {
      method: "POST",
      headers: { "Stripe-Signature": makeStripeSig(raw1, webhookSecret) },
      body: raw1
    });
    const res1 = await handleStripeWebhook(req1, env);
    assert.equal(res1.activated, true);
    assert.equal(storedTenant.subscriptionStatus, "active");
    assert.equal(storedTenant.paymentMethod, "stripe");
    assert.equal(storedTenant.stripeSubscriptionId, "sub_oslo_123");

    // 3. Replay of same event -> idempotent
    const req1Replay = new Request("https://worker.test/webhooks/stripe", {
      method: "POST",
      headers: { "Stripe-Signature": makeStripeSig(raw1, webhookSecret) },
      body: raw1
    });
    const resReplay = await handleStripeWebhook(req1Replay, env);
    assert.equal(resReplay.idempotent, true);

    // 4. Next month invoice.paid -> updates subscriptionEndsAt to exact Stripe period_end
    const futurePeriodEnd = Math.floor(Date.now() / 1000) + 60 * 86400;
    const event2 = {
      id: "evt_inv_2",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_002",
          customer: "cus_oslo_123",
          subscription: "sub_oslo_123",
          currency: "nok",
          amount_paid: 9900,
          parent: { subscription_details: { metadata: { tenantId: "t-oslo", planId: "solo-no", currency: "NOK" } } },
          lines: { data: [{ period: { end: futurePeriodEnd } }] }
        }
      }
    };
    const raw2 = JSON.stringify(event2);
    const req2 = new Request("https://worker.test/webhooks/stripe", {
      method: "POST",
      headers: { "Stripe-Signature": makeStripeSig(raw2, webhookSecret) },
      body: raw2
    });
    const res2 = await handleStripeWebhook(req2, env);
    assert.equal(res2.activated, true);
    assert.equal(res2.subscriptionEndsAt, new Date(futurePeriodEnd * 1000).toISOString());
  } finally {
    globalThis.fetch = origFetch;
  }
});
