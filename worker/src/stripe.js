import { createFirestoreRest } from "./firestore-rest.js";
import { dispatchAdminAlert } from "./notifications.js";
import {
  DEFAULT_BILLING_DAYS,
  FOUNDER_MAX_SLOTS,
  FOUNDER_MAX_SLOTS_PL,
  FOUNDER_PLAN_ID,
  FOUNDER_PLAN_ID_PL,
  evaluateTenantAccess,
  inferTenantMarket
} from "./billing.js";

const PROJECT_ID = "gen-lang-client-0623364466";
const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
const DB_ROOT = `https://firestore.googleapis.com/v1/${DOC_ROOT}`;
const STRIPE_API_BASE = "https://api.stripe.com/v1";

const ALLOWED_RETURN_ORIGINS = new Set([
  "https://alansmsolutions.com",
  "https://www.alansmsolutions.com",
  "https://bookei.app.br",
  "https://www.bookei.app.br"
]);

const text = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });

export function isStripeConfigured(env) {
  return Boolean(text(env?.STRIPE_SECRET_KEY, 400));
}

export function getStripeMode(env) {
  const key = text(env?.STRIPE_SECRET_KEY, 400);
  if (!key) return "unconfigured";
  return key.startsWith("sk_test_") || key.startsWith("rk_test_") ? "test" : "live";
}

export function formatMoneyMinor(minor, currency = "USD") {
  const cur = String(currency || "USD").toUpperCase();
  const value = (Number(minor || 0) / 100).toFixed(2);
  if (cur === "BRL") return `R$ ${value.replace(".", ",")}`;
  if (cur === "PLN") return `${value.replace(".", ",")} zł`;
  if (cur === "NOK") return `${Math.round(Number(minor || 0) / 100)} kr`;
  if (cur === "EUR") return `€${value.replace(".", ",")}`;
  if (cur === "GBP") return `£${value}`;
  if (cur === "AUD") return `A$${value}`;
  if (cur === "CAD") return `C$${value}`;
  if (cur === "AED") return `AED ${Math.round(Number(minor || 0) / 100)}`;
  return `$${value}`;
}

