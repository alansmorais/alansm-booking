import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import {
  BLIK_PHONE,
  buildPixBrCode,
  crc16Ccitt,
  evaluateTenantAccess,
  FOUNDER_MAX_SLOTS,
  FOUNDER_MAX_SLOTS_PL,
  FOUNDER_PLAN_ID,
  FOUNDER_PLAN_ID_PL,
  PIX_KEY
} from "../src/billing.js";
import { setupMockBackend } from "./mock-backend.mjs";

const ORIGIN = "https://preview.alansm-booking-preview.pages.dev";

async function callApi(path, body, token, env) {
  return worker.fetch(new Request(`https://api.example/api/${path}`, {
    method: "POST",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      Origin: ORIGIN,
      "content-type": "application/json"
    },
    body: JSON.stringify(body || {})
  }), env);
}

test("billing: buildPixBrCode produces valid EMVCo payload with Pix key 34776327880 and CRC16", () => {
  const payload = buildPixBrCode({ txid: "ASMTEST01", amountMinor: 2000 });
  assert.ok(payload.startsWith("000201"));
  assert.ok(payload.includes("br.gov.bcb.pix"));
  assert.ok(payload.includes(PIX_KEY));
  assert.ok(payload.includes("540520.00"));
  assert.ok(payload.includes("ASMTEST01"));
  assert.ok(payload.includes("6304"));

  const bodyWithoutCrc = payload.slice(0, -4);
  const crc = payload.slice(-4);
  assert.equal(crc, crc16Ccitt(bodyWithoutCrc));
});

test("billing: evaluateTenantAccess enforces 7-day trial expiry and 30-day paid subscription expiry", () => {
  const now = Date.parse("2026-12-15T12:00:00.000Z");

  const activeTrial = evaluateTenantAccess({
    subscriptionStatus: "trialing",
    trialEndsAt: "2026-12-18T12:00:00.000Z"
  }, now);
  assert.equal(activeTrial.allowed, true);
  assert.equal(activeTrial.status, "trialing");
  assert.equal(activeTrial.daysRemaining, 3);

  const expiredTrial = evaluateTenantAccess({
    subscriptionStatus: "trialing",
    trialEndsAt: "2026-12-14T12:00:00.000Z"
  }, now);
  assert.equal(expiredTrial.allowed, false);
  assert.equal(expiredTrial.reason, "trial-expired");

  const activePaid = evaluateTenantAccess({
    subscriptionStatus: "active",
    planId: FOUNDER_PLAN_ID,
    subscriptionEndsAt: "2027-01-14T12:00:00.000Z"
  }, now);
  assert.equal(activePaid.allowed, true);
  assert.equal(activePaid.daysRemaining, 30);

  const expiredPaid = evaluateTenantAccess({
    subscriptionStatus: "active",
    planId: FOUNDER_PLAN_ID,
    subscriptionEndsAt: "2026-12-10T12:00:00.000Z"
  }, now);
  assert.equal(expiredPaid.allowed, false);
  assert.equal(expiredPaid.reason, "subscription-expired");
});

