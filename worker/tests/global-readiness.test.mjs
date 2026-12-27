import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { setupMockBackend } from "./mock-backend.mjs";
import { resolveTenantRegion, billingCurrencyFor } from "../src/markets.js";
import { tierFromPlanId, professionalLimit } from "../src/plans.js";
import { evaluateTenantAccess, getBillingStatus } from "../src/billing.js";
import { createStripeCheckoutSession } from "../src/stripe.js";
import { runReminders } from "../src/customer-flow.js";
import { signManageToken } from "../src/manage-link.js";

function futureSlotMs(daysAhead = 3, hour = 10, minute = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  d.setUTCHours(hour, minute, 0, 0);
  return d.getTime();
}

function futureDateStr(daysAhead = 3) {
  return new Date(futureSlotMs(daysAhead, 12, 0)).toISOString().slice(0, 10);
}

const fullDaySchedule = {
  "0": [{ start: "08:00", end: "20:00", breaks: [] }],
  "1": [{ start: "08:00", end: "20:00", breaks: [] }],
  "2": [{ start: "08:00", end: "20:00", breaks: [] }],
  "3": [{ start: "08:00", end: "20:00", breaks: [] }],
  "4": [{ start: "08:00", end: "20:00", breaks: [] }],
  "5": [{ start: "08:00", end: "20:00", breaks: [] }],
  "6": [{ start: "08:00", end: "20:00", breaks: [] }]
};

test("markets: resolveTenantRegion handles GB, NO, AE, PL, BR, explicit overrides, and non-BR timezone without country", () => {
  const gb = resolveTenantRegion({ country: "GB" });
  assert.equal(gb.market, "intl");
  assert.equal(gb.timezone, "Europe/London");
  assert.equal(gb.currency, "GBP");
  assert.equal(gb.lang, "en");

  const no = resolveTenantRegion({ country: "NO" });
  assert.equal(no.market, "intl");
  assert.equal(no.timezone, "Europe/Oslo");
  assert.equal(no.currency, "NOK");
  assert.equal(no.lang, "no");

  const ae = resolveTenantRegion({ country: "AE" });
  assert.equal(ae.market, "intl");
  assert.equal(ae.timezone, "Asia/Dubai");
  assert.equal(ae.currency, "AED");

  const pl = resolveTenantRegion({ country: "PL" });
  assert.equal(pl.market, "pl");
  assert.equal(pl.currency, "PLN");
  assert.equal(pl.lang, "pl");

  const br = resolveTenantRegion({ country: "BR" });
  assert.equal(br.market, "br");
  assert.equal(br.currency, "BRL");
  assert.equal(br.lang, "pt");

  // Explicit timezone overrides country default.
  const gbOverride = resolveTenantRegion({ country: "US", timezone: "America/Los_Angeles" });
  assert.equal(gbOverride.market, "intl");
  assert.equal(gbOverride.timezone, "America/Los_Angeles");
  assert.equal(gbOverride.currency, "USD");

  // Non-Brazil timezone/currency with no country resolves to intl.
  const noCountryIntl = resolveTenantRegion({ timezone: "Europe/Lisbon", currency: "EUR" });
  assert.equal(noCountryIntl.market, "intl");
  assert.equal(noCountryIntl.timezone, "Europe/Lisbon");
  assert.equal(noCountryIntl.currency, "EUR");

  // Empty input preserves legacy Brazil default.
  const legacy = resolveTenantRegion({});
  assert.equal(legacy.market, "br");
  assert.equal(legacy.currency, "BRL");

  assert.equal(billingCurrencyFor("GBP"), "GBP");
  assert.equal(billingCurrencyFor("XYZ"), "USD");
});