function baseStripePlansCatalog({ founderEligibleBr = false, founderEligiblePl = false } = {}) {
  return {
    BRL: [
      {
        id: founderEligibleBr ? "stripe-solo-brl-founder" : "stripe-solo-brl",
        tier: "solo",
        planId: founderEligibleBr ? FOUNDER_PLAN_ID : "solo-br",
        currency: "BRL",
        name: founderEligibleBr ? "Bookei Solo (Oferta Fundadora)" : "Bookei Solo",
        staffLabel: "1 profissional",
        priceMinor: founderEligibleBr ? 2000 : 2900,
        priceFormatted: formatMoneyMinor(founderEligibleBr ? 2000 : 2900, "BRL"),
        description: "Assinatura mensal cartão · 0% comissão"
      },
      {
        id: "stripe-studio-brl",
        tier: "studio",
        planId: "studio-br",
        currency: "BRL",
        name: "Bookei Studio",
        staffLabel: "3 a 5 profissionais",
        priceMinor: 15000,
        priceFormatted: formatMoneyMinor(15000, "BRL"),
        description: "Até 5 profissionais · 0% comissão"
      }
    ],
    PLN: [
      {
        id: founderEligiblePl ? "stripe-solo-pln-founder" : "stripe-solo-pln",
        tier: "solo",
        planId: founderEligiblePl ? FOUNDER_PLAN_ID_PL : "solo-pl",
        currency: "PLN",
        name: founderEligiblePl ? "Bookei Solo (Oferta Startowa)" : "Bookei Solo",
        staffLabel: "1 specjalista",
        priceMinor: founderEligiblePl ? 2000 : 2900,
        priceFormatted: formatMoneyMinor(founderEligiblePl ? 2000 : 2900, "PLN"),
        description: "Subskrypcja miesięczna karta · 0% prowizji"
      },
      {
        id: "stripe-studio-pln",
        tier: "studio",
        planId: "studio-pl",
        currency: "PLN",
        name: "Bookei Studio",
        staffLabel: "3–5 specjalistów",
        priceMinor: 9900,
        priceFormatted: formatMoneyMinor(9900, "PLN"),
        description: "Do 5 specjalistów · 0% prowizji"
      }
    ],
    NOK: [
      {
        id: "stripe-solo-nok",
        tier: "solo",
        planId: "solo-no",
        currency: "NOK",
        name: "Bookei Solo",
        staffLabel: "1 spesialist",
        priceMinor: 9900,
        priceFormatted: formatMoneyMinor(9900, "NOK"),
        description: "Månedlig abonnement · 0% provisjon"
      },
      {
        id: "stripe-studio-nok",
        tier: "studio",
        planId: "studio-no",
        currency: "NOK",
        name: "Bookei Studio",
        staffLabel: "3–5 spesialister",
        priceMinor: 29900,
        priceFormatted: formatMoneyMinor(29900, "NOK"),
        description: "Opptil 5 spesialister · 0% provisjon"
      }
    ],
    EUR: [
      {
        id: "stripe-solo-eur",
        tier: "solo",
        planId: "solo-eur",
        currency: "EUR",
        name: "Bookei Solo",
        staffLabel: "1 professional",
        priceMinor: 900,
        priceFormatted: formatMoneyMinor(900, "EUR"),
        description: "Monthly card subscription · 0% commission"
      },
      {
        id: "stripe-studio-eur",
        tier: "studio",
        planId: "studio-eur",
        currency: "EUR",
        name: "Bookei Studio",
        staffLabel: "3–5 professionals",
        priceMinor: 2500,
        priceFormatted: formatMoneyMinor(2500, "EUR"),
        description: "Up to 5 professionals · 0% commission"
      }
    ],
    USD: [
      {
        id: "stripe-solo-usd",
        tier: "solo",
        planId: "solo-usd",
        currency: "USD",
        name: "Bookei Solo",
        staffLabel: "1 professional",
        priceMinor: 900,
        priceFormatted: formatMoneyMinor(900, "USD"),
        description: "Monthly card subscription · 0% commission"
      },
      {
        id: "stripe-studio-usd",
        tier: "studio",
        planId: "studio-usd",
        currency: "USD",
        name: "Bookei Studio",
        staffLabel: "3–5 professionals",
        priceMinor: 2700,
        priceFormatted: formatMoneyMinor(2700, "USD"),
        description: "Up to 5 professionals · 0% commission"
      }
    ]
  };
}

const EXTRA_CURRENCY_PRICES = { GBP: [700, 2200], AUD: [1400, 3900], CAD: [1200, 3700], AED: [3500, 9900] };
const CLINIC_PRICES = { BRL: 39000, PLN: 29900, NOK: 79900, EUR: 6900, USD: 7900, GBP: 5900, AUD: 11900, CAD: 10900, AED: 28900 };
const CURRENCY_SUFFIX = { BRL: "br", PLN: "pl", NOK: "no", EUR: "eur", USD: "usd", GBP: "gbp", AUD: "aud", CAD: "cad", AED: "aed" };
const CLINIC_COPY = {
  BRL: ["Até 15 profissionais", "Até 15 profissionais · suporte prioritário · 0% comissão"],
  PLN: ["Do 15 specjalistów", "Do 15 specjalistów · priorytetowe wsparcie · 0% prowizji"],
  NOK: ["Opptil 15 spesialister", "Opptil 15 spesialister · prioritert støtte · 0% provisjon"]
};

function extraPlan(currency, tier, priceMinor) {
  const suffix = CURRENCY_SUFFIX[currency];
  const isClinic = tier === "clinic";
  const [staffLabel, description] = isClinic
    ? (CLINIC_COPY[currency] || ["Up to 15 professionals", "Up to 15 professionals · priority support · 0% commission"])
    : [tier === "solo" ? "1 professional" : "3–5 professionals", tier === "solo" ? "Monthly card subscription · 0% commission" : "Up to 5 professionals · 0% commission"];
  return {
    id: `stripe-${tier}-${suffix}`,
    tier,
    planId: `${tier}-${suffix}`,
    currency,
    name: `Bookei ${tier[0].toUpperCase()}${tier.slice(1)}`,
    staffLabel,
    priceMinor,
    priceFormatted: formatMoneyMinor(priceMinor, currency),
    description
  };
}

