import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/src/index.js";
import { handleAsaasWebhook } from "../worker/src/asaas.js";
import {
  JESSICA_FRANCO_PRICE_MINOR,
  JESSICA_FRANCO_TENANT_ID,
  createJessicaFrancoAsaasCharge,
  evaluateJessicaFrancoCycle,
  getJessicaFrancoBillingStatus
} from "../worker/src/jessica-franco-billing.js";

function brMs(isoDate, time = "12:00:00") {
  return Date.parse(`${isoDate}T${time}-03:00`);
}

test("jessica-franco cycle: starts Dec 2026 (R$ 50, day 28) — days 1..24 hidden, 25..27 due_soon, 28 due_today, 29..30 grace_period, 31 locked", () => {
  const baseTenant = {
    billingDayOfMonth: 28,
    billingStartCycle: "2026-12",
    asaasPaidCycles: []
  };

  // Dec 12 -> hidden (upcoming)
  const dec12 = evaluateJessicaFrancoCycle(baseTenant, brMs("2026-12-12"));
  assert.equal(dec12.phase, "upcoming");
  assert.equal(dec12.showNotice, false);
  assert.equal(dec12.locked, false);
  assert.equal(dec12.dueDate, "2026-12-28");

  // Dec 24 -> still hidden
  const dec24 = evaluateJessicaFrancoCycle(baseTenant, brMs("2026-12-24"));
  assert.equal(dec24.phase, "upcoming");
  assert.equal(dec24.showNotice, false);
  assert.equal(dec24.locked, false);

  // Dec 25 -> due_soon (3 days until day 28)
  const dec25 = evaluateJessicaFrancoCycle(baseTenant, brMs("2026-12-25"));
  assert.equal(dec25.phase, "due_soon");
  assert.equal(dec25.showNotice, true);
  assert.equal(dec25.locked, false);
  assert.equal(dec25.daysUntilDue, 3);
  assert.equal(dec25.graceEndsDate, "2026-12-30");
  assert.equal(dec25.lockDate, "2026-12-31");
  assert.match(dec25.headline, /Fechamento do mês chegando/i);

  // Dec 28 -> due_today
  const dec28 = evaluateJessicaFrancoCycle(baseTenant, brMs("2026-12-28"));
  assert.equal(dec28.phase, "due_today");
  assert.equal(dec28.showNotice, true);
  assert.equal(dec28.locked, false);
  assert.equal(dec28.daysUntilDue, 0);

  // Dec 29 -> grace_period (2 extra days remaining: 29 & 30)
  const dec29 = evaluateJessicaFrancoCycle(baseTenant, brMs("2026-12-29"));
  assert.equal(dec29.phase, "grace_period");
  assert.equal(dec29.showNotice, true);
  assert.equal(dec29.locked, false);
  assert.equal(dec29.graceDaysRemaining, 2);
  assert.match(dec29.headline, /Prazo extra de 2 dias antes do bloqueio/i);

  // Dec 30 -> grace_period (1 extra day remaining — last day before lock)
  const dec30 = evaluateJessicaFrancoCycle(baseTenant, brMs("2026-12-30"));
  assert.equal(dec30.phase, "grace_period");
  assert.equal(dec30.showNotice, true);
  assert.equal(dec30.locked, false);
  assert.equal(dec30.graceDaysRemaining, 1);
  assert.match(dec30.headline, /Último dia antes do bloqueio/i);

  // Dec 31 -> locked!
  const dec31 = evaluateJessicaFrancoCycle(baseTenant, brMs("2026-12-31"));
  assert.equal(dec31.phase, "locked");
  assert.equal(dec31.showNotice, true);
  assert.equal(dec31.locked, true);

  // Paid on Dec 26 -> hidden immediately!
  const paidTenant = { ...baseTenant, asaasPaidCycles: ["2026-12"], asaasLastPaidCycle: "2026-12" };
  const paidDec26 = evaluateJessicaFrancoCycle(paidTenant, brMs("2026-12-26"));
  assert.equal(paidDec26.phase, "paid");
  assert.equal(paidDec26.showNotice, false);
  assert.equal(paidDec26.locked, false);
  assert.equal(paidDec26.paid, true);

  // Unpaid Dec 2026 stays locked on Jan 2, 2027
  const jan2Locked = evaluateJessicaFrancoCycle(baseTenant, brMs("2027-01-02"));
  assert.equal(jan2Locked.phase, "locked");
  assert.equal(jan2Locked.locked, true);
  assert.equal(jan2Locked.cycleMonth, "2026-12");
});

