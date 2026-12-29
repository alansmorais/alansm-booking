import { createFirestoreRest } from "./firestore-rest.js";
import { billingCurrencyFor } from "./markets.js";
import { dispatchAdminAlert } from "./notifications.js";
import {
  formatBrlMinor,
  getAsaasEnvironment,
  getBrPlansCatalog,
  isAsaasConfigured,
  maskCpfCnpj
} from "./asaas.js";
import {
  getStripeMode,
  getStripePlansCatalog,
  isStripeConfigured
} from "./stripe.js";

const PROJECT_ID = "gen-lang-client-0623364466";
const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
const DB_ROOT = `https://firestore.googleapis.com/v1/${DOC_ROOT}`;

export const PIX_KEY = "34776327880";
export const PIX_KEY_TYPE = "CPF";
export const PIX_RECIPIENT_NAME = "Alan da Silva Morais";
export const PIX_RECIPIENT_CITY = "Sao Sebastiao";
export const BLIK_PHONE = "786847620";
export const BLIK_PHONE_FORMATTED = "786 847 620";
export const BLIK_RECIPIENT_NAME = "Alan da Silva Morais";
export const FOUNDER_PLAN_ID = "founder-20";
export const FOUNDER_PLAN_ID_PL = "founder-20-pl";
export const FOUNDER_PRICE_MINOR = 2000;
export const FOUNDER_CURRENCY = "BRL";
export const FOUNDER_PRICE_MINOR_PL = 2000;
export const FOUNDER_CURRENCY_PL = "PLN";
export const FOUNDER_MAX_SLOTS = 10;
export const FOUNDER_MAX_SLOTS_PL = 10;
export const DEFAULT_BILLING_DAYS = 30;
const DEFAULT_ADMIN_EMAILS = ["alanpkmorais@gmail.com", "alanpkmoraispl@gmail.com"];
const INTL_ACCESS_MESSAGES = {
  "subscription-expired": "Your Bookei subscription has expired. Renew it from the Billing page to restore access.",
  "trial-expired": "Your 7-day free trial has ended. Subscribe from the Billing page to keep using Bookei.",
  suspended: "Access to this business is suspended. Please contact support@bookei.app.br."
};

export function inferTenantMarket(tenant = {}) {
  const explicit = typeof tenant.market === "string" ? tenant.market.trim().toLowerCase() : "";
  if (explicit === "pl" || explicit === "br" || explicit === "intl") return explicit;
  const currency = typeof tenant.currency === "string" ? tenant.currency.trim().toUpperCase() : "";
  const timezone = typeof tenant.timezone === "string" ? tenant.timezone.trim() : "";
  if (currency === "PLN" || timezone === "Europe/Warsaw") return "pl";
  return "br";
}