export function getStripePlansCatalog(options = {}) {
  const catalog = baseStripePlansCatalog(options);
  for (const [currency, [solo, studio]] of Object.entries(EXTRA_CURRENCY_PRICES)) {
    catalog[currency] = [extraPlan(currency, "solo", solo), extraPlan(currency, "studio", studio)];
  }
  for (const currency of Object.keys(catalog)) catalog[currency].push(extraPlan(currency, "clinic", CLINIC_PRICES[currency]));
  return catalog;
}

export function sanitizeReturnUrl(rawUrl, fallback = "https://alansmsolutions.com/bookei/") {
  const value = text(rawUrl, 500);
  if (!value) return fallback;
  try {
    const parsed = new URL(value);
    const origin = parsed.origin;
    const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    if (!ALLOWED_RETURN_ORIGINS.has(origin) && !isLocal) return fallback;
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return fallback;
  }
}

async function stripeRequest(env, method, path, formParams = null) {
  const secretKey = text(env?.STRIPE_SECRET_KEY, 400);
  if (!secretKey) {
    throw fail("failed-precondition", "Stripe ainda não está configurado no servidor (falta STRIPE_SECRET_KEY).", 503);
  }
  const init = {
    method,
    headers: {
      authorization: `Bearer ${secretKey}`,
      ...(formParams ? { "content-type": "application/x-www-form-urlencoded" } : {})
    },
    ...(formParams ? { body: new URLSearchParams(formParams).toString() } : {})
  };
  const response = await fetch(`${STRIPE_API_BASE}${path}`, init);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const stripeMsg = text(payload?.error?.message, 240);
    throw fail(
      response.status >= 500 ? "internal" : "invalid-argument",
      stripeMsg || `Erro Stripe (${response.status}).`,
      response.status >= 500 ? 502 : 400
    );
  }
  return payload;
}

function decodeValue(v) {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  return null;
}

function decodeDoc(doc) {
  return Object.fromEntries(Object.entries(doc?.fields || {}).map(([k, v]) => [k, decodeValue(v)]));
}

async function countActiveFounderSlotsByPlan(env, targetPlanId, nowMs = Date.now()) {
  const token = await env.getGoogleAccessToken();
  const res = await fetch(`${DB_ROOT}/tenants?pageSize=200`, {
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) return 0;
  return (payload.documents || []).filter((doc) => {
    const fields = decodeDoc(doc);
    if (fields.status !== "active" || fields.planId !== targetPlanId) return false;
    const access = evaluateTenantAccess(fields, nowMs);
    return access.allowed && access.status === "active";
  }).length;
}

function hexToBytes(hex) {
  const clean = String(hex || "").trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(clean) || clean.length % 2 !== 0) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function verifyStripeSignature(rawBody, signatureHeader, webhookSecret, nowSeconds = Math.floor(Date.now() / 1000)) {
  const secret = text(webhookSecret, 400);
  if (!secret || !signatureHeader) return false;
  const parts = String(signatureHeader).split(",").map((p) => p.trim());
  let timestamp = null;
  const v1Sigs = [];
  for (const part of parts) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key === "t" && /^\d+$/.test(val)) timestamp = Number(val);
    if (key === "v1" && val) v1Sigs.push(val);
  }
  if (!timestamp || !v1Sigs.length) return false;
  if (Math.abs(nowSeconds - timestamp) > 300) return false;

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signedPayload = `${timestamp}.${rawBody}`;
  const sigBuf = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(signedPayload));
  const expectedBytes = new Uint8Array(sigBuf);

  for (const candidate of v1Sigs) {
    const candidateBytes = hexToBytes(candidate);
    if (candidateBytes && constantTimeEqual(expectedBytes, candidateBytes)) {
      return true;
    }
  }
  return false;
}