test("jessica-franco cycle: handles 28-day Feb (2027), 29-day leap Feb (2028), and 30-day Apr (2027) grace windows accurately", () => {
  // Non-leap February 2027 (28 days): due 2027-02-28 -> grace Mar 1 & Mar 2 -> lock Mar 3
  const febTenant = {
    billingDayOfMonth: 28,
    billingStartCycle: "2026-12",
    asaasPaidCycles: ["2026-12", "2027-01"]
  };
  const feb28 = evaluateJessicaFrancoCycle(febTenant, brMs("2027-02-28"));
  assert.equal(feb28.phase, "due_today");
  assert.equal(feb28.graceEndsDate, "2027-03-02");
  assert.equal(feb28.lockDate, "2027-03-03");

  const mar1 = evaluateJessicaFrancoCycle(febTenant, brMs("2027-03-01"));
  assert.equal(mar1.phase, "grace_period");
  assert.equal(mar1.cycleMonth, "2027-02");
  assert.equal(mar1.locked, false);
  assert.equal(mar1.graceDaysRemaining, 2);

  const mar2 = evaluateJessicaFrancoCycle(febTenant, brMs("2027-03-02"));
  assert.equal(mar2.phase, "grace_period");
  assert.equal(mar2.cycleMonth, "2027-02");
  assert.equal(mar2.locked, false);
  assert.equal(mar2.graceDaysRemaining, 1);
  assert.match(mar2.headline, /Último dia antes do bloqueio/i);

  const mar3 = evaluateJessicaFrancoCycle(febTenant, brMs("2027-03-03"));
  assert.equal(mar3.phase, "locked");
  assert.equal(mar3.cycleMonth, "2027-02");
  assert.equal(mar3.locked, true);

  // Leap February 2028 (29 days): due 2028-02-28 -> grace Feb 29 & Mar 1 -> lock Mar 2
  const leapTenant = {
    billingDayOfMonth: 28,
    billingStartCycle: "2028-02",
    asaasPaidCycles: []
  };
  const feb29 = evaluateJessicaFrancoCycle(leapTenant, brMs("2028-02-29"));
  assert.equal(feb29.phase, "grace_period");
  assert.equal(feb29.graceDaysRemaining, 2);
  assert.equal(feb29.graceEndsDate, "2028-03-01");
  assert.equal(feb29.lockDate, "2028-03-02");

  const leapMar1 = evaluateJessicaFrancoCycle(leapTenant, brMs("2028-03-01"));
  assert.equal(leapMar1.phase, "grace_period");
  assert.equal(leapMar1.graceDaysRemaining, 1);

  const leapMar2 = evaluateJessicaFrancoCycle(leapTenant, brMs("2028-03-02"));
  assert.equal(leapMar2.phase, "locked");
  assert.equal(leapMar2.locked, true);

  // 30-day April 2027: due 2027-04-28 -> grace Apr 29 & Apr 30 -> lock May 1
  const aprTenant = {
    billingDayOfMonth: 28,
    billingStartCycle: "2027-04",
    asaasPaidCycles: []
  };
  const apr30 = evaluateJessicaFrancoCycle(aprTenant, brMs("2027-04-30"));
  assert.equal(apr30.phase, "grace_period");
  assert.equal(apr30.graceDaysRemaining, 1);
  assert.equal(apr30.lockDate, "2027-05-01");

  const may1 = evaluateJessicaFrancoCycle(aprTenant, brMs("2027-05-01"));
  assert.equal(may1.phase, "locked");
  assert.equal(may1.cycleMonth, "2027-04");
  assert.equal(may1.locked, true);
});