const text = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });
const asciiUpper = (v, max) =>
  String(v || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase()
    .slice(0, max);

export function crc16Ccitt(payload) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function emv(id, value) {
  const str = String(value);
  return `${id}${String(str.length).padStart(2, "0")}${str}`;
}

export function buildPixBrCode({
  key = PIX_KEY,
  name = PIX_RECIPIENT_NAME,
  city = PIX_RECIPIENT_CITY,
  amountMinor = FOUNDER_PRICE_MINOR,
  txid = "ALANSMBOOKING"
} = {}) {
  const cleanKey = String(key || PIX_KEY).trim();
  const cleanName = asciiUpper(name || PIX_RECIPIENT_NAME, 25) || "ALAN DA SILVA MORAIS";
  const cleanCity = asciiUpper(city || PIX_RECIPIENT_CITY, 15) || "SAO SEBASTIAO";
  const cleanTxid = String(txid || "ALANSMBOOKING").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const amountStr = Number.isSafeInteger(amountMinor) && amountMinor > 0 ? (amountMinor / 100).toFixed(2) : "";

  const merchantAccountInfo = emv("00", "br.gov.bcb.pix") + emv("01", cleanKey);
  const additionalData = emv("05", cleanTxid);
  const withoutCrc =
    emv("00", "01") +
    emv("26", merchantAccountInfo) +
    emv("52", "0000") +
    emv("53", "986") +
    (amountStr ? emv("54", amountStr) : "") +
    emv("58", "BR") +
    emv("59", cleanName) +
    emv("60", cleanCity) +
    emv("62", additionalData) +
    "6304";
  return withoutCrc + crc16Ccitt(withoutCrc);
}

function evaluateTenantAccessCore(tenant = {}, nowMs = Date.now()) {
  const market = inferTenantMarket(tenant);
  const isPl = market === "pl";
  const status = text(tenant.subscriptionStatus, 40) || "";
  const planId = text(tenant.planId, 40) || "";
  const trialEndsAt = typeof tenant.trialEndsAt === "string" ? tenant.trialEndsAt : null;
  const subscriptionEndsAt = typeof tenant.subscriptionEndsAt === "string" ? tenant.subscriptionEndsAt : null;
  const paymentStatus = text(tenant.paymentStatus, 40) || "none";
  const paymentReportedAt = typeof tenant.paymentReportedAt === "string" ? tenant.paymentReportedAt : null;

  const trialEndsMs = trialEndsAt ? Date.parse(trialEndsAt) : NaN;
  const subEndsMs = subscriptionEndsAt ? Date.parse(subscriptionEndsAt) : NaN;

  if (status === "active") {
    if (Number.isFinite(subEndsMs) && subEndsMs <= nowMs) {
      return {
        allowed: false,
        market,
        reason: "subscription-expired",
        status: "expired",
        planId,
        trialEndsAt,
        subscriptionEndsAt,
        daysRemaining: 0,
        paymentStatus,
        paymentReportedAt,
        message: isPl
          ? "Twoja miesięczna subskrypcja wygasła. Wyślij przelew BLIK na numer 786 847 620 (20 PLN), aby odnowić dostęp."
          : "A sua assinatura mensal expirou. Faça o Pix para a chave 34776327880 para reativar o acesso."
      };
    }
    const daysRemaining = Number.isFinite(subEndsMs) ? Math.max(0, Math.ceil((subEndsMs - nowMs) / 86400000)) : null;
    return {
      allowed: true,
      market,
      reason: "active",
      status: "active",
      planId,
      trialEndsAt,
      subscriptionEndsAt,
      daysRemaining,
      paymentStatus,
      paymentReportedAt,
      message: ""
    };
  }

  if (status === "trialing") {
    if (Number.isFinite(trialEndsMs) && trialEndsMs <= nowMs) {
      return {
        allowed: false,
        market,
        reason: "trial-expired",
        status: "expired",
        planId,
        trialEndsAt,
        subscriptionEndsAt,
        daysRemaining: 0,
        paymentStatus,
        paymentReportedAt,
        message: isPl
          ? "7-dniowy okres próbny dobiegł końca. Wyślij przelew BLIK na numer 786 847 620 (20 PLN), aby odblokować konto."
          : "O teste gratuito de 7 dias terminou. Faça o Pix de R$ 20,00 para a chave 34776327880 para liberar a sua conta."
      };
    }
    const daysRemaining = Number.isFinite(trialEndsMs) ? Math.max(0, Math.ceil((trialEndsMs - nowMs) / 86400000)) : 7;
    return {
      allowed: true,
      market,
      reason: "trialing",
      status: "trialing",
      planId,
      trialEndsAt,
      subscriptionEndsAt,
      daysRemaining,
      paymentStatus,
      paymentReportedAt,
      message: ""
    };
  }

  if (status === "expired" || status === "suspended") {
    return {
      allowed: false,
      market,
      reason: status === "suspended" ? "suspended" : "trial-expired",
      status,
      planId,
      trialEndsAt,
      subscriptionEndsAt,
      daysRemaining: 0,
      paymentStatus,
      paymentReportedAt,
      message: isPl
        ? "Dostęp do tej firmy jest zablokowany w oczekiwaniu na potwierdzenie przelewu BLIK na numer 786 847 620."
        : "O acesso desta empresa está bloqueado aguardando confirmação do Pix para a chave 34776327880."
    };
  }

  return {
    allowed: true,
    market,
    reason: "legacy",
    status: status || "active",
    planId: planId || "standard",
    trialEndsAt,
    subscriptionEndsAt,
    daysRemaining: null,
    paymentStatus,
    paymentReportedAt,
    message: ""
  };
}

export function evaluateTenantAccess(tenant = {}, nowMs = Date.now()) {
  const access = evaluateTenantAccessCore(tenant, nowMs);
  if (access.market === "intl" && !access.allowed) return { ...access, message: INTL_ACCESS_MESSAGES[access.reason] || INTL_ACCESS_MESSAGES["trial-expired"] };
  return access;
}

export function isPlatformAdmin(claims, env) {
  if (!claims || claims.email_verified !== true) return false;
  const email = String(claims.email || "").trim().toLowerCase();
  if (!email) return false;
  const configured = String(env?.PLATFORM_ADMIN_EMAILS || "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  const allowed = new Set(configured.length ? configured : DEFAULT_ADMIN_EMAILS);
  return allowed.has(email);
}

function decodeValue(v) {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, decodeValue(x)]));
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decodeValue);
  return null;
}