export async function createStripeCheckoutSession(claims, input, env) {
  const tenantId = text(input?.tenantId, 128);
  const currency = text(input?.currency, 10).toUpperCase() || "USD";
  const requestedTier = text(input?.tier, 20).toLowerCase();
  const tier = requestedTier === "studio" || requestedTier === "clinic" ? requestedTier : "solo";
  const rawReturnUrl = text(input?.returnUrl, 500);

  if (!tenantId || tenantId.includes("/")) {
    throw fail("invalid-argument", "Empresa inválida.");
  }

  const rest = createFirestoreRest({ getAccessToken: env.getGoogleAccessToken });
  const readTx = await rest.begin({ readOnly: true });
  let tenant;
  try {
    const [tSnap, mSnap] = await Promise.all([
      readTx.get(`tenants/${tenantId}`),
      readTx.get(`tenants/${tenantId}/members/${claims.sub}`)
    ]);
    await readTx.rollback();
    if (!tSnap.exists || tSnap.fields?.status !== "active") {
      throw fail("not-found", "Empresa não encontrada.", 404);
    }
    if (!mSnap.exists || mSnap.fields?.status !== "active" || !["owner", "admin"].includes(mSnap.fields?.role)) {
      throw fail("permission-denied", "Apenas o proprietário ou administrador pode assinar o plano.", 403);
    }
    tenant = tSnap.fields || {};
  } catch (e) {
    await readTx.rollback().catch(() => {});
    throw e;
  }

  const [usedBr, usedPl] = await Promise.all([
    currency === "BRL" ? countActiveFounderSlotsByPlan(env, FOUNDER_PLAN_ID) : Promise.resolve(0),
    currency === "PLN" ? countActiveFounderSlotsByPlan(env, FOUNDER_PLAN_ID_PL) : Promise.resolve(0)
  ]);
  const founderEligibleBr = (tenant.planId === FOUNDER_PLAN_ID && tenant.subscriptionStatus === "active") || usedBr < FOUNDER_MAX_SLOTS;
  const founderEligiblePl = (tenant.planId === FOUNDER_PLAN_ID_PL && tenant.subscriptionStatus === "active") || usedPl < FOUNDER_MAX_SLOTS_PL;

  const catalog = getStripePlansCatalog({ founderEligibleBr, founderEligiblePl });
  const currencyPlans = catalog[currency] || (/^[A-Z]{3}$/.test(currency) ? catalog.USD : null);
  if (!currencyPlans) {
    throw fail("invalid-argument", "Moeda inválida. Use BRL, PLN, NOK, EUR, USD, GBP, AUD, CAD ou AED.");
  }
  const selectedPlan = currencyPlans.find((p) => p.tier === tier) || currencyPlans[0];

  const market = inferTenantMarket(tenant);
  const defaultReturn = market === "pl" ? "https://alansmsolutions.com/rezerwacje/" : "https://alansmsolutions.com/bookei/";
  const safeReturnUrl = sanitizeReturnUrl(rawReturnUrl, defaultReturn);
  const sep = safeReturnUrl.includes("?") ? "&" : "?";

  let customerId = text(tenant.stripeCustomerId, 80);
  if (!customerId) {
    const customer = await stripeRequest(env, "POST", "/customers", {
      name: text(tenant.name, 100) || "Bookei Workspace",
      email: text(claims.email, 254) || text(tenant.ownerEmail, 254) || "",
      "metadata[tenantId]": tenantId,
      "metadata[slug]": text(tenant.slug, 40)
    });
    customerId = text(customer?.id, 80);
    if (!customerId) throw fail("internal", "Stripe não retornou o identificador do cliente.", 502);
  }

  const session = await stripeRequest(env, "POST", "/checkout/sessions", {
    mode: "subscription",
    ...(selectedPlan.currency === "PLN" && text(env?.STRIPE_PLN_BLIK, 4) === "1"
      ? { "payment_method_types[0]": "card", "payment_method_types[1]": "blik" }
      : {}),
    customer: customerId,
    client_reference_id: tenantId,
    success_url: `${safeReturnUrl}${sep}stripe=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${safeReturnUrl}${sep}stripe=cancelled`,
    allow_promotion_codes: "true",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": selectedPlan.currency.toLowerCase(),
    "line_items[0][price_data][unit_amount]": String(selectedPlan.priceMinor),
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][product_data][name]": selectedPlan.name,
    "line_items[0][price_data][product_data][description]": `${selectedPlan.staffLabel} · ${selectedPlan.description}`,
    "metadata[tenantId]": tenantId,
    "metadata[planId]": selectedPlan.planId,
    "metadata[currency]": selectedPlan.currency,
    "metadata[tier]": selectedPlan.tier,
    "subscription_data[metadata][tenantId]": tenantId,
    "subscription_data[metadata][planId]": selectedPlan.planId,
    "subscription_data[metadata][currency]": selectedPlan.currency,
    "subscription_data[metadata][tier]": selectedPlan.tier
  });

  const checkoutUrl = text(session?.url, 1000);
  const sessionId = text(session?.id, 120);
  if (!checkoutUrl || !sessionId) {
    throw fail("internal", "Stripe não retornou o link do checkout.", 502);
  }

  const nowIso = new Date().toISOString();
  const writeTx = await rest.begin();
  try {
    const snap = await writeTx.get(`tenants/${tenantId}`);
    if (!snap.exists) throw fail("not-found", "Empresa não encontrada.", 404);
    writeTx.set(`tenants/${tenantId}`, {
      stripeCustomerId: customerId,
      stripeLastCheckoutSessionId: sessionId,
      stripePlanId: selectedPlan.planId,
      stripeCurrency: selectedPlan.currency,
      stripeExpectedMinor: selectedPlan.priceMinor,
      updatedAt: nowIso
    }, { merge: true });
    await writeTx.commit();
  } catch (e) {
    await writeTx.rollback().catch(() => {});
    throw e;
  }

  return {
    ok: true,
    tenantId,
    checkoutUrl,
    sessionId,
    customerId,
    planId: selectedPlan.planId,
    planName: selectedPlan.name,
    currency: selectedPlan.currency,
    amountMinor: selectedPlan.priceMinor,
    amountFormatted: selectedPlan.priceFormatted
  };
}