test("jessica-franco origin & key protection: blocks disallowed origins (403) and enforces optional panel key (401)", async () => {
  const disallowedRes = await worker.fetch(
    new Request("https://api.example/api/jessica-franco/billing-status", {
      method: "POST",
      headers: { Origin: "https://evil.example", "content-type": "application/json" },
      body: "{}"
    }),
    { ALLOWED_ORIGINS: "https://jessicafranco.alansmsolutions.com" }
  );
  assert.equal(disallowedRes.status, 403);
  assert.equal(disallowedRes.headers.get("access-control-allow-origin"), "null");

  const missingKeyRes = await worker.fetch(
    new Request("https://api.example/api/jessica-franco/billing-status", {
      method: "POST",
      headers: { Origin: "https://jessicafranco.alansmsolutions.com", "content-type": "application/json" },
      body: "{}"
    }),
    {
      ALLOWED_ORIGINS: "https://jessicafranco.alansmsolutions.com",
      JESSICA_FRANCO_PANEL_KEY: "secret-panel-key-123"
    }
  );
  assert.equal(missingKeyRes.status, 401);
  assert.equal(missingKeyRes.headers.get("access-control-allow-origin"), "https://jessicafranco.alansmsolutions.com");
});

test("jessica-franco Asaas charge on Dec 26 creates R$ 50 monthly day-28 subscription and returns Pix QR", async () => {
  const storedTenant = {
    name: { stringValue: "Jéssica Franco Nails" },
    slug: { stringValue: "jessica-franco" },
    status: { stringValue: "active" },
    planId: { stringValue: "jessica-franco-monthly-br" },
    billingDayOfMonth: { integerValue: "28" },
    billingStartCycle: { stringValue: "2026-12" }
  };

  const asaasCalls = [];
  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    const method = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(init.body) : null;

    if (u.includes("api.asaas.com/v3")) {
      const path = u.split("api.asaas.com/v3")[1];
      asaasCalls.push({ method, path, body });
      if (method === "POST" && path === "/customers") {
        return new Response(JSON.stringify({ id: "cus_jessica_1" }), { status: 200 });
      }
      if (method === "POST" && path === "/subscriptions") {
        return new Response(JSON.stringify({ id: "sub_jessica_1", nextDueDate: body.nextDueDate }), { status: 200 });
      }
      if (method === "GET" && path.startsWith("/subscriptions/sub_jessica_1/payments")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "pay_dec_28_1",
                subscription: "sub_jessica_1",
                status: "PENDING",
                value: 50.0,
                dueDate: "2026-12-28",
                invoiceUrl: "https://www.asaas.com/i/pay_dec_28_1"
              }
            ]
          }),
          { status: 200 }
        );
      }
      if (method === "GET" && path === "/payments/pay_dec_28_1/pixQrCode") {
        return new Response(
          JSON.stringify({
            encodedImage: "iVBORw0KGgoAAAANSUhEUg==",
            payload: "00020101021226830014br.gov.bcb.pix2561pix.asaas.com/jessica50",
            expirationDate: "2026-12-29 23:59:59"
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    if (u.endsWith(":beginTransaction")) return new Response(JSON.stringify({ transaction: "tx_jf_1" }), { status: 200 });
    if (u.endsWith(":rollback")) return new Response("{}", { status: 200 });
    if (u.endsWith(":batchGet")) {
      return new Response(
        JSON.stringify([
          {
            found: {
              name: `projects/gen-lang-client-0623364466/databases/(default)/documents/tenants/${JESSICA_FRANCO_TENANT_ID}`,
              fields: storedTenant
            }
          }
        ]),
        { status: 200 }
      );
    }
    if (u.endsWith(":commit")) {
      for (const write of body?.writes || []) {
        if (write.update?.name?.endsWith(`/tenants/${JESSICA_FRANCO_TENANT_ID}`)) {
          Object.assign(storedTenant, write.update.fields || {});
        }
      }
      return new Response("{}", { status: 200 });
    }
    return new Response("{}", { status: 200 });
  };

  const env = {
    ASAAS_API_KEY: "asaas_live_test_key",
    ASAAS_WEBHOOK_TOKEN: "whsec_jessica_123",
    getGoogleAccessToken: async () => "fake-google-token",
    fetchFn: mockFetch
  };

  const charge = await createJessicaFrancoAsaasCharge(
    { payerName: "Jéssica Franco Nails", cpfCnpj: "52998224725" },
    env,
    { nowMs: brMs("2026-12-26") }
  );

  assert.equal(charge.ok, true);
  assert.equal(charge.alreadyPaid, false);
  assert.equal(charge.amountMinor, JESSICA_FRANCO_PRICE_MINOR);
  assert.equal(charge.amountFormatted, "R$ 50,00");
  assert.equal(charge.asaas.pendingPayment.paymentId, "pay_dec_28_1");
  assert.match(charge.asaas.pendingPayment.pixPayload, /jessica50/);

  const custCall = asaasCalls.find((c) => c.method === "POST" && c.path === "/customers");
  assert.equal(custCall.body.email, "jefranco64@gmail.com");

  const subCall = asaasCalls.find((c) => c.method === "POST" && c.path === "/subscriptions");
  assert.equal(subCall.body.value, 50);
  assert.equal(subCall.body.nextDueDate, "2026-12-28");
  assert.equal(subCall.body.billingType, "PIX");
  assert.equal(subCall.body.cycle, "MONTHLY");
  assert.equal(subCall.body.externalReference, "bookei:jessica-franco:jessica-franco-monthly-br");
});

test("jessica-franco cross-month overdue charge on Mar 1 (for unpaid Feb 28) unlocks Feb 2027 via webhook without marking Mar 2027 paid", async () => {
  const storedTenant = {
    name: { stringValue: "Jéssica Franco Nails" },
    slug: { stringValue: "jessica-franco" },
    status: { stringValue: "active" },
    planId: { stringValue: "jessica-franco-monthly-br" },
    billingDayOfMonth: { integerValue: "28" },
    billingStartCycle: { stringValue: "2026-12" },
    asaasPaidCycles: {
      arrayValue: {
        values: [{ stringValue: "2026-12" }, { stringValue: "2027-01" }]
      }
    }
  };

  const asaasCalls = [];
  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    const method = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(init.body) : null;

    if (u.includes("api.asaas.com/v3")) {
      const path = u.split("api.asaas.com/v3")[1];
      asaasCalls.push({ method, path, body });
      if (method === "POST" && path === "/customers") {
        return new Response(JSON.stringify({ id: "cus_jessica_2" }), { status: 200 });
      }
      if (method === "POST" && path === "/subscriptions") {
        return new Response(JSON.stringify({ id: "sub_jessica_2", nextDueDate: body.nextDueDate }), { status: 200 });
      }
      if (method === "POST" && path === "/payments") {
        return new Response(
          JSON.stringify({
            id: "pay_feb_overdue_mar1",
            status: "PENDING",
            value: 50.0,
            dueDate: body.dueDate,
            externalReference: body.externalReference,
            invoiceUrl: "https://www.asaas.com/i/pay_feb_overdue_mar1"
          }),
          { status: 200 }
        );
      }
      if (method === "GET" && path === "/payments/pay_feb_overdue_mar1/pixQrCode") {
        return new Response(
          JSON.stringify({
            encodedImage: "iVBORw0KGgoAAAANSUhEUg==",
            payload: "00020101021226830014br.gov.bcb.pix2561pix.asaas.com/feb-overdue",
            expirationDate: "2027-03-02 23:59:59"
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    if (u.endsWith(":beginTransaction")) return new Response(JSON.stringify({ transaction: "tx_jf_2" }), { status: 200 });
    if (u.endsWith(":rollback")) return new Response("{}", { status: 200 });
    if (u.endsWith(":batchGet")) {
      return new Response(
        JSON.stringify([
          {
            found: {
              name: `projects/gen-lang-client-0623364466/databases/(default)/documents/tenants/${JESSICA_FRANCO_TENANT_ID}`,
              fields: storedTenant
            }
          }
        ]),
        { status: 200 }
      );
    }
    if (u.endsWith(":commit")) {
      for (const write of body?.writes || []) {
        if (write.update?.name?.endsWith(`/tenants/${JESSICA_FRANCO_TENANT_ID}`)) {
          Object.assign(storedTenant, write.update.fields || {});
        }
      }
      return new Response("{}", { status: 200 });
    }
    return new Response("{}", { status: 200 });
  };

  const env = {
    ASAAS_API_KEY: "asaas_live_test_key",
    ASAAS_WEBHOOK_TOKEN: "whsec_jessica_123",
    getGoogleAccessToken: async () => "fake-google-token",
    fetchFn: mockFetch
  };

  // 1. On Mar 1, 2027 (grace day 1 for unpaid Feb 28):
  const charge = await createJessicaFrancoAsaasCharge(
    { payerName: "Jéssica Franco Nails", cpfCnpj: "52998224725" },
    env,
    { nowMs: brMs("2027-03-01") }
  );
  assert.equal(charge.ok, true);
  assert.equal(charge.cycle.cycleMonth, "2027-02");
  assert.equal(charge.cycle.phase, "grace_period");
  assert.equal(charge.cycle.graceDaysRemaining, 2);

  const subCall = asaasCalls.find((c) => c.method === "POST" && c.path === "/subscriptions");
  assert.equal(subCall.body.nextDueDate, "2027-03-28");
  assert.equal(subCall.body.value, 50);

  const oneTimeCall = asaasCalls.find((c) => c.method === "POST" && c.path === "/payments");
  assert.equal(oneTimeCall.body.dueDate, "2027-03-01");
  assert.equal(oneTimeCall.body.value, 50);
  assert.equal(oneTimeCall.body.externalReference, "bookei:jessica-franco:jessica-franco-monthly-br:2027-02");

  // 2. Simulate Asaas webhook PAYMENT_RECEIVED for pay_feb_overdue_mar1 (dueDate 2027-03-01, externalRef :2027-02)
  const origFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  try {
    const whRes = await handleAsaasWebhook(
      new Request("https://api.example/webhooks/asaas", {
        method: "POST",
        headers: { "content-type": "application/json", "asaas-access-token": "whsec_jessica_123" },
        body: JSON.stringify({
          event: "PAYMENT_RECEIVED",
          payment: {
            id: "pay_feb_overdue_mar1",
            customer: "cus_jessica_2",
            value: 50.0,
            dueDate: "2027-03-01",
            externalReference: "bookei:jessica-franco:jessica-franco-monthly-br:2027-02"
          }
        })
      }),
      env,
      null
    );
    assert.equal(whRes.ok, true);
    assert.equal(whRes.tenantId, JESSICA_FRANCO_TENANT_ID);
    assert.equal(whRes.subscriptionStatus, "active");
  } finally {
    globalThis.fetch = origFetch;
  }

  // 3. On Mar 1, Feb 2027 is now paid -> notice disappears (upcoming for Mar 28)
  const mar1After = await getJessicaFrancoBillingStatus(env, { nowMs: brMs("2027-03-01") });
  assert.equal(mar1After.cycle.phase, "upcoming");
  assert.equal(mar1After.cycle.showNotice, false);
  assert.equal(mar1After.cycle.locked, false);
  assert.equal(mar1After.cycle.dueDate, "2027-03-28");

  // 4. On Mar 25, March 2027 is NOT mistakenly marked paid -> due_soon triggers normally!
  const mar25 = await getJessicaFrancoBillingStatus(env, { nowMs: brMs("2027-03-25") });
  assert.equal(mar25.cycle.phase, "due_soon");
  assert.equal(mar25.cycle.showNotice, true);
  assert.equal(mar25.cycle.dueDate, "2027-03-28");
});