function decodeDoc(doc) {
  return Object.fromEntries(Object.entries(doc?.fields || {}).map(([k, v]) => [k, decodeValue(v)]));
}

async function listAllTenantsRaw(env) {
  const token = await env.getGoogleAccessToken();
  const res = await fetch(`${DB_ROOT}/tenants?pageSize=200`, {
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw fail("internal", "Não foi possível consultar as empresas.", 500);
  return (payload.documents || []).map((doc) => ({
    id: String(doc.name || "").split("/").pop(),
    fields: decodeDoc(doc)
  }));
}

function countActiveFounderSlots(tenantsList, targetPlanId = FOUNDER_PLAN_ID, nowMs = Date.now()) {
  return tenantsList.filter(({ fields }) => {
    if (fields.status !== "active") return false;
    if (fields.planId !== targetPlanId) return false;
    const access = evaluateTenantAccess(fields, nowMs);
    return access.allowed && access.status === "active";
  }).length;
}

function makeTxid(slug, tenantId) {
  const cleanSlug = String(slug || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12);
  const suffix = String(tenantId || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6);
  return (`ASM${cleanSlug}${suffix}`).slice(0, 25) || "ALANSMBOOKING";
}

export async function getBillingStatus(claims, input, env) {
  const tenantId = text(input?.tenantId, 128);
  if (!tenantId || tenantId.includes("/")) throw fail("invalid-argument", "Empresa inválida.");

  const rest = createFirestoreRest({ getAccessToken: env.getGoogleAccessToken });
  const tx = await rest.begin({ readOnly: true });
  let tenant, member;
  try {
    const [tSnap, mSnap] = await Promise.all([
      tx.get(`tenants/${tenantId}`),
      tx.get(`tenants/${tenantId}/members/${claims.sub}`)
    ]);
    await tx.rollback();
    if (!tSnap.exists) throw fail("not-found", "Empresa não encontrada.", 404);
    if (!mSnap.exists || mSnap.fields?.status !== "active" || !["owner", "admin"].includes(mSnap.fields?.role)) {
      throw fail("permission-denied", "Apenas o proprietário ou administrador pode consultar a assinatura.", 403);
    }
    tenant = tSnap.fields || {};
    member = mSnap.fields || {};
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  }

  const allTenants = await listAllTenantsRaw(env);
  const market = inferTenantMarket(tenant);
  const isPl = market === "pl";
  const targetPlanId = isPl ? FOUNDER_PLAN_ID_PL : FOUNDER_PLAN_ID;
  const maxSlots = isPl ? FOUNDER_MAX_SLOTS_PL : FOUNDER_MAX_SLOTS;
  const founderSlotsUsed = countActiveFounderSlots(allTenants, targetPlanId);
  const alreadyFounder = tenant.planId === targetPlanId && tenant.subscriptionStatus === "active";
  const founderSlotsRemaining = Math.max(0, maxSlots - founderSlotsUsed);
  const access = evaluateTenantAccess(tenant);
  const txid = makeTxid(tenant.slug, tenantId);

  const stripeEnabled = isStripeConfigured(env);
  const stripeMode = getStripeMode(env);
  const founderSlotsUsedBr = isPl ? countActiveFounderSlots(allTenants, FOUNDER_PLAN_ID) : founderSlotsUsed;
  const founderSlotsUsedPl = isPl ? founderSlotsUsed : countActiveFounderSlots(allTenants, FOUNDER_PLAN_ID_PL);
  const founderEligibleBrAll = (tenant.planId === FOUNDER_PLAN_ID && tenant.subscriptionStatus === "active") || founderSlotsUsedBr < FOUNDER_MAX_SLOTS;
  const founderEligiblePlAll = (tenant.planId === FOUNDER_PLAN_ID_PL && tenant.subscriptionStatus === "active") || founderSlotsUsedPl < FOUNDER_MAX_SLOTS_PL;
  const stripeInfo = {
    enabled: stripeEnabled,
    mode: stripeMode,
    customerId: text(tenant.stripeCustomerId, 80),
    subscriptionId: text(tenant.stripeSubscriptionId, 80),
    planId: text(tenant.stripePlanId, 40) || "",
    currency: text(tenant.stripeCurrency, 10).toUpperCase() || (market === "intl" ? billingCurrencyFor(tenant.currency) : isPl ? "PLN" : "BRL"),
    plans: getStripePlansCatalog({ founderEligibleBr: founderEligibleBrAll, founderEligiblePl: founderEligiblePlAll })
  };

  if (market === "intl") {
    return {
      ok: true,
      market: "intl",
      paymentMethod: "stripe",
      tenant: { tenantId, name: text(tenant.name, 80), slug: text(tenant.slug, 40), role: member.role, market: "intl" },
      access,
      offer: null,
      stripe: stripeInfo,
      pix: null,
      blik: null,
      asaas: null
    };
  }

  if (isPl) {
    const blikPhone = text(env?.BLIK_PHONE, 30) || BLIK_PHONE;
    const blikPhoneFormatted = blikPhone.replace(/^(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3");
    const blikRecipient = text(env?.BLIK_RECIPIENT_NAME, 60) || BLIK_RECIPIENT_NAME;
    return {
      ok: true,
      market: "pl",
      paymentMethod: "blik",
      tenant: { tenantId, name: text(tenant.name, 80), slug: text(tenant.slug, 40), role: member.role, market: "pl" },
      access,
      offer: {
        planId: FOUNDER_PLAN_ID_PL,
        label: "Oferta startowa · 10 pierwszych firm",
        priceMinor: FOUNDER_PRICE_MINOR_PL,
        currency: FOUNDER_CURRENCY_PL,
        billingDays: DEFAULT_BILLING_DAYS,
        founderSlotsUsed,
        founderSlotsMax: FOUNDER_MAX_SLOTS_PL,
        founderSlotsRemaining,
        eligible: alreadyFounder || founderSlotsRemaining > 0
      },
      blik: {
        phone: blikPhone,
        phoneFormatted: blikPhoneFormatted,
        recipientName: blikRecipient,
        amountMinor: FOUNDER_PRICE_MINOR_PL,
        amountFormatted: "20,00 zł",
        title: txid,
        txid
      },
      stripe: stripeInfo,
      pix: null
    };
  }

  const pixKey = text(env?.PIX_KEY, 80) || PIX_KEY;
  const pixRecipient = text(env?.PIX_RECIPIENT_NAME, 60) || PIX_RECIPIENT_NAME;
  const pixCity = text(env?.PIX_RECIPIENT_CITY, 40) || PIX_RECIPIENT_CITY;
  const brCode = buildPixBrCode({
    key: pixKey,
    name: pixRecipient,
    city: pixCity,
    amountMinor: FOUNDER_PRICE_MINOR,
    txid
  });

  const founderEligible = alreadyFounder || founderSlotsRemaining > 0;
  const asaasEnabled = isAsaasConfigured(env);
  const pendingPixPayload = text(tenant.asaasPixPayload, 600);
  const pendingPayment = pendingPixPayload
    ? {
        paymentId: text(tenant.asaasLastPaymentId, 80),
        planId: text(tenant.asaasPlanId, 40) || FOUNDER_PLAN_ID,
        amountMinor: Number.isSafeInteger(tenant.asaasExpectedMinor) ? tenant.asaasExpectedMinor : FOUNDER_PRICE_MINOR,
        amountFormatted: formatBrlMinor(Number.isSafeInteger(tenant.asaasExpectedMinor) ? tenant.asaasExpectedMinor : FOUNDER_PRICE_MINOR),
        dueDate: text(tenant.asaasLastDueDate, 32),
        invoiceUrl: text(tenant.asaasLastInvoiceUrl, 400),
        pixPayload: pendingPixPayload,
        expirationDate: text(tenant.asaasPixExpirationDate, 64)
      }
    : null;

  return {
    ok: true,
    market: "br",
    paymentMethod: asaasEnabled ? "asaas_pix" : "pix",
    tenant: { tenantId, name: text(tenant.name, 80), slug: text(tenant.slug, 40), role: member.role, market: "br" },
    access,
    offer: {
      planId: FOUNDER_PLAN_ID,
      label: "Oferta de Lançamento · 10 primeiros clientes",
      priceMinor: FOUNDER_PRICE_MINOR,
      currency: FOUNDER_CURRENCY,
      billingDays: DEFAULT_BILLING_DAYS,
      founderSlotsUsed,
      founderSlotsMax: FOUNDER_MAX_SLOTS,
      founderSlotsRemaining,
      eligible: founderEligible
    },
    asaas: {
      enabled: asaasEnabled,
      environment: getAsaasEnvironment(env),
      subscriptionId: text(tenant.asaasSubscriptionId, 80),
      planId: text(tenant.asaasPlanId, 40) || (founderEligible ? FOUNDER_PLAN_ID : "solo-br"),
      hasCpfCnpj: Boolean(text(tenant.asaasCpfCnpj, 20)),
      cpfCnpjMasked: maskCpfCnpj(tenant.asaasCpfCnpj),
      lastConfirmedPaymentId: text(tenant.asaasLastConfirmedPaymentId, 80),
      plans: getBrPlansCatalog({ founderEligible }),
      pendingPayment
    },
    stripe: stripeInfo,
    pix: {
      key: pixKey,
      keyType: PIX_KEY_TYPE,
      recipientName: pixRecipient,
      city: pixCity,
      amountMinor: FOUNDER_PRICE_MINOR,
      amountFormatted: "R$ 20,00",
      txid,
      brCode
    },
    blik: null
  };
}

export async function reportPixPayment(claims, input, env, ctx) {
  const tenantId = text(input?.tenantId, 128);
  const payerName = text(input?.payerName, 100);
  const note = text(input?.note, 300);
  if (!tenantId || tenantId.includes("/")) throw fail("invalid-argument", "Empresa inválida.");
  if (payerName.length < 2) throw fail("invalid-argument", "Informe o nome do titular do pagamento.");

  const rest = createFirestoreRest({ getAccessToken: env.getGoogleAccessToken });
  const tx = await rest.begin();
  try {
    const [tSnap, mSnap] = await Promise.all([
      tx.get(`tenants/${tenantId}`),
      tx.get(`tenants/${tenantId}/members/${claims.sub}`)
    ]);
    if (!tSnap.exists || tSnap.fields?.status !== "active") throw fail("not-found", "Empresa não encontrada.", 404);
    if (!mSnap.exists || mSnap.fields?.status !== "active" || !["owner", "admin"].includes(mSnap.fields?.role)) {
      throw fail("permission-denied", "Apenas o proprietário ou administrador pode informar o pagamento.", 403);
    }
    const tenant = tSnap.fields || {};
    const market = inferTenantMarket(tenant);
    const isPl = market === "pl";
    const paymentMethod = isPl ? "blik" : "pix";
    const expectedMinor = isPl ? FOUNDER_PRICE_MINOR_PL : FOUNDER_PRICE_MINOR;
    const expectedCurrency = isPl ? FOUNDER_CURRENCY_PL : FOUNDER_CURRENCY;
    const txid = makeTxid(tenant.slug, tenantId);
    const reportedAt = new Date().toISOString();
    tx.transform(
      `tenants/${tenantId}`,
      {
        paymentStatus: "pending_review",
        paymentMethod,
        paymentMarket: market,
        paymentCurrency: expectedCurrency,
        paymentReportedAt: reportedAt,
        paymentPayerName: payerName,
        paymentNote: note,
        paymentTxid: txid,
        paymentExpectedMinor: expectedMinor,
        paymentReportedByUid: claims.sub,
        paymentReportedByEmail: text(claims.email, 254)
      },
      ["updatedAt"],
      { merge: true }
    );
    tx.transform(
      `tenants/${tenantId}/auditLog/${crypto.randomUUID().replace(/-/g, "")}`,
      {
        tenantId,
        actorUid: claims.sub,
        action: isPl ? "billing.blik_payment_reported" : "billing.pix_payment_reported",
        resourceType: "tenant",
        resourceId: tenantId,
        payerName,
        txid,
        paymentMethod,
        currency: expectedCurrency,
        amountMinor: expectedMinor
      },
      ["createdAt"]
    );
    await tx.commit();
    dispatchAdminAlert(env, ctx, {
      kind: "pix_reported",
      market,
      paymentMethod,
      userName: payerName,
      userEmail: text(claims.email, 254),
      businessName: text(tenant.name, 80),
      slug: text(tenant.slug, 40),
      txid,
      note
    });
    return {
      ok: true,
      market,
      paymentMethod,
      paymentStatus: "pending_review",
      paymentReportedAt: reportedAt,
      txid,
      message: isPl
        ? "Zgłoszenie przelewu BLIK zostało zapisane! Twoje konto zostanie odblokowane zaraz po potwierdzeniu wpłaty na numer 786 847 620."
        : "Aviso de Pix registado! A sua conta será liberada assim que confirmarmos o recebimento na chave 34776327880."
    };
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  }
}

export async function adminListTenants(claims, env) {
  if (!isPlatformAdmin(claims, env)) {
    throw fail("permission-denied", "Acesso restrito ao administrador da plataforma.", 403);
  }
  const all = await listAllTenantsRaw(env);
  const nowMs = Date.now();
  const founderSlotsUsed = countActiveFounderSlots(all, FOUNDER_PLAN_ID, nowMs);
  const founderSlotsUsedPl = countActiveFounderSlots(all, FOUNDER_PLAN_ID_PL, nowMs);

  const tenants = all
    .filter(({ fields }) => fields.status === "active")
    .map(({ id, fields }) => {
      const access = evaluateTenantAccess(fields, nowMs);
      const market = inferTenantMarket(fields);
      return {
        tenantId: id,
        name: text(fields.name, 80),
        slug: text(fields.slug, 40),
        market,
        currency: text(fields.currency, 3) || (market === "pl" ? "PLN" : "BRL"),
        paymentMethod: text(fields.paymentMethod, 16) || (market === "pl" ? "blik" : "pix"),
        planId: text(fields.planId, 40) || "trial",
        subscriptionStatus: access.status,
        accessAllowed: access.allowed,
        accessReason: access.reason,
        trialStartedAt: fields.trialStartedAt || null,
        trialEndsAt: fields.trialEndsAt || null,
        subscriptionEndsAt: fields.subscriptionEndsAt || null,
        daysRemaining: access.daysRemaining,
        paymentStatus: access.paymentStatus,
        paymentReportedAt: access.paymentReportedAt,
        paymentPayerName: text(fields.paymentPayerName, 100),
        paymentNote: text(fields.paymentNote, 300),
        paymentTxid: text(fields.paymentTxid, 40) || makeTxid(fields.slug, id),
        paymentReportedByEmail: text(fields.paymentReportedByEmail, 254),
        lastPaymentApprovedAt: fields.lastPaymentApprovedAt || null
      };
    })
    .sort((a, b) => {
      const rank = (x) => (x.paymentStatus === "pending_review" ? 0 : !x.accessAllowed ? 1 : x.subscriptionStatus === "trialing" ? 2 : 3);
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });

  return {
    ok: true,
    summary: {
      totalTenants: tenants.length,
      pendingPixReview: tenants.filter((t) => t.paymentStatus === "pending_review").length,
      expiredCount: tenants.filter((t) => !t.accessAllowed).length,
      trialingCount: tenants.filter((t) => t.subscriptionStatus === "trialing" && t.accessAllowed).length,
      activePaidCount: tenants.filter((t) => t.subscriptionStatus === "active" && t.accessAllowed).length,
      founderSlotsUsed,
      founderSlotsMax: FOUNDER_MAX_SLOTS,
      founderSlotsRemaining: Math.max(0, FOUNDER_MAX_SLOTS - founderSlotsUsed),
      founderSlotsUsedPl,
      founderSlotsMaxPl: FOUNDER_MAX_SLOTS_PL,
      founderSlotsRemainingPl: Math.max(0, FOUNDER_MAX_SLOTS_PL - founderSlotsUsedPl)
    },
    tenants
  };
}

export async function adminUpdateSubscription(claims, input, env, { nowMs: overrideNowMs } = {}) {
  if (!isPlatformAdmin(claims, env)) {
    throw fail("permission-denied", "Acesso restrito ao administrador da plataforma.", 403);
  }
  const tenantId = text(input?.tenantId, 128);
  const action = text(input?.action, 32);
  const days = Number.isInteger(input?.days) ? input.days : DEFAULT_BILLING_DAYS;
  const explicitPlanId = text(input?.planId, 40);
  const note = text(input?.note, 300);

  if (!tenantId || tenantId.includes("/")) throw fail("invalid-argument", "Empresa inválida.");
  if (!["activate", "expire", "extend_trial"].includes(action)) {
    throw fail("invalid-argument", "Ação de assinatura inválida.");
  }
  if (action !== "expire" && (!Number.isInteger(days) || days < 1 || days > 3650)) {
    throw fail("invalid-argument", "Informe um período entre 1 e 3650 dias.");
  }

  const all = await listAllTenantsRaw(env);
  const founderSlotsUsedBr = countActiveFounderSlots(all, FOUNDER_PLAN_ID);
  const founderSlotsUsedPl = countActiveFounderSlots(all, FOUNDER_PLAN_ID_PL);

  const rest = createFirestoreRest({
    getAccessToken: env.getGoogleAccessToken,
    fetchImpl: typeof env?.fetchFn === "function" ? env.fetchFn : fetch
  });
  const tx = await rest.begin();
  try {
    const tSnap = await tx.get(`tenants/${tenantId}`);
    if (!tSnap.exists) throw fail("not-found", "Empresa não encontrada.", 404);
    const tenant = tSnap.fields || {};
    const market = inferTenantMarket(tenant);
    const rawBillingDay = Number(tenant.billingDayOfMonth);
    const monthlyBillingDay =
      Number.isInteger(rawBillingDay) && rawBillingDay >= 1 && rawBillingDay <= 28
        ? rawBillingDay
        : tenantId === "espaco-angelica"
          ? 10
          : tenantId === "jessica-franco"
            ? 28
            : 0;
    const isStandaloneMonthly = monthlyBillingDay > 0 && (tenant.externalStandalone === true || tenantId === "espaco-angelica" || tenantId === "jessica-franco");
    const existingPlanId = text(tenant.planId, 40);
    const requestedPlanId = isStandaloneMonthly && existingPlanId
      ? existingPlanId
      : explicitPlanId || (market === "pl" ? FOUNDER_PLAN_ID_PL : FOUNDER_PLAN_ID);
    const nowMs = Number.isFinite(overrideNowMs) ? overrideNowMs : Date.now();
    const nowIso = new Date(nowMs).toISOString();

    let patch = {};
    let auditAction = "billing.subscription_updated";

    if (action === "activate") {
      if (requestedPlanId === FOUNDER_PLAN_ID) {
        const alreadyActiveFounder = tenant.planId === FOUNDER_PLAN_ID && evaluateTenantAccess(tenant, nowMs).status === "active";
        if (!alreadyActiveFounder && founderSlotsUsedBr >= FOUNDER_MAX_SLOTS) {
          throw fail("failed-precondition", `Limite de ${FOUNDER_MAX_SLOTS} clientes da oferta de R$ 20,00 já foi atingido. Utilize o plano padrão.`, 412);
        }
      } else if (requestedPlanId === FOUNDER_PLAN_ID_PL) {
        const alreadyActiveFounderPl = tenant.planId === FOUNDER_PLAN_ID_PL && evaluateTenantAccess(tenant, nowMs).status === "active";
        if (!alreadyActiveFounderPl && founderSlotsUsedPl >= FOUNDER_MAX_SLOTS_PL) {
          throw fail("failed-precondition", `Limit ${FOUNDER_MAX_SLOTS_PL} firm w ofercie startowej 20 PLN został osiągnięty. Użyj planu standardowego.`, 412);
        }
      }
      let nextEndIso;
      let monthlyCyclePatch = {};
      if (monthlyBillingDay > 0) {
        const spParts = new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Sao_Paulo",
          year: "numeric",
          month: "2-digit"
        }).formatToParts(new Date(nowMs));
        const spY = Number(spParts.find((p) => p.type === "year")?.value || "2026");
        const spM = Number(spParts.find((p) => p.type === "month")?.value || "12");
        const currentCycle = `${String(spY).padStart(4, "0")}-${String(spM).padStart(2, "0")}`;
        const prevY = spM <= 1 ? spY - 1 : spY;
        const prevM = spM <= 1 ? 12 : spM - 1;
        const prevCycle = `${String(prevY).padStart(4, "0")}-${String(prevM).padStart(2, "0")}`;
        const prevCycles = Array.isArray(tenant.asaasPaidCycles)
          ? tenant.asaasPaidCycles.filter((c) => typeof c === "string" && /^\d{4}-\d{2}$/.test(c))
          : [];
        const startCycle = text(tenant.billingStartCycle, 7) || (tenantId === "espaco-angelica" ? "2027-01" : "2026-12");
        const reportedCycle = text(tenant.paymentReportedCycle, 7);
        let paidCycle;
        if (/^\d{4}-\d{2}$/.test(reportedCycle)) {
          paidCycle = reportedCycle;
        } else if (prevCycle >= startCycle && !prevCycles.includes(prevCycle) && text(tenant.asaasLastPaidCycle, 7) !== prevCycle) {
          paidCycle = prevCycle;
        } else {
          paidCycle = currentCycle;
        }
        const [py, pm] = paidCycle.split("-").map(Number);
        const nextY = pm === 12 ? py + 1 : py;
        const nextM = pm === 12 ? 1 : pm + 1;
        const nextMonthStr = `${String(nextY).padStart(4, "0")}-${String(nextM).padStart(2, "0")}`;
        const dayStr = String(monthlyBillingDay).padStart(2, "0");
        nextEndIso = new Date(`${nextMonthStr}-${dayStr}T23:59:59.999-03:00`).toISOString();
        monthlyCyclePatch = {
          asaasLastPaidCycle: paidCycle,
          asaasPaidCycles: Array.from(new Set([...prevCycles, paidCycle])).sort().slice(-24),
          paymentReportedCycle: ""
        };
      } else {
        const existingEndMs = typeof tenant.subscriptionEndsAt === "string" ? Date.parse(tenant.subscriptionEndsAt) : NaN;
        const baseMs = Number.isFinite(existingEndMs) && existingEndMs > nowMs ? existingEndMs : nowMs;
        nextEndIso = new Date(baseMs + days * 86400000).toISOString();
      }
      patch = {
        planId: requestedPlanId,
        subscriptionStatus: "active",
        subscriptionEndsAt: nextEndIso,
        paymentStatus: "approved",
        lastPaymentApprovedAt: nowIso,
        lastPaymentApprovedBy: text(claims.email, 254),
        lastPaymentAdminNote: note,
        ...monthlyCyclePatch
      };
      auditAction = market === "pl" ? "billing.blik_approved_activated" : "billing.pix_approved_activated";
    } else if (action === "expire") {
      patch = {
        subscriptionStatus: "expired",
        paymentStatus: "none",
        lastPaymentAdminNote: note
      };
      auditAction = "billing.subscription_expired";
    } else if (action === "extend_trial") {
      const existingTrialMs = typeof tenant.trialEndsAt === "string" ? Date.parse(tenant.trialEndsAt) : NaN;
      const baseMs = Number.isFinite(existingTrialMs) && existingTrialMs > nowMs ? existingTrialMs : nowMs;
      const nextTrialIso = new Date(baseMs + days * 86400000).toISOString();
      patch = {
        subscriptionStatus: "trialing",
        trialEndsAt: nextTrialIso,
        lastPaymentAdminNote: note
      };
      auditAction = "billing.trial_extended";
    }

    tx.transform(`tenants/${tenantId}`, patch, ["updatedAt"], { merge: true });
    tx.transform(
      `tenants/${tenantId}/auditLog/${crypto.randomUUID().replace(/-/g, "")}`,
      {
        tenantId,
        actorUid: claims.sub,
        actorEmail: text(claims.email, 254),
        action: auditAction,
        resourceType: "tenant",
        resourceId: tenantId,
        days: action === "expire" ? 0 : days,
        planId: patch.planId || text(tenant.planId, 40)
      },
      ["createdAt"]
    );
    await tx.commit();
    return { ok: true, tenantId, market, ...patch };
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  }
}