export async function createStripePortalSession(claims, input, env) {
  const tenantId = text(input?.tenantId, 128);
  const rawReturnUrl = text(input?.returnUrl, 500);
  if (!tenantId || tenantId.includes("/")) {
    throw fail("invalid-argument", "Empresa inválida.");
  }

  const rest = createFirestoreRest({ getAccessToken: env.getGoogleAccessToken });
  const tx = await rest.begin({ readOnly: true });
  let tenant;
  try {
    const [tSnap, mSnap] = await Promise.all([
      tx.get(`tenants/${tenantId}`),
      tx.get(`tenants/${tenantId}/members/${claims.sub}`)
    ]);
    await tx.rollback();
    if (!tSnap.exists || tSnap.fields?.status !== "active") {
      throw fail("not-found", "Empresa não encontrada.", 404);
    }
    if (!mSnap.exists || mSnap.fields?.status !== "active" || !["owner", "admin"].includes(mSnap.fields?.role)) {
      throw fail("permission-denied", "Apenas o proprietário ou administrador pode gerenciar a assinatura.", 403);
    }
    tenant = tSnap.fields || {};
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  }

  const customerId = text(tenant.stripeCustomerId, 80);
  if (!customerId) {
    throw fail("failed-precondition", "Esta empresa ainda não possui assinatura ativa no Stripe.", 412);
  }

  const market = inferTenantMarket(tenant);
  const defaultReturn = market === "pl" ? "https://alansmsolutions.com/rezerwacje/" : "https://alansmsolutions.com/bookei/";
  const safeReturnUrl = sanitizeReturnUrl(rawReturnUrl, defaultReturn);

  const portal = await stripeRequest(env, "POST", "/billing_portal/sessions", {
    customer: customerId,
    return_url: safeReturnUrl
  });
  const portalUrl = text(portal?.url, 1000);
  if (!portalUrl) throw fail("internal", "Stripe não retornou o link do portal de faturas.", 502);

  return { ok: true, portalUrl };
}

