import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/src/index.js";
import { adminUpdateSubscription } from "../worker/src/billing.js";
import {
  JESSICA_FRANCO_PLAN_ID,
  JESSICA_FRANCO_PRICE_MINOR,
  JESSICA_FRANCO_TENANT_ID,
  evaluateJessicaFrancoCycle,
  getJessicaFrancoBillingStatus,
  reportJessicaFrancoDirectPix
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

test("jessica-franco direct Pix: returns R$ 50 direct Pix details, reports payment for manual verification without Asaas, and unlocks via Super Admin approval", async () => {
  const storedTenant = {
    name: { stringValue: "Jéssica Franco Nails" },
    slug: { stringValue: "jessica-franco" },
    status: { stringValue: "active" },
    market: { stringValue: "br" },
    planId: { stringValue: JESSICA_FRANCO_PLAN_ID },
    billingDayOfMonth: { integerValue: "28" },
    billingStartCycle: { stringValue: "2026-12" },
    externalStandalone: { booleanValue: true }
  };

  let asaasCalled = false;
  const alertPayloads = [];
  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    const body = init.body ? JSON.parse(init.body) : null;

    if (u.includes("asaas.com")) {
      asaasCalled = true;
      return new Response("Asaas should never be called", { status: 500 });
    }
    if (u.includes("notify.example/webhook")) {
      alertPayloads.push(body);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    if (u.endsWith("/documents/tenants?pageSize=200") || u.includes("/documents/tenants?")) {
      return new Response(
        JSON.stringify({
          documents: [
            {
              name: `projects/gen-lang-client-0623364466/databases/(default)/documents/tenants/${JESSICA_FRANCO_TENANT_ID}`,
              fields: storedTenant
            }
          ]
        }),
        { status: 200 }
      );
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
    ADMIN_NOTIFY_WEBHOOK_URL: "https://notify.example/webhook",
    PLATFORM_ADMIN_EMAILS: "alanpkmorais@gmail.com",
    getGoogleAccessToken: async () => "fake-google-token",
    fetchFn: mockFetch
  };

  // 1. Check status on Dec 29, 2026 (grace period day 1)
  const statusBefore = await getJessicaFrancoBillingStatus(env, { nowMs: brMs("2026-12-29") });
  assert.equal(statusBefore.ok, true);
  assert.equal(statusBefore.paymentMode, "direct_pix");
  assert.equal(statusBefore.paymentStatus, "none");
  assert.equal(statusBefore.amountMinor, JESSICA_FRANCO_PRICE_MINOR);
  assert.equal(statusBefore.amountFormatted, "R$ 50,00");
  assert.equal(statusBefore.cycle.phase, "grace_period");
  assert.equal(statusBefore.cycle.showNotice, true);
  assert.equal(statusBefore.cycle.locked, false);
  assert.equal(statusBefore.pix.key, "34776327880");
  assert.equal(statusBefore.pix.keyFormatted, "347.763.278-80");
  assert.equal(statusBefore.pix.amountFormatted, "R$ 50,00");
  assert.equal(statusBefore.pix.txid, "JESSICA202612");
  assert.match(statusBefore.pix.brCode, /^000201/);
  assert.match(statusBefore.pix.brCode, /34776327880/);
  assert.match(statusBefore.pix.brCode, /540550\.00/);

  // 2. Report direct Pix payment -> pending_review + admin webhook alert with R$ 50,00, ZERO Asaas calls
  const pendingPromises = [];
  const ctx = { waitUntil: (p) => pendingPromises.push(p) };
  const origFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  try {
    const report = await reportJessicaFrancoDirectPix(
      { payerName: "Jéssica Franco", note: "Pix enviado pelo Nubank" },
      env,
      { nowMs: brMs("2026-12-29"), ctx }
    );
    await Promise.all(pendingPromises);

    assert.equal(asaasCalled, false);
    assert.equal(report.ok, true);
    assert.equal(report.alreadyPaid, false);
    assert.equal(report.paymentMode, "direct_pix");
    assert.equal(report.paymentStatus, "pending_review");
    assert.equal(storedTenant.paymentReportedCycle.stringValue, "2026-12");
    assert.equal(alertPayloads.length, 1);
    assert.match(alertPayloads[0].origem, /R\$ 50,00/);
    assert.match(alertPayloads[0].message, /JESSICA202612/);

    // 3. Status reflects pending_review until Alan approves
    const statusPending = await getJessicaFrancoBillingStatus(env, { nowMs: brMs("2026-12-29") });
    assert.equal(statusPending.paymentStatus, "pending_review");
    assert.equal(statusPending.cycle.paid, false);

    // 4. Alan approves in Bookei Super Admin (even if UI sends default planId: "founder-20")
    const approval = await adminUpdateSubscription(
      { sub: "admin_uid_1", email: "alanpkmorais@gmail.com", email_verified: true },
      { tenantId: JESSICA_FRANCO_TENANT_ID, action: "activate", days: 30, planId: "founder-20" },
      env,
      { nowMs: brMs("2026-12-29") }
    );
    assert.equal(approval.ok, true);
    assert.equal(approval.planId, JESSICA_FRANCO_PLAN_ID);
    assert.equal(approval.asaasLastPaidCycle, "2026-12");
    assert.deepEqual(approval.asaasPaidCycles, ["2026-12"]);
    assert.equal(approval.paymentReportedCycle, "");

    // 5. Status on Dec 29 is immediately paid & hidden
    const statusPaid = await getJessicaFrancoBillingStatus(env, { nowMs: brMs("2026-12-29") });
    assert.equal(statusPaid.paymentStatus, "approved");
    assert.equal(statusPaid.cycle.phase, "paid");
    assert.equal(statusPaid.cycle.showNotice, false);
    assert.equal(statusPaid.cycle.locked, false);

    // 6. Next month Jan 25, 2027 triggers due_soon normally (not prematurely marked paid!)
    const jan25 = await getJessicaFrancoBillingStatus(env, { nowMs: brMs("2027-01-25") });
    assert.equal(jan25.paymentStatus, "none");
    assert.equal(jan25.cycle.phase, "due_soon");
    assert.equal(jan25.cycle.showNotice, true);
    assert.equal(jan25.cycle.dueDate, "2027-01-28");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("jessica-franco cross-month manual approval on Mar 1 (for unpaid Feb 28) unlocks Feb 2027 without marking Mar 2027 paid", async () => {
  const storedTenant = {
    name: { stringValue: "Jéssica Franco Nails" },
    slug: { stringValue: "jessica-franco" },
    status: { stringValue: "active" },
    market: { stringValue: "br" },
    planId: { stringValue: JESSICA_FRANCO_PLAN_ID },
    billingDayOfMonth: { integerValue: "28" },
    billingStartCycle: { stringValue: "2026-12" },
    externalStandalone: { booleanValue: true },
    asaasPaidCycles: {
      arrayValue: {
        values: [{ stringValue: "2026-12" }, { stringValue: "2027-01" }]
      }
    }
  };

  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    const body = init.body ? JSON.parse(init.body) : null;
    if (u.endsWith("/documents/tenants?pageSize=200") || u.includes("/documents/tenants?")) {
      return new Response(
        JSON.stringify({
          documents: [
            {
              name: `projects/gen-lang-client-0623364466/databases/(default)/documents/tenants/${JESSICA_FRANCO_TENANT_ID}`,
              fields: storedTenant
            }
          ]
        }),
        { status: 200 }
      );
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
    PLATFORM_ADMIN_EMAILS: "alanpkmorais@gmail.com",
    getGoogleAccessToken: async () => "fake-google-token",
    fetchFn: mockFetch
  };

  const origFetch = globalThis.fetch;
  globalThis.fetch = mockFetch;
  try {
    // 1. On Mar 1, 2027 (grace day 1 for unpaid Feb 28), Alan approves manually even without prior report
    const approval = await adminUpdateSubscription(
      { sub: "admin_uid_1", email: "alanpkmorais@gmail.com", email_verified: true },
      { tenantId: JESSICA_FRANCO_TENANT_ID, action: "activate", days: 30 },
      env,
      { nowMs: brMs("2027-03-01") }
    );
    assert.equal(approval.asaasLastPaidCycle, "2027-02");
    assert.deepEqual(approval.asaasPaidCycles, ["2026-12", "2027-01", "2027-02"]);

    // 2. On Mar 1, Feb 2027 is now paid -> notice disappears (upcoming for Mar 28)
    const mar1After = await getJessicaFrancoBillingStatus(env, { nowMs: brMs("2027-03-01") });
    assert.equal(mar1After.cycle.phase, "upcoming");
    assert.equal(mar1After.cycle.showNotice, false);
    assert.equal(mar1After.cycle.locked, false);
    assert.equal(mar1After.cycle.dueDate, "2027-03-28");

    // 3. On Mar 25, March 2027 is NOT mistakenly marked paid -> due_soon triggers normally!
    const mar25 = await getJessicaFrancoBillingStatus(env, { nowMs: brMs("2027-03-25") });
    assert.equal(mar25.cycle.phase, "due_soon");
    assert.equal(mar25.cycle.showNotice, true);
    assert.equal(mar25.cycle.dueDate, "2027-03-28");
  } finally {
    globalThis.fetch = origFetch;
  }
});