test("createTenant: uses CF-IPCountry header when client defers market/currency", async () => {
  const backend = setupMockBackend();
  const token = backend.createIdToken({ sub: "uk-owner", email: "uk@example.com" });
  backend.registerUser({ uid: "uk-owner", email: "uk@example.com", emailVerified: true });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = backend.mockFetch;
  try {
    const res = await worker.fetch(new Request("https://api.example/api/createTenant", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "CF-IPCountry": "GB",
        "content-type": "application/json"
      },
      body: JSON.stringify({ name: "London Physio", slug: "london-physio", timezone: "Europe/London" })
    }), backend.env);

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.tenant.market, "intl");
    assert.equal(body.tenant.currency, "GBP");
    assert.equal(body.tenant.timezone, "Europe/London");

    const stored = backend.getDocument(`tenants/${body.tenant.tenantId}`);
    assert.equal(stored.fields.country, "GB");
    assert.equal(stored.fields.lang, "en");

    // Verify getSession surfaces country, lang, and professionalLimit.
    const sesRes = await worker.fetch(new Request("https://api.example/api/getSession", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "content-type": "application/json" },
      body: "{}"
    }), backend.env);
    assert.equal(sesRes.status, 200);
    const sesBody = await sesRes.json();
    assert.equal(sesBody.tenants[0].country, "GB");
    assert.equal(sesBody.tenants[0].lang, "en");
    assert.equal(sesBody.tenants[0].professionalLimit, 5);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("billing: intl tenant returns Stripe-only billing with 9 currencies, clinic tier, and English lock message", async () => {
  const expired = evaluateTenantAccess({
    market: "intl",
    subscriptionStatus: "trialing",
    trialEndsAt: new Date(Date.now() - 86400000).toISOString()
  });
  assert.equal(expired.allowed, false);
  assert.match(expired.message, /free trial has ended/i);

  const backend = setupMockBackend();
  backend.seedDocument("tenants/t-intl", {
    name: "Dubai Wellness", slug: "dubai-wellness", market: "intl",
    currency: "AED", timezone: "Asia/Dubai", status: "active",
    subscriptionStatus: "trialing", planId: "trial",
    trialEndsAt: new Date(Date.now() + 5 * 86400000).toISOString()
  });
  backend.seedDocument("tenants/t-intl/members/u-intl", {
    uid: "u-intl", tenantId: "t-intl", role: "owner", status: "active"
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = backend.mockFetch;
  try {
    const status = await getBillingStatus(
      { sub: "u-intl", email: "owner@dubai.example" },
      { tenantId: "t-intl" },
      { ...backend.env, STRIPE_SECRET_KEY: "sk_test_123" }
    );
    assert.equal(status.market, "intl");
    assert.equal(status.paymentMethod, "stripe");
    assert.equal(status.pix, null);
    assert.equal(status.blik, null);
    assert.equal(status.asaas, null);
    assert.equal(status.stripe.currency, "AED");
    for (const cur of ["BRL", "PLN", "NOK", "EUR", "USD", "GBP", "AUD", "CAD", "AED"]) {
      assert.ok(Array.isArray(status.stripe.plans[cur]), `Missing ${cur}`);
      assert.deepEqual(status.stripe.plans[cur].map((p) => p.tier), ["solo", "studio", "clinic"]);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("stripe: clinic tier checkout in GBP/USD and PLN checkout with STRIPE_PLN_BLIK=1", async () => {
  const captured = [];
  const backend = setupMockBackend();
  backend.seedDocument("tenants/t-clinic", {
    name: "Clinic One", slug: "clinic-one", market: "intl", currency: "GBP",
    timezone: "Europe/London", status: "active", stripeCustomerId: "cus_existing"
  });
  backend.seedDocument("tenants/t-clinic/members/u-1", {
    uid: "u-1", tenantId: "t-clinic", role: "owner", status: "active"
  });
  backend.seedDocument("tenants/t-pl", {
    name: "Krakow Clinic", slug: "krakow-clinic", market: "pl", currency: "PLN",
    timezone: "Europe/Warsaw", status: "active", stripeCustomerId: "cus_pl"
  });
  backend.seedDocument("tenants/t-pl/members/u-2", {
    uid: "u-2", tenantId: "t-pl", role: "owner", status: "active"
  });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const urlStr = String(url);
    if (urlStr.startsWith("https://api.stripe.com/v1/checkout/sessions")) {
      captured.push(new URLSearchParams(String(init.body || "")));
      return new Response(JSON.stringify({ id: "cs_test_1", url: "https://checkout.stripe.com/pay/cs_test_1" }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }
    return backend.mockFetch(url, init);
  };

  try {
    await createStripeCheckoutSession(
      { sub: "u-1", email: "c@example.com" },
      { tenantId: "t-clinic", currency: "GBP", tier: "clinic" },
      { ...backend.env, STRIPE_SECRET_KEY: "sk_test_123" }
    );
    assert.equal(captured[0].get("line_items[0][price_data][currency]"), "gbp");
    assert.equal(captured[0].get("line_items[0][price_data][unit_amount]"), "5900");
    assert.equal(captured[0].get("metadata[tier]"), "clinic");

    await createStripeCheckoutSession(
      { sub: "u-1", email: "c@example.com" },
      { tenantId: "t-clinic", currency: "USD", tier: "clinic" },
      { ...backend.env, STRIPE_SECRET_KEY: "sk_test_123" }
    );
    assert.equal(captured[1].get("line_items[0][price_data][currency]"), "usd");
    assert.equal(captured[1].get("line_items[0][price_data][unit_amount]"), "7900");

    await createStripeCheckoutSession(
      { sub: "u-2", email: "p@example.com" },
      { tenantId: "t-pl", currency: "PLN", tier: "studio" },
      { ...backend.env, STRIPE_SECRET_KEY: "sk_test_123", STRIPE_PLN_BLIK: "1" }
    );
    assert.equal(captured[2].get("line_items[0][price_data][currency]"), "pln");
    assert.equal(captured[2].get("payment_method_types[0]"), "card");
    assert.equal(captured[2].get("payment_method_types[1]"), "blik");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("plans: professional limits enforced for solo, studio, and clinic tiers", async () => {
  assert.equal(tierFromPlanId("founder-20"), "solo");
  assert.equal(tierFromPlanId("studio-gbp"), "studio");
  assert.equal(tierFromPlanId("clinic-usd"), "clinic");
  assert.equal(professionalLimit({ planId: "solo-usd", subscriptionStatus: "active" }), 1);
  assert.equal(professionalLimit({ planId: "studio-usd", subscriptionStatus: "active" }), 5);
  assert.equal(professionalLimit({ planId: "clinic-usd", subscriptionStatus: "active" }), 15);
  assert.equal(professionalLimit({ planId: "trial", subscriptionStatus: "trialing" }), 5);

  const backend = setupMockBackend();
  const ownerToken = backend.createIdToken({ sub: "p-owner", email: "po@example.com" });
  backend.registerUser({ uid: "p-owner", email: "po@example.com", emailVerified: true });

  const seedTenant = (id, planId) => {
    backend.seedDocument(`tenants/${id}`, {
      name: id, slug: id, status: "active", market: "intl",
      subscriptionStatus: "active", planId,
      subscriptionEndsAt: new Date(Date.now() + 30 * 86400000).toISOString()
    });
    backend.seedDocument(`tenants/${id}/members/p-owner`, {
      uid: "p-owner", tenantId: id, role: "owner", status: "active"
    });
  };
  seedTenant("t-solo", "solo-usd");
  seedTenant("t-studio", "studio-usd");
  seedTenant("t-clinic-lim", "clinic-usd");

  const savePro = async (tenantId, name, itemId = "", status = "active") => worker.fetch(new Request("https://api.example/api/saveCatalogItem", {
    method: "POST",
    headers: { Authorization: "Bearer " + ownerToken, "content-type": "application/json" },
    body: JSON.stringify({ tenantId, kind: "professional", name, itemId, status })
  }), backend.env);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = backend.mockFetch;
  try {
    // Solo: 1st allowed, 2nd blocked (412), editing 1st allowed, deactivating 1st allows adding new.
    const s1 = await savePro("t-solo", "Pro One");
    assert.equal(s1.status, 200);
    const s1Body = await s1.json();
    assert.equal((await savePro("t-solo", "Pro Two")).status, 412);
    assert.equal((await savePro("t-solo", "Pro One Renamed", s1Body.itemId)).status, 200);
    assert.equal((await savePro("t-solo", "Pro One Renamed", s1Body.itemId, "inactive")).status, 200);
    assert.equal((await savePro("t-solo", "Pro Replacement")).status, 200);

    // Studio: 5 allowed, 6th blocked (412).
    for (let i = 1; i <= 5; i++) assert.equal((await savePro("t-studio", `Studio Pro ${i}`)).status, 200);
    assert.equal((await savePro("t-studio", "Studio Pro 6")).status, 412);

    // Clinic: 6th allowed.
    for (let i = 1; i <= 6; i++) assert.equal((await savePro("t-clinic-lim", `Clinic Pro ${i}`)).status, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("self-service, confirmation email, cancellation cutoff, waitlist notification, and settings", async () => {
  const emails = [];
  const backend = setupMockBackend();
  const env = {
    ...backend.env,
    RESEND_API_KEY: "re_test_123",
    EMAIL_FROM: "Bookei <noreply@bookei.app.br>",
    MANAGE_LINK_SECRET: "super-secret-manage-link-key-123456"
  };

  const ownerToken = backend.createIdToken({ sub: "w-owner", email: "wo@example.com" });
  backend.registerUser({ uid: "w-owner", email: "wo@example.com", emailVerified: true });

  backend.seedDocument("tenantSlugs/glow-clinic", { tenantId: "t-glow" });
  backend.seedDocument("tenants/t-glow", {
    name: "Glow Clinic", slug: "glow-clinic", market: "intl", lang: "en",
    timezone: "UTC", currency: "GBP", status: "active",
    subscriptionStatus: "active", planId: "clinic-gbp",
    subscriptionEndsAt: new Date(Date.now() + 30 * 86400000).toISOString(),
    cancellationCutoffHours: 0
  });
  backend.seedDocument("tenants/t-glow/members/w-owner", {
    uid: "w-owner", tenantId: "t-glow", role: "owner", status: "active"
  });
  backend.seedDocument("tenants/t-glow/services/srv-1", {
    name: "Physio Session", durationMinutes: 30, priceMinor: 6000, currency: "GBP", status: "active"
  });
  backend.seedDocument("tenants/t-glow/professionals/pro-1", {
    name: "Dr Alice", status: "active"
  });
  backend.seedDocument("tenants/t-glow/scheduleSettings/company", { days: fullDaySchedule });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url) === "https://api.resend.com/emails") {
      emails.push(JSON.parse(String(init.body || "{}")));
      return new Response(JSON.stringify({ id: "em_" + emails.length }), {
        status: 200, headers: { "content-type": "application/json" }
      });
    }
    return backend.mockFetch(url, init);
  };

  try {
    // 1. Public booking returns manageUrl and sends confirmation email.
    const slotMs = futureSlotMs(3, 10, 0);
    const slotDate = new Date(slotMs).toISOString().slice(0, 10);
    const bookRes = await worker.fetch(new Request("https://api.example/api/createPublicAppointment", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        slug: "glow-clinic", serviceId: "srv-1", professionalId: "pro-1",
        startAtMs: slotMs, clientName: "Jane Doe", clientPhone: "+44 7700 900123",
        clientEmail: "jane@example.com", idempotencyKey: "pub-key-12345"
      })
    }), env);
    assert.equal(bookRes.status, 200);
    const bookBody = await bookRes.json();
    assert.ok(bookBody.manageUrl);
    assert.equal(emails.length, 1);
    assert.equal(emails[0].to[0], "jane@example.com");
    assert.match(emails[0].subject, /Booking confirmed/i);

    const parsedManage = new URL(bookBody.manageUrl);
    const token = parsedManage.searchParams.get("k");
    assert.ok(token);

    // 2. getPublicAppointment works with valid token, returns 403 for tampered token.
    const goodGet = await worker.fetch(new Request("https://api.example/api/getPublicAppointment", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-glow", appointmentId: bookBody.appointmentId, token })
    }), env);
    assert.equal(goodGet.status, 200);
    const goodGetBody = await goodGet.json();
    assert.equal(goodGetBody.canCancel, true);
    assert.equal(goodGetBody.business.lang, "en");

    const badGet = await worker.fetch(new Request("https://api.example/api/getPublicAppointment", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-glow", appointmentId: bookBody.appointmentId, token: token + "x" })
    }), env);
    assert.equal(badGet.status, 403);

    // 3. Notification settings validation + persistence.
    const badSettings = await worker.fetch(new Request("https://api.example/api/saveNotificationSettings", {
      method: "POST",
      headers: { Authorization: "Bearer " + ownerToken, "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-glow", reminderHoursBefore: 99 })
    }), env);
    assert.equal(badSettings.status, 400);

    const saveCutoff = await worker.fetch(new Request("https://api.example/api/saveNotificationSettings", {
      method: "POST",
      headers: { Authorization: "Bearer " + ownerToken, "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-glow", cancellationCutoffHours: 168, reminderHoursBefore: 24, remindersEnabled: true, language: "en" })
    }), env);
    assert.equal(saveCutoff.status, 200);

    const getSettings = await worker.fetch(new Request("https://api.example/api/getNotificationSettings", {
      method: "POST",
      headers: { Authorization: "Bearer " + ownerToken, "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-glow" })
    }), env);
    assert.equal(getSettings.status, 200);
    const getSettingsBody = await getSettings.json();
    assert.equal(getSettingsBody.settings.cancellationCutoffHours, 168);
    assert.equal(getSettingsBody.emailConfigured, true);
    assert.equal(getSettingsBody.linksConfigured, true);

    // 4. Cancellation inside cutoff window fails with 412.
    const tooLate = await worker.fetch(new Request("https://api.example/api/cancelPublicAppointment", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-glow", appointmentId: bookBody.appointmentId, token })
    }), env);
    assert.equal(tooLate.status, 412);

    // Relax cutoff so cancellation succeeds.
    await worker.fetch(new Request("https://api.example/api/saveNotificationSettings", {
      method: "POST",
      headers: { Authorization: "Bearer " + ownerToken, "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-glow", cancellationCutoffHours: 1 })
    }), env);

    // 5. Waitlist: join, dedupe, max 3 entries (429), list via getTenantWaitlist.
    const join = (body) => worker.fetch(new Request("https://api.example/api/joinWaitlist", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
    }), env);

    const w1 = await join({ slug: "glow-clinic", serviceId: "srv-1", date: slotDate, clientName: "Wait 1", clientEmail: "w1@example.com" });
    assert.equal(w1.status, 200);
    const w1Body = await w1.json();
    const w1Dup = await (await join({ slug: "glow-clinic", serviceId: "srv-1", date: slotDate, clientName: "Wait 1", clientEmail: "w1@example.com" })).json();
    assert.equal(w1Dup.replayed, true);
    assert.equal(w1Dup.waitlistId, w1Body.waitlistId);

    // Add 2 more distinct dates for w1 -> 3 total, then 4th rejected with 429.
    assert.equal((await join({ slug: "glow-clinic", serviceId: "srv-1", date: futureDateStr(4), clientName: "Wait 1", clientEmail: "w1@example.com" })).status, 200);
    assert.equal((await join({ slug: "glow-clinic", serviceId: "srv-1", date: futureDateStr(5), clientName: "Wait 1", clientEmail: "w1@example.com" })).status, 200);
    assert.equal((await join({ slug: "glow-clinic", serviceId: "srv-1", date: futureDateStr(6), clientName: "Wait 1", clientEmail: "w1@example.com" })).status, 429);

    // Add 3 more waiting customers on slotDate -> 4 total waiting on slotDate, only oldest 3 should be notified.
    for (const n of [2, 3, 4]) {
      const r = await join({ slug: "glow-clinic", serviceId: "srv-1", date: slotDate, clientName: `Wait ${n}`, clientEmail: `w${n}@example.com` });
      assert.equal(r.status, 200);
      await new Promise((res) => setTimeout(res, 5));
    }

    const wlRes = await worker.fetch(new Request("https://api.example/api/getTenantWaitlist", {
      method: "POST",
      headers: { Authorization: "Bearer " + ownerToken, "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-glow" })
    }), env);
    assert.equal(wlRes.status, 200);
    const wlBody = await wlRes.json();
    assert.equal(wlBody.entries.filter((e) => e.date === slotDate).length, 4);

    // 6. Customer self-cancellation notifies 3 waitlist entries + sends cancellation notice.
    const emailsBefore = emails.length;
    const cancelRes = await worker.fetch(new Request("https://api.example/api/cancelPublicAppointment", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-glow", appointmentId: bookBody.appointmentId, token })
    }), env);
    assert.equal(cancelRes.status, 200);
    assert.equal(emails.length, emailsBefore + 4); // 3 waitlist + 1 cancellation notice
    const waitlistEmails = emails.slice(emailsBefore).filter((e) => /slot opened up/i.test(e.subject));
    assert.equal(waitlistEmails.length, 3);
    assert.ok(emails.slice(emailsBefore).some((e) => /cancelled/i.test(e.subject) && e.to[0] === "jane@example.com"));

    // 7. Staff cancellation also notifies remaining waiting customer on slotDate.
    const slot2Ms = futureSlotMs(3, 14, 0);
    const book2 = await (await worker.fetch(new Request("https://api.example/api/createPublicAppointment", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        slug: "glow-clinic", serviceId: "srv-1", professionalId: "pro-1",
        startAtMs: slot2Ms, clientName: "Bob Smith", clientPhone: "+44 7700 900124",
        idempotencyKey: "pub-key-staff-cancel"
      })
    }), env)).json();

    const emailsBeforeStaffCancel = emails.length;
    const staffCancel = await worker.fetch(new Request("https://api.example/api/cancelAppointment", {
      method: "POST",
      headers: { Authorization: "Bearer " + ownerToken, "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-glow", appointmentId: book2.appointmentId, reason: "Clinic closed" })
    }), env);
    assert.equal(staffCancel.status, 200);
    assert.equal(emails.length, emailsBeforeStaffCancel + 1);
    assert.match(emails[emailsBeforeStaffCancel].subject, /slot opened up/i);

    // Confirm signed token helper works deterministically.
    assert.equal(token, await signManageToken(env, "t-glow", bookBody.appointmentId));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("reminders: runReminders sends email + WhatsApp once, skips no-contact and inside-window bookings", async () => {
  const sentEmails = [];
  const sentWa = [];
  const backend = setupMockBackend();
  const nowMs = Date.now();
  const in12h = new Date(nowMs + 12 * 3600000).toISOString();
  const createdLongAgo = new Date(nowMs - 72 * 3600000).toISOString();
  const createdJustNow = new Date(nowMs - 60000).toISOString();

  backend.seedDocument("tenants/t-rem", {
    name: "Rem Clinic", slug: "rem-clinic", market: "intl", lang: "en",
    timezone: "UTC", currency: "GBP", status: "active",
    subscriptionStatus: "active", planId: "clinic-gbp",
    subscriptionEndsAt: new Date(nowMs + 30 * 86400000).toISOString(),
    remindersEnabled: true, reminderHoursBefore: 24, whatsappReminders: true
  });
  backend.seedDocument("tenants/t-rem/services/s1", { name: "Massage", durationMinutes: 60, priceMinor: 8000, currency: "GBP", status: "active" });
  backend.seedDocument("tenants/t-rem/professionals/p1", { name: "Sam", status: "active" });

  // Eligible: email + WhatsApp
  backend.seedDocument("tenants/t-rem/appointments/a-due", {
    tenantId: "t-rem", serviceId: "s1", professionalId: "p1", status: "confirmed",
    clientName: "Alice Due", clientEmail: "alice@example.com", clientPhone: "+447700900111",
    startAt: in12h, createdAt: createdLongAgo
  });
  // Skipped: no email and no phone
  backend.seedDocument("tenants/t-rem/appointments/a-nocontact", {
    tenantId: "t-rem", serviceId: "s1", professionalId: "p1", status: "confirmed",
    clientName: "No Contact", clientEmail: "", clientPhone: "",
    startAt: in12h, createdAt: createdLongAgo
  });
  // Skipped: booked inside reminder window
  backend.seedDocument("tenants/t-rem/appointments/a-inside", {
    tenantId: "t-rem", serviceId: "s1", professionalId: "p1", status: "confirmed",
    clientName: "Just Booked", clientEmail: "just@example.com", clientPhone: "+447700900222",
    startAt: in12h, createdAt: createdJustNow
  });

  const env = {
    ...backend.env,
    RESEND_API_KEY: "re_test_123",
    EMAIL_FROM: "Bookei <noreply@bookei.app.br>",
    MANAGE_LINK_SECRET: "super-secret-manage-link-key-123456",
    WHATSAPP_TOKEN: "wa_test_tok",
    WHATSAPP_PHONE_NUMBER_ID: "123456789",
    WHATSAPP_TEMPLATE_REMINDER: "booking_reminder"
  };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u === "https://api.resend.com/emails") {
      sentEmails.push(JSON.parse(String(init.body || "{}")));
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    }
    if (u.startsWith("https://graph.facebook.com/")) {
      sentWa.push(JSON.parse(String(init.body || "{}")));
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    }
    return backend.mockFetch(url, init);
  };

  try {
    const first = await runReminders(env, nowMs);
    assert.equal(first.sent, 1);
    assert.equal(first.skipped, 2);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to[0], "alice@example.com");
    assert.equal(sentWa.length, 1);
    assert.equal(sentWa[0].to, "447700900111");

    // Second run sends zero duplicates.
    const second = await runReminders(env, nowMs);
    assert.equal(second.sent, 0);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentWa.length, 1);

    // Ensure scheduled() handler also runs cleanly.
    const pending = [];
    worker.scheduled({}, env, { waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("intake, consent & session notes: settings, public booking enforcement, agenda read, and notes auth", async () => {
  const backend = setupMockBackend();
  const ownerToken = backend.createIdToken({ sub: "cl-owner", email: "co@example.com" });
  const staffToken = backend.createIdToken({ sub: "cl-staff", email: "cs@example.com" });
  const outsiderToken = backend.createIdToken({ sub: "outsider", email: "out@example.com" });
  backend.registerUser({ uid: "cl-owner", email: "co@example.com", emailVerified: true });
  backend.registerUser({ uid: "cl-staff", email: "cs@example.com", emailVerified: true });
  backend.registerUser({ uid: "outsider", email: "out@example.com", emailVerified: true });

  backend.seedDocument("tenantSlugs/physio-hub", { tenantId: "t-physio" });
  backend.seedDocument("tenants/t-physio", {
    name: "Physio Hub", slug: "physio-hub", market: "intl", lang: "en",
    timezone: "UTC", currency: "GBP", status: "active",
    subscriptionStatus: "active", planId: "clinic-gbp",
    subscriptionEndsAt: new Date(Date.now() + 30 * 86400000).toISOString()
  });
  backend.seedDocument("tenants/t-physio/members/cl-owner", { uid: "cl-owner", tenantId: "t-physio", role: "owner", status: "active" });
  backend.seedDocument("tenants/t-physio/members/cl-staff", { uid: "cl-staff", tenantId: "t-physio", role: "staff", status: "active" });
  backend.seedDocument("tenants/t-physio/services/srv-phys", { name: "Initial Physio Assessment", durationMinutes: 45, priceMinor: 7500, currency: "GBP", status: "active" });
  backend.seedDocument("tenants/t-physio/professionals/pro-phys", { name: "Dr Mark", status: "active" });
  backend.seedDocument("tenants/t-physio/scheduleSettings/company", { days: fullDaySchedule });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = backend.mockFetch;
  try {
    // 1. Default intake settings returned as disabled with 3 clinic questions.
    const defRes = await worker.fetch(new Request("https://api.example/api/getIntakeSettings", {
      method: "POST",
      headers: { Authorization: "Bearer " + ownerToken, "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-physio" })
    }), backend.env);
    assert.equal(defRes.status, 200);
    const defBody = await defRes.json();
    assert.equal(defBody.intake.enabled, false);
    assert.equal(defBody.intake.questions.length, 3);

    // Public booking page hides intake when disabled.
    const pubOff = await (await worker.fetch(new Request("https://api.example/api/getPublicBookingPage", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: "physio-hub" })
    }), backend.env)).json();
    assert.deepEqual(pubOff.intake, { enabled: false });

    // 2. Enable and save custom intake questions + consent.
    const saveRes = await worker.fetch(new Request("https://api.example/api/saveIntakeSettings", {
      method: "POST",
      headers: { Authorization: "Bearer " + ownerToken, "content-type": "application/json" },
      body: JSON.stringify({
        tenantId: "t-physio",
        enabled: true,
        consentRequired: true,
        consentText: "I consent to physiotherapy assessment and the 24h cancellation policy.",
        questions: [
          { id: "pain", label: "Primary area of pain", required: true },
          { id: "history", label: "Recent injuries", required: false }
        ]
      })
    }), backend.env);
    assert.equal(saveRes.status, 200);

    // Public booking page now returns intake config.
    const pubOn = await (await worker.fetch(new Request("https://api.example/api/getPublicBookingPage", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ slug: "physio-hub" })
    }), backend.env)).json();
    assert.equal(pubOn.intake.enabled, true);
    assert.equal(pubOn.intake.questions.length, 2);

    const slotMs = futureSlotMs(4, 10, 0);
    // 3. Reject missing required intake answer (400).
    const missingAns = await worker.fetch(new Request("https://api.example/api/createPublicAppointment", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        slug: "physio-hub", serviceId: "srv-phys", professionalId: "pro-phys",
        startAtMs: slotMs, clientName: "Alex Patient", clientPhone: "+44 7700 900555",
        intakeAnswers: [], consentAccepted: true, idempotencyKey: "intake-miss-ans"
      })
    }), backend.env);
    assert.equal(missingAns.status, 400);

    // 4. Reject missing consent (400).
    const missingConsent = await worker.fetch(new Request("https://api.example/api/createPublicAppointment", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        slug: "physio-hub", serviceId: "srv-phys", professionalId: "pro-phys",
        startAtMs: slotMs, clientName: "Alex Patient", clientPhone: "+44 7700 900555",
        intakeAnswers: [{ questionId: "pain", answer: "Lower back" }],
        consentAccepted: false, idempotencyKey: "intake-miss-consent"
      })
    }), backend.env);
    assert.equal(missingConsent.status, 400);

    // 5. Succeed when answered and consented.
    const okRes = await worker.fetch(new Request("https://api.example/api/createPublicAppointment", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        slug: "physio-hub", serviceId: "srv-phys", professionalId: "pro-phys",
        startAtMs: slotMs, clientName: "Alex Patient", clientPhone: "+44 7700 900555",
        clientEmail: "alex@example.com",
        intakeAnswers: [
          { questionId: "pain", answer: "Lower back stiffness" },
          { questionId: "history", answer: "Running strain 2 weeks ago" }
        ],
        consentAccepted: true, idempotencyKey: "intake-ok-key-01"
      })
    }), backend.env);
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();

    // Check appointment and client records stored intake metadata.
    const apptDoc = backend.getDocument(`tenants/t-physio/appointments/${okBody.appointmentId}`);
    assert.equal(apptDoc.fields.intakeAnswers.length, 2);
    assert.ok(apptDoc.fields.consentAcceptedAt);
    const clientDoc = backend.getDocument(`tenants/t-physio/clients/${apptDoc.fields.clientId}`);
    assert.ok(clientDoc.fields.lastIntakeAt);
    assert.ok(clientDoc.fields.lastConsentAt);

    // 6. getAgendaAppointments returns intakeAnswers and consentAcceptedAt.
    const agendaRes = await (await worker.fetch(new Request("https://api.example/api/getAgendaAppointments", {
      method: "POST",
      headers: { Authorization: "Bearer " + staffToken, "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-physio", startAtMs: slotMs - 3600000, endAtMs: slotMs + 7200000 })
    }), backend.env)).json();
    assert.equal(agendaRes.appointments.length, 1);
    assert.equal(agendaRes.appointments[0].intakeAnswers[0].answer, "Lower back stiffness");
    assert.ok(agendaRes.appointments[0].consentAcceptedAt);

    // 7. saveAppointmentNotes allows staff (200) and rejects outsider (403).
    const noteOk = await worker.fetch(new Request("https://api.example/api/saveAppointmentNotes", {
      method: "POST",
      headers: { Authorization: "Bearer " + staffToken, "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-physio", appointmentId: okBody.appointmentId, notes: "Follow-up stretching plan in 1 week." })
    }), backend.env);
    assert.equal(noteOk.status, 200);
    assert.equal((await noteOk.json()).notes, "Follow-up stretching plan in 1 week.");

    const noteDenied = await worker.fetch(new Request("https://api.example/api/saveAppointmentNotes", {
      method: "POST",
      headers: { Authorization: "Bearer " + outsiderToken, "content-type": "application/json" },
      body: JSON.stringify({ tenantId: "t-physio", appointmentId: okBody.appointmentId, notes: "Should fail" })
    }), backend.env);
    assert.equal(noteDenied.status, 403);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("email-verify: sends branded Resend email without firebaseapp.com and verifies token via Identity Toolkit", async () => {
  const backend = setupMockBackend();
  const uid = "new-clinic-user-1";
  const email = "owner@newclinic.example";
  backend.registerUser({ uid, email, emailVerified: false, displayName: "Dr. Sarah" });
  const unverifiedToken = backend.createIdToken({ sub: uid, email, email_verified: false, name: "Dr. Sarah" });

  const sentEmails = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("api.resend.com/emails")) {
      sentEmails.push(JSON.parse(init.body || "{}"));
      return new Response(JSON.stringify({ id: "re_verify_1" }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return backend.mockFetch(url, init);
  };
  try {
    backend.env.RESEND_API_KEY = "re_test_key";
    backend.env.EMAIL_FROM = "Bookei <noreply@contact.bookei.app.br>";
    backend.env.MANAGE_LINK_SECRET = "test-manage-link-secret-key-123456";

    // 1. Send verification email
    const sendRes = await worker.fetch(new Request("https://api.example/api/sendVerificationEmail", {
      method: "POST",
      headers: { Authorization: "Bearer " + unverifiedToken, "content-type": "application/json" },
      body: JSON.stringify({ lang: "en", market: "intl", name: "Dr. Sarah" })
    }), backend.env);
    assert.equal(sendRes.status, 200);
    const sendBody = await sendRes.json();
    assert.equal(sendBody.ok, true);
    assert.equal(sendBody.sent, true);

    assert.equal(sentEmails.length, 1);
    const mail = sentEmails[0];
    assert.equal(mail.from, "Bookei <noreply@contact.bookei.app.br>");
    assert.deepEqual(mail.to, [email]);
    assert.match(mail.subject, /Bookei/);
    assert.ok(mail.html && mail.html.includes("Confirm my email"));
    assert.ok(!mail.text.includes("firebaseapp.com"));
    assert.ok(!mail.html.includes("firebaseapp.com"));

    // Extract link parameters from email text
    const urlMatch = mail.text.match(/https:\/\/alansmsolutions\.com\/bookei\/verify\.html\?[^\s]+/);
    assert.ok(urlMatch, "Verification URL should be present in email text");
    const parsedUrl = new URL(urlMatch[0]);
    assert.equal(parsedUrl.searchParams.get("u"), uid);
    assert.equal(parsedUrl.searchParams.get("lang"), "en");
    const exp = Number(parsedUrl.searchParams.get("e"));
    const sig = parsedUrl.searchParams.get("k");
    assert.ok(exp > Date.now());
    assert.ok(sig && sig.length >= 20);

    // 2. Reject missing fields (400)
    const missingRes = await worker.fetch(new Request("https://api.example/api/verifyEmailToken", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({})
    }), backend.env);
    assert.equal(missingRes.status, 400);

    // 3. Reject tampered token (403)
    const tamperedRes = await worker.fetch(new Request("https://api.example/api/verifyEmailToken", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ uid, exp, token: "A".repeat(sig.length) })
    }), backend.env);
    assert.equal(tamperedRes.status, 403);

    // 4. Reject expired token (410)
    const expiredRes = await worker.fetch(new Request("https://api.example/api/verifyEmailToken", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ uid, exp: Date.now() - 1000, token: sig })
    }), backend.env);
    assert.equal(expiredRes.status, 410);

    // 5. Accept valid token and mark emailVerified: true
    const okRes = await worker.fetch(new Request("https://api.example/api/verifyEmailToken", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ uid, exp, token: sig })
    }), backend.env);
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.ok, true);
    assert.equal(okBody.verified, true);

    // 6. Calling again returns alreadyVerified: true
    const repeatRes = await worker.fetch(new Request("https://api.example/api/verifyEmailToken", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ uid, exp, token: sig })
    }), backend.env);
    assert.equal(repeatRes.status, 200);
    const repeatBody = await repeatRes.json();
    assert.equal(repeatBody.ok, true);
    assert.equal(repeatBody.alreadyVerified, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