async function activateTenantFromStripe(env, ctx, {
  tenantId,
  eventId,
  invoiceId = "",
  subscriptionId = "",
  customerId = "",
  planId = "",
  currency = "",
  amountMinor = 0,
  periodEndSeconds = 0
}) {
  const rest = createFirestoreRest({ getAccessToken: env.getGoogleAccessToken });
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const tx = await rest.begin();
  let tenantSnapshot;
  let updatedEndsIso;
  let alreadyProcessed = false;
  try {
    const tSnap = await tx.get(`tenants/${tenantId}`);
    if (!tSnap.exists) {
      await tx.rollback();
      return { ok: true, ignored: true, reason: "tenant-not-found" };
    }
    tenantSnapshot = tSnap.fields || {};

    if ((eventId && tenantSnapshot.stripeLastEventId === eventId) ||
        (invoiceId && tenantSnapshot.stripeLastInvoiceId === invoiceId)) {
      await tx.rollback();
      alreadyProcessed = true;
      return { ok: true, idempotent: true, tenantId };
    }

    const currentSubEndMs = tenantSnapshot.subscriptionEndsAt ? Date.parse(tenantSnapshot.subscriptionEndsAt) : NaN;
    let targetEndMs;
    if (Number.isFinite(periodEndSeconds) && periodEndSeconds > Math.floor(nowMs / 1000)) {
      targetEndMs = periodEndSeconds * 1000;
    } else {
      const baseMs = Number.isFinite(currentSubEndMs) && currentSubEndMs > nowMs ? currentSubEndMs : nowMs;
      targetEndMs = baseMs + DEFAULT_BILLING_DAYS * 86400000;
    }
    updatedEndsIso = new Date(targetEndMs).toISOString();

    const effectivePlanId = text(planId, 40) || text(tenantSnapshot.stripePlanId, 40) || text(tenantSnapshot.planId, 40) || "solo-usd";
    const effectiveCurrency = text(currency, 10).toUpperCase() || text(tenantSnapshot.stripeCurrency, 10).toUpperCase() || "USD";

    tx.set(`tenants/${tenantId}`, {
      subscriptionStatus: "active",
      planId: effectivePlanId,
      paymentMethod: "stripe",
      paymentStatus: "approved",
      subscriptionEndsAt: updatedEndsIso,
      lastPaymentApprovedAt: nowIso,
      lastPaymentApprovedBy: "stripe-webhook",
      ...(customerId ? { stripeCustomerId: customerId } : {}),
      ...(subscriptionId ? { stripeSubscriptionId: subscriptionId } : {}),
      ...(eventId ? { stripeLastEventId: eventId } : {}),
      ...(invoiceId ? { stripeLastInvoiceId: invoiceId } : {}),
      stripePlanId: effectivePlanId,
      stripeCurrency: effectiveCurrency,
      updatedAt: nowIso
    }, { merge: true });
    await tx.commit();
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  }

  if (!alreadyProcessed && tenantSnapshot) {
    const effectiveCurrency = text(currency, 10).toUpperCase() || text(tenantSnapshot.stripeCurrency, 10).toUpperCase() || "USD";
    const effectiveMinor = Number(amountMinor) > 0 ? Number(amountMinor) : Number(tenantSnapshot.stripeExpectedMinor || 0);
    dispatchAdminAlert(env, ctx, {
      kind: "stripe_payment_confirmed",
      market: inferTenantMarket(tenantSnapshot),
      businessName: text(tenantSnapshot.name, 100),
      slug: text(tenantSnapshot.slug, 40),
      userName: text(tenantSnapshot.ownerName, 100) || text(tenantSnapshot.name, 100),
      userEmail: text(tenantSnapshot.ownerEmail, 254) || "",
      planId: text(planId, 40) || text(tenantSnapshot.stripePlanId, 40) || "stripe",
      amountFormatted: formatMoneyMinor(effectiveMinor, effectiveCurrency),
      txid: invoiceId || subscriptionId || eventId,
      subscriptionEndsAt: updatedEndsIso
    });
  }

  return {
    ok: true,
    activated: true,
    tenantId,
    subscriptionEndsAt: updatedEndsIso
  };
}