test("billing: expired tenant is blocked (402), can view Pix & report payment (stays blocked), and unlocks after admin approval", async () => {
  const backend = setupMockBackend();
  const env = { ...backend.env, PLATFORM_ADMIN_EMAILS: "alanpkmorais@gmail.com" };

  const ownerToken = backend.createIdToken({ sub: "owner-pix", email: "cliente@barbearia.com" });
  backend.registerUser({ uid: "owner-pix", email: "cliente@barbearia.com", emailVerified: true, displayName: "Carlos Silva" });

  const adminToken = backend.createIdToken({ sub: "admin-uid", email: "alanpkmorais@gmail.com" });
  backend.registerUser({ uid: "admin-uid", email: "alanpkmorais@gmail.com", emailVerified: true, displayName: "Alan Morais" });

  const pastIso = new Date(Date.now() - 2 * 86400000).toISOString();
  backend.seedDocument("tenants/t-locked", {
    name: "Barbearia Teste Pix",
    slug: "barbearia-teste-pix",
    status: "active",
    planId: "trial",
    subscriptionStatus: "trialing",
    trialEndsAt: pastIso,
    timezone: "America/Sao_Paulo",
    currency: "BRL"
  });
  backend.seedDocument("tenantSlugs/barbearia-teste-pix", { tenantId: "t-locked" });
  backend.seedDocument("tenants/t-locked/members/owner-pix", {
    uid: "owner-pix",
    tenantId: "t-locked",
    role: "owner",
    status: "active"
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = backend.mockFetch;
  try {
    // 1. Normal dashboard API is blocked with 402
    const blockedRes = await callApi("getTenantCatalog", { tenantId: "t-locked" }, ownerToken, env);
    assert.equal(blockedRes.status, 402);

    // 2. Public booking page is blocked with 412
    const pubBlocked = await callApi("getPublicBookingPage", { slug: "barbearia-teste-pix" }, null, env);
    assert.equal(pubBlocked.status, 412);

    // 3. Billing status works even while locked and returns Pix key + BR Code + 10 founder slots
    const billingRes = await callApi("getBillingStatus", { tenantId: "t-locked" }, ownerToken, env);
    assert.equal(billingRes.status, 200);
    const billingBody = await billingRes.json();
    assert.equal(billingBody.access.allowed, false);
    assert.equal(billingBody.pix.key, "34776327880");
    assert.equal(billingBody.offer.founderSlotsMax, FOUNDER_MAX_SLOTS);
    assert.equal(billingBody.offer.founderSlotsRemaining, FOUNDER_MAX_SLOTS);
    assert.ok(billingBody.pix.brCode.includes("34776327880"));

    // 4. Reporting Pix payment marks pending_review but MUST NOT unlock the tenant
    const reportRes = await callApi("reportPixPayment", {
      tenantId: "t-locked",
      payerName: "Carlos Silva",
      note: "Pix enviado às 14h"
    }, ownerToken, env);
    assert.equal(reportRes.status, 200);
    const reportBody = await reportRes.json();
    assert.equal(reportBody.paymentStatus, "pending_review");

    const stillBlocked = await callApi("getTenantCatalog", { tenantId: "t-locked" }, ownerToken, env);
    assert.equal(stillBlocked.status, 402);

    // 5. Non-admin gets 403 on admin endpoints
    const nonAdminList = await callApi("adminListTenants", {}, ownerToken, env);
    assert.equal(nonAdminList.status, 403);
    const nonAdminActivate = await callApi("adminUpdateSubscription", {
      tenantId: "t-locked",
      action: "activate",
      days: 30,
      planId: FOUNDER_PLAN_ID
    }, ownerToken, env);
    assert.equal(nonAdminActivate.status, 403);

    // 6. Platform admin lists tenants & sees pending_review
    const adminListRes = await callApi("adminListTenants", {}, adminToken, env);
    assert.equal(adminListRes.status, 200);
    const adminListBody = await adminListRes.json();
    assert.equal(adminListBody.summary.pendingPixReview, 1);
    assert.equal(adminListBody.tenants[0].tenantId, "t-locked");

    // 7. Platform admin activates +30 days -> tenant unlocks immediately!
    const approveRes = await callApi("adminUpdateSubscription", {
      tenantId: "t-locked",
      action: "activate",
      days: 30,
      planId: FOUNDER_PLAN_ID
    }, adminToken, env);
    assert.equal(approveRes.status, 200);

    const unlockedCatalog = await callApi("getTenantCatalog", { tenantId: "t-locked" }, ownerToken, env);
    assert.equal(unlockedCatalog.status, 200);

    const unlockedPublic = await callApi("getPublicBookingPage", { slug: "barbearia-teste-pix" }, null, env);
    assert.equal(unlockedPublic.status, 200);

    // 8. Platform admin can also expire/block again
    const expireRes = await callApi("adminUpdateSubscription", {
      tenantId: "t-locked",
      action: "expire"
    }, adminToken, env);
    assert.equal(expireRes.status, 200);

    const relocked = await callApi("getTenantCatalog", { tenantId: "t-locked" }, ownerToken, env);
    assert.equal(relocked.status, 402);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("billing: enforces strict 10-client limit for founder-20 launch offer", async () => {
  const backend = setupMockBackend();
  const env = { ...backend.env, PLATFORM_ADMIN_EMAILS: "alanpkmorais@gmail.com" };
  const adminToken = backend.createIdToken({ sub: "admin-uid", email: "alanpkmorais@gmail.com" });
  backend.registerUser({ uid: "admin-uid", email: "alanpkmorais@gmail.com", emailVerified: true });

  const futureIso = new Date(Date.now() + 20 * 86400000).toISOString();
  for (let i = 1; i <= FOUNDER_MAX_SLOTS; i++) {
    backend.seedDocument(`tenants/t-founder-${i}`, {
      name: `Founder ${i}`,
      slug: `founder-${i}`,
      status: "active",
      planId: FOUNDER_PLAN_ID,
      subscriptionStatus: "active",
      subscriptionEndsAt: futureIso
    });
  }
  backend.seedDocument("tenants/t-eleventh", {
    name: "Cliente 11",
    slug: "cliente-11",
    status: "active",
    planId: "trial",
    subscriptionStatus: "trialing",
    trialEndsAt: new Date(Date.now() - 86400000).toISOString()
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = backend.mockFetch;
  try {
    // 11th founder-20 activation must fail with 412
    const rejectFounder = await callApi("adminUpdateSubscription", {
      tenantId: "t-eleventh",
      action: "activate",
      days: 30,
      planId: FOUNDER_PLAN_ID
    }, adminToken, env);
    assert.equal(rejectFounder.status, 412);

    // Activating on standard plan still succeeds
    const acceptStandard = await callApi("adminUpdateSubscription", {
      tenantId: "t-eleventh",
      action: "activate",
      days: 30,
      planId: "standard"
    }, adminToken, env);
    assert.equal(acceptStandard.status, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("billing: Polish market tenant uses BLIK (786 847 620, 20 PLN) with independent 10-slot founder-20-pl pool", async () => {
  const backend = setupMockBackend();
  const env = { ...backend.env, PLATFORM_ADMIN_EMAILS: "alanpkmorais@gmail.com" };

  const plOwnerToken = backend.createIdToken({ sub: "owner-pl", email: "marek@barberkrakow.pl" });
  backend.registerUser({ uid: "owner-pl", email: "marek@barberkrakow.pl", emailVerified: true, displayName: "Marek Nowak" });

  const adminToken = backend.createIdToken({ sub: "admin-uid", email: "alanpkmorais@gmail.com" });
  backend.registerUser({ uid: "admin-uid", email: "alanpkmorais@gmail.com", emailVerified: true });

  // Fill all 10 Brazilian slots to verify Polish 10-slot pool is independent
  const futureIso = new Date(Date.now() + 20 * 86400000).toISOString();
  for (let i = 1; i <= FOUNDER_MAX_SLOTS; i++) {
    backend.seedDocument(`tenants/t-br-${i}`, {
      name: `BR Founder ${i}`,
      slug: `br-founder-${i}`,
      market: "br",
      currency: "BRL",
      status: "active",
      planId: FOUNDER_PLAN_ID,
      subscriptionStatus: "active",
      subscriptionEndsAt: futureIso
    });
  }

  backend.seedDocument("tenants/t-pl-locked", {
    name: "Barber Studio Kraków",
    slug: "barber-studio-krakow",
    market: "pl",
    timezone: "Europe/Warsaw",
    currency: "PLN",
    status: "active",
    planId: "trial",
    subscriptionStatus: "trialing",
    trialEndsAt: new Date(Date.now() - 86400000).toISOString()
  });
  backend.seedDocument("tenantSlugs/barber-studio-krakow", { tenantId: "t-pl-locked" });
  backend.seedDocument("tenants/t-pl-locked/members/owner-pl", {
    uid: "owner-pl",
    tenantId: "t-pl-locked",
    role: "owner",
    status: "active"
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = backend.mockFetch;
  try {
    // 1. Expired Polish tenant is blocked with Polish message mentioning BLIK & 786 847 620
    const blockedRes = await callApi("getTenantCatalog", { tenantId: "t-pl-locked" }, plOwnerToken, env);
    assert.equal(blockedRes.status, 402);
    const blockedBody = await blockedRes.json();
    assert.match(blockedBody.error.message, /786 847 620/);
    assert.match(blockedBody.error.message, /BLIK/);

    // 2. Billing status returns BLIK phone 786 847 620, 20 PLN, and 10/10 available Polish founder slots
    const billingRes = await callApi("getBillingStatus", { tenantId: "t-pl-locked" }, plOwnerToken, env);
    assert.equal(billingRes.status, 200);
    const billingBody = await billingRes.json();
    assert.equal(billingBody.market, "pl");
    assert.equal(billingBody.paymentMethod, "blik");
    assert.equal(billingBody.blik.phone, BLIK_PHONE);
    assert.equal(billingBody.blik.phoneFormatted, "786 847 620");
    assert.equal(billingBody.offer.planId, FOUNDER_PLAN_ID_PL);
    assert.equal(billingBody.offer.currency, "PLN");
    assert.equal(billingBody.offer.founderSlotsRemaining, FOUNDER_MAX_SLOTS_PL);

    // 3. Reporting BLIK payment marks pending_review in Polish and keeps tenant locked (402)
    const reportRes = await callApi("reportPixPayment", {
      tenantId: "t-pl-locked",
      payerName: "Marek Nowak",
      note: "Przelew BLIK z mBank"
    }, plOwnerToken, env);
    assert.equal(reportRes.status, 200);
    const reportBody = await reportRes.json();
    assert.equal(reportBody.paymentMethod, "blik");
    assert.match(reportBody.message, /786 847 620/);

    const stillLocked = await callApi("getTenantCatalog", { tenantId: "t-pl-locked" }, plOwnerToken, env);
    assert.equal(stillLocked.status, 402);

    // 4. Admin activates Polish founder-20-pl even though BR slots are 10/10 full
    const approveRes = await callApi("adminUpdateSubscription", {
      tenantId: "t-pl-locked",
      action: "activate",
      days: 30,
      planId: FOUNDER_PLAN_ID_PL
    }, adminToken, env);
    assert.equal(approveRes.status, 200);

    const unlocked = await callApi("getTenantCatalog", { tenantId: "t-pl-locked" }, plOwnerToken, env);
    assert.equal(unlocked.status, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