export async function handleStripeWebhook(request, env, ctx) {
  const webhookSecret = text(env?.STRIPE_WEBHOOK_SECRET, 400);
  if (!webhookSecret) {
    throw fail("failed-precondition", "Webhook Stripe não configurado no servidor (falta STRIPE_WEBHOOK_SECRET).", 503);
  }
  const rawBody = await request.text();
  const signature = request.headers.get("Stripe-Signature") || request.headers.get("stripe-signature") || "";
  const valid = await verifyStripeSignature(rawBody, signature, webhookSecret);
  if (!valid) {
    throw fail("unauthenticated", "Assinatura Stripe-Signature inválida.", 401);
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    throw fail("invalid-argument", "Payload JSON Stripe inválido.", 400);
  }

  const eventId = text(event?.id, 120);
  const eventType = text(event?.type, 80);
  const obj = event?.data?.object || {};

  if (eventType === "checkout.session.completed") {
    if (obj.mode !== "subscription") return { ok: true, ignored: true, eventType };
    const payStatus = text(obj.payment_status, 40);
    if (payStatus !== "paid" && payStatus !== "no_payment_required") {
      return { ok: true, ignored: true, eventType, paymentStatus: payStatus };
    }
    const tenantId = text(obj.metadata?.tenantId || obj.client_reference_id, 128);
    if (!tenantId || tenantId.includes("/")) return { ok: true, ignored: true, reason: "missing-tenant-id" };
    return activateTenantFromStripe(env, ctx, {
      tenantId,
      eventId,
      invoiceId: text(obj.invoice, 120),
      subscriptionId: text(obj.subscription, 120),
      customerId: text(obj.customer, 120),
      planId: text(obj.metadata?.planId, 40),
      currency: text(obj.currency || obj.metadata?.currency, 10),
      amountMinor: Number(obj.amount_total || 0)
    });
  }

  if (eventType === "invoice.paid") {
    const parentMeta = obj.parent?.subscription_details?.metadata || obj.subscription_details?.metadata || {};
    const lineItem = Array.isArray(obj.lines?.data) ? obj.lines.data[0] : null;
    const lineMeta = lineItem?.metadata || {};
    const tenantId = text(parentMeta.tenantId || lineMeta.tenantId || obj.metadata?.tenantId, 128);
    if (!tenantId || tenantId.includes("/")) return { ok: true, ignored: true, reason: "missing-tenant-id" };
    return activateTenantFromStripe(env, ctx, {
      tenantId,
      eventId,
      invoiceId: text(obj.id, 120),
      subscriptionId: text(obj.subscription || obj.parent?.subscription_details?.subscription, 120),
      customerId: text(obj.customer, 120),
      planId: text(parentMeta.planId || lineMeta.planId || obj.metadata?.planId, 40),
      currency: text(obj.currency || parentMeta.currency, 10),
      amountMinor: Number(obj.amount_paid || obj.total || 0),
      periodEndSeconds: Number(lineItem?.period?.end || 0)
    });
  }

  if (eventType === "invoice.payment_failed" || eventType === "customer.subscription.deleted") {
    const meta = obj.parent?.subscription_details?.metadata || obj.subscription_details?.metadata || obj.metadata || {};
    const tenantId = text(meta.tenantId, 128);
    if (!tenantId || tenantId.includes("/")) return { ok: true, ignored: true, reason: "missing-tenant-id" };
    const rest = createFirestoreRest({ getAccessToken: env.getGoogleAccessToken });
    const nowIso = new Date().toISOString();
    const tx = await rest.begin();
    try {
      const snap = await tx.get(`tenants/${tenantId}`);
      if (!snap.exists) {
        await tx.rollback();
        return { ok: true, ignored: true, reason: "tenant-not-found" };
      }
      tx.set(`tenants/${tenantId}`, {
        paymentStatus: eventType === "invoice.payment_failed" ? "past_due" : "cancelled",
        ...(eventType === "customer.subscription.deleted" ? { stripeSubscriptionStatus: "canceled" } : {}),
        updatedAt: nowIso
      }, { merge: true });
      await tx.commit();
    } catch (e) {
      await tx.rollback().catch(() => {});
      throw e;
    }
    return { ok: true, handled: true, eventType, tenantId };
  }

  return { ok: true, ignored: true, eventType };
}
