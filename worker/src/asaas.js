import { createFirestoreRest } from "./firestore-rest.js";
import { dispatchAdminAlert } from "./notifications.js";
import {
  DEFAULT_BILLING_DAYS,
  FOUNDER_MAX_SLOTS,
  FOUNDER_PLAN_ID,
  FOUNDER_PRICE_MINOR,
  evaluateTenantAccess,
  inferTenantMarket
} from "./billing.js";

const PROJECT_ID = "gen-lang-client-0623364466";
const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
const DB_ROOT = `https://firestore.googleapis.com/v1/${DOC_ROOT}`;

export const SOLO_REGULAR_PLAN_ID = "solo-br";
export const SOLO_REGULAR_PRICE_MINOR = 2900;
export const STUDIO_BR_PLAN_ID = "studio-br";
export const STUDIO_BR_PRICE_MINOR = 15000;

const text = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const digitsOnly = (v, max = 20) => String(v || "").replace(/\D+/g, "").slice(0, max);
const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });

export function isAsaasConfigured(env) {
  return Boolean(text(env?.ASAAS_API_KEY, 400));
}

export function getAsaasEnvironment(env) {
  const raw = String(env?.ASAAS_ENV || "production").trim().toLowerCase();
  return raw === "sandbox" ? "sandbox" : "production";
}

export function getAsaasBaseUrl(env) {
  return getAsaasEnvironment(env) === "sandbox"
    ? "https://api-sandbox.asaas.com/v3"
    : "https://api.asaas.com/v3";
}

export function isValidCpf(raw) {
  const cpf = digitsOnly(raw, 11);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(cpf[i]) * (10 - i);
  let rev = 11 - (sum % 11);
  if (rev >= 10) rev = 0;
  if (rev !== Number(cpf[9])) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(cpf[i]) * (11 - i);
  rev = 11 - (sum % 11);
  if (rev >= 10) rev = 0;
  return rev === Number(cpf[10]);
}

export function isValidCnpj(raw) {
  const cnpj = digitsOnly(raw, 14);
  if (cnpj.length !== 14 || /^(\d)\1{13}$/.test(cnpj)) return false;
  const calc = (len) => {
    let sum = 0;
    let pos = len - 7;
    for (let i = len; i >= 1; i--) {
      sum += Number(cnpj[len - i]) * pos--;
      if (pos < 2) pos = 9;
    }
    const res = sum % 11;
    return res < 2 ? 0 : 11 - res;
  };
  return calc(12) === Number(cnpj[12]) && calc(13) === Number(cnpj[13]);
}

export function isValidCpfCnpj(raw) {
  const clean = digitsOnly(raw, 14);
  if (clean.length === 11) return isValidCpf(clean);
  if (clean.length === 14) return isValidCnpj(clean);
  return false;
}

export function maskCpfCnpj(raw) {
  const clean = digitsOnly(raw, 14);
  if (clean.length === 11) return `${clean.slice(0, 3)}.***.***-${clean.slice(9)}`;
  if (clean.length === 14) return `${clean.slice(0, 2)}.***.***/${clean.slice(8, 12)}-${clean.slice(12)}`;
  return "";
}

export function formatBrlMinor(minor) {
  const val = Number.isSafeInteger(minor) ? minor / 100 : 0;
  return `R$ ${val.toFixed(2).replace(".", ",")}`;
}

export function getBrPlansCatalog({ founderEligible = true } = {}) {
  return [
    founderEligible
      ? {
          id: FOUNDER_PLAN_ID,
          name: "Solo (Oferta Fundadora)",
          staffLabel: "1 profissional",
          priceMinor: FOUNDER_PRICE_MINOR,
          priceFormatted: formatBrlMinor(FOUNDER_PRICE_MINOR),
          regularPriceFormatted: formatBrlMinor(SOLO_REGULAR_PRICE_MINOR),
          description: "Assinatura mensal Pix · 0% comissão · 10 primeiras empresas"
        }
      : {
          id: SOLO_REGULAR_PLAN_ID,
          name: "Solo",
          staffLabel: "1 profissional",
          priceMinor: SOLO_REGULAR_PRICE_MINOR,
          priceFormatted: formatBrlMinor(SOLO_REGULAR_PRICE_MINOR),
          description: "Assinatura mensal Pix · 0% comissão · 1 profissional"
        },
    {
      id: STUDIO_BR_PLAN_ID,
      name: "Studio",
      staffLabel: "3 a 5 profissionais",
      priceMinor: STUDIO_BR_PRICE_MINOR,
      priceFormatted: formatBrlMinor(STUDIO_BR_PRICE_MINOR),
      description: "Assinatura mensal Pix · 0% comissão · até 5 profissionais"
    }
  ];
}

function resolveBrPlan(requestedPlanId, founderEligible) {
  const id = text(requestedPlanId, 40);
  if (id === STUDIO_BR_PLAN_ID) {
    return { id: STUDIO_BR_PLAN_ID, name: "Plano Studio (3–5 profissionais)", priceMinor: STUDIO_BR_PRICE_MINOR };
  }
  if (id === SOLO_REGULAR_PLAN_ID) {
    return { id: SOLO_REGULAR_PLAN_ID, name: "Plano Solo", priceMinor: SOLO_REGULAR_PRICE_MINOR };
  }
  if (id === FOUNDER_PLAN_ID || !id) {
    if (founderEligible) {
      return { id: FOUNDER_PLAN_ID, name: "Plano Solo (Oferta Fundadora)", priceMinor: FOUNDER_PRICE_MINOR };
    }
    return { id: SOLO_REGULAR_PLAN_ID, name: "Plano Solo", priceMinor: SOLO_REGULAR_PRICE_MINOR };
  }
  throw fail("invalid-argument", "Plano selecionado inválido.");
}

function todaySaoPauloIso() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

export async function asaasRequest(env, path, init = {}) {
  const apiKey = text(env?.ASAAS_API_KEY, 400);
  if (!apiKey) {
    throw fail("failed-precondition", "A integração automática Asaas ainda não está ativa neste ambiente.", 503);
  }
  const fetchFn = typeof env?.fetchFn === "function" ? env.fetchFn : fetch;
  const url = `${getAsaasBaseUrl(env)}${path}`;
  const res = await fetchFn(url, {
    ...init,
    headers: {
      access_token: apiKey,
      "content-type": "application/json",
      "user-agent": "Bookei-SaaS/1.0",
      ...(init.headers || {})
    }
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const firstErr = Array.isArray(payload?.errors) && payload.errors[0]?.description
      ? payload.errors[0].description
      : payload?.message || "Falha ao comunicar com o Asaas.";
    throw fail("failed-precondition", `Asaas: ${firstErr}`, res.status >= 500 ? 502 : 400);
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
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, decodeValue(x)]));
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decodeValue);
  return null;
}

function decodeDoc(doc) {
  return Object.fromEntries(Object.entries(doc?.fields || {}).map(([k, v]) => [k, decodeValue(v)]));
}

async function listAllTenants(env) {
  const fetchFn = typeof env?.fetchFn === "function" ? env.fetchFn : fetch;
  const token = await env.getGoogleAccessToken();
  const res = await fetchFn(`${DB_ROOT}/tenants?pageSize=200`, {
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw fail("internal", "Não foi possível consultar as empresas.", 500);
  return (payload.documents || []).map((doc) => ({
    id: String(doc.name || "").split("/").pop(),
    fields: decodeDoc(doc)
  }));
}

function countActiveBrFounderSlots(tenantsList, nowMs = Date.now()) {
  return tenantsList.filter(({ fields }) => {
    if (fields.status !== "active") return false;
    if (fields.planId !== FOUNDER_PLAN_ID) return false;
    const access = evaluateTenantAccess(fields, nowMs);
    return access.allowed && access.status === "active";
  }).length;
}

function timingSafeEqualStr(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (!sa || !sb || sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

export function parseExternalReference(ref) {
  const str = String(ref || "").trim();
  const match = str.match(/^bookei:([A-Za-z0-9_-]{3,128})(?::([A-Za-z0-9_-]{2,40}))?(?::(\d{4}-\d{2}))?$/);
  if (!match) return null;
  return { tenantId: match[1], planId: match[2] || "", cycleMonth: match[3] || "" };
}

export async function createAsaasPixSubscription(claims, input, env) {
  const tenantId = text(input?.tenantId, 128);
  const requestedPlanId = text(input?.planId, 40);
  const payerNameInput = text(input?.payerName, 100);
  const cpfCnpjInput = digitsOnly(input?.cpfCnpj, 14);
  const mobilePhoneInput = digitsOnly(input?.mobilePhone, 15);

  if (!tenantId || tenantId.includes("/")) throw fail("invalid-argument", "Empresa inválida.");
  if (!isAsaasConfigured(env)) {
    throw fail("failed-precondition", "Pagamento automático via Asaas ainda não foi configurado.", 503);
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
    if (!tSnap.exists || tSnap.fields?.status !== "active") throw fail("not-found", "Empresa não encontrada.", 404);
    if (!mSnap.exists || mSnap.fields?.status !== "active" || !["owner", "admin"].includes(mSnap.fields?.role)) {
      throw fail("permission-denied", "Apenas o proprietário ou administrador pode gerar a assinatura.", 403);
    }
    tenant = tSnap.fields || {};
  } catch (e) {
    await readTx.rollback().catch(() => {});
    throw e;
  }

  if (inferTenantMarket(tenant) === "pl") {
    throw fail("failed-precondition", "Asaas Pix está disponível apenas para contas do Brasil.");
  }

  const cpfCnpj = cpfCnpjInput || digitsOnly(tenant.asaasCpfCnpj, 14);
  if (!isValidCpfCnpj(cpfCnpj)) {
    throw fail("invalid-argument", "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido para gerar o Pix.");
  }

  const customerName = payerNameInput || text(tenant.name, 80) || text(claims.name, 80) || "Cliente Bookei";
  const customerEmail = text(claims.email, 254);

  const allTenants = await listAllTenants(env);
  const founderUsed = countActiveBrFounderSlots(allTenants);
  const alreadyFounder = tenant.planId === FOUNDER_PLAN_ID && tenant.subscriptionStatus === "active";
  const founderEligible = alreadyFounder || founderUsed < FOUNDER_MAX_SLOTS;
  const plan = resolveBrPlan(requestedPlanId, founderEligible);
  const externalReference = `bookei:${tenantId}:${plan.id}`;

  // 1. Create or reuse Asaas customer
  let asaasCustomerId = text(tenant.asaasCustomerId, 80);
  if (!asaasCustomerId) {
    const createdCustomer = await asaasRequest(env, "/customers", {
      method: "POST",
      body: JSON.stringify({
        name: customerName,
        email: customerEmail || undefined,
        cpfCnpj,
        mobilePhone: mobilePhoneInput.length >= 10 ? mobilePhoneInput : undefined,
        externalReference: tenantId,
        notificationDisabled: false
      })
    });
    asaasCustomerId = text(createdCustomer?.id, 80);
    if (!asaasCustomerId) throw fail("internal", "Não foi possível criar o cliente no Asaas.", 502);
  }

  // 2. Reuse existing pending payment if same plan subscription already exists
  let asaasSubscriptionId = text(tenant.asaasSubscriptionId, 80);
  let pendingPayment = null;

  if (asaasSubscriptionId && text(tenant.asaasPlanId, 40) === plan.id) {
    try {
      const paymentsResp = await asaasRequest(
        env,
        `/subscriptions/${encodeURIComponent(asaasSubscriptionId)}/payments?limit=5`,
        { method: "GET" }
      );
      const list = Array.isArray(paymentsResp?.data) ? paymentsResp.data : [];
      pendingPayment = list.find((p) => p && (p.status === "PENDING" || p.status === "OVERDUE")) || null;
    } catch {
      // Subscription may have been deleted/cancelled in Asaas; create fresh below
      asaasSubscriptionId = "";
    }
  } else if (asaasSubscriptionId && text(tenant.asaasPlanId, 40) !== plan.id) {
    // Switching plans (e.g., Solo -> Studio): cancel previous Asaas subscription best-effort
    await asaasRequest(env, `/subscriptions/${encodeURIComponent(asaasSubscriptionId)}`, {
      method: "DELETE"
    }).catch(() => {});
    asaasSubscriptionId = "";
  }

  // 3. Create recurring monthly Pix subscription if needed
  if (!asaasSubscriptionId || !pendingPayment) {
    if (!asaasSubscriptionId) {
      const createdSub = await asaasRequest(env, "/subscriptions", {
        method: "POST",
        body: JSON.stringify({
          customer: asaasCustomerId,
          billingType: "PIX",
          cycle: "MONTHLY",
          value: Number((plan.priceMinor / 100).toFixed(2)),
          nextDueDate: todaySaoPauloIso(),
          description: `Bookei — ${plan.name} (${text(tenant.name, 60) || tenant.slug || tenantId})`,
          externalReference
        })
      });
      asaasSubscriptionId = text(createdSub?.id, 80);
      if (!asaasSubscriptionId) throw fail("internal", "Não foi possível criar a assinatura Pix no Asaas.", 502);
    }

    const paymentsResp = await asaasRequest(
      env,
      `/subscriptions/${encodeURIComponent(asaasSubscriptionId)}/payments?limit=5`,
      { method: "GET" }
    );
    const list = Array.isArray(paymentsResp?.data) ? paymentsResp.data : [];
    pendingPayment = list.find((p) => p && (p.status === "PENDING" || p.status === "OVERDUE")) || list[0] || null;
  }

  if (!pendingPayment?.id) {
    throw fail("internal", "A assinatura foi criada no Asaas, mas a cobrança Pix ainda está sendo gerada. Tente novamente em instantes.", 502);
  }

  // 4. Fetch dynamic Pix QR Code & Copy-and-Paste payload
  const pixQr = await asaasRequest(
    env,
    `/payments/${encodeURIComponent(pendingPayment.id)}/pixQrCode`,
    { method: "GET" }
  );

  const pixPayload = String(pixQr?.payload || "").trim();
  const encodedImage = String(pixQr?.encodedImage || "").trim();
  const expirationDate = text(pixQr?.expirationDate, 64);
  const invoiceUrl = text(pendingPayment.invoiceUrl || pendingPayment.bankSlipUrl, 400);
  const dueDate = text(pendingPayment.dueDate, 32);

  // 5. Save subscription & payment metadata on tenant in Firestore
  const writeTx = await rest.begin();
  try {
    writeTx.transform(
      `tenants/${tenantId}`,
      {
        asaasCustomerId,
        asaasSubscriptionId,
        asaasPlanId: plan.id,
        asaasCpfCnpj: cpfCnpj,
        asaasLastPaymentId: text(pendingPayment.id, 80),
        asaasLastInvoiceUrl: invoiceUrl,
        asaasLastDueDate: dueDate,
        asaasPixPayload: pixPayload,
        asaasPixExpirationDate: expirationDate,
        asaasExpectedMinor: plan.priceMinor,
        paymentMethod: "asaas_pix",
        paymentPayerName: customerName
      },
      ["updatedAt"],
      { merge: true }
    );
    writeTx.transform(
      `tenants/${tenantId}/auditLog/${crypto.randomUUID().replace(/-/g, "")}`,
      {
        tenantId,
        actorUid: claims.sub,
        action: "billing.asaas_subscription_created",
        resourceType: "tenant",
        resourceId: tenantId,
        planId: plan.id,
        amountMinor: plan.priceMinor,
        asaasSubscriptionId,
        asaasPaymentId: text(pendingPayment.id, 80)
      },
      ["createdAt"]
    );
    await writeTx.commit();
  } catch (e) {
    await writeTx.rollback().catch(() => {});
    throw e;
  }

  return {
    ok: true,
    environment: getAsaasEnvironment(env),
    subscriptionId: asaasSubscriptionId,
    paymentId: text(pendingPayment.id, 80),
    planId: plan.id,
    planName: plan.name,
    amountMinor: plan.priceMinor,
    amountFormatted: formatBrlMinor(plan.priceMinor),
    dueDate,
    invoiceUrl,
    pixPayload,
    encodedImage,
    expirationDate
  };
}

export async function handleAsaasWebhook(request, env, ctx) {
  const expectedToken = text(env?.ASAAS_WEBHOOK_TOKEN, 256);
  const receivedToken = text(request.headers.get("asaas-access-token"), 256);
  if (!expectedToken || !timingSafeEqualStr(receivedToken, expectedToken)) {
    throw fail("unauthenticated", "Token de webhook Asaas inválido.", 401);
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    throw fail("invalid-argument", "Payload de webhook inválido.", 400);
  }

  const event = text(body.event, 64);
  const payment = body.payment && typeof body.payment === "object" ? body.payment : null;
  if (!event || !payment?.id) {
    return { ok: true, ignored: true, reason: "no-payment" };
  }

  const handledConfirmEvents = new Set(["PAYMENT_RECEIVED", "PAYMENT_CONFIRMED"]);
  const handledRefundEvents = new Set(["PAYMENT_REFUNDED", "PAYMENT_CHARGEBACK_REQUESTED"]);
  const handledOverdueEvents = new Set(["PAYMENT_OVERDUE"]);

  if (!handledConfirmEvents.has(event) && !handledRefundEvents.has(event) && !handledOverdueEvents.has(event)) {
    return { ok: true, ignored: true, event };
  }

  // Resolve tenantId & planId from externalReference or tenant lookup
  let parsed = parseExternalReference(payment.externalReference);
  if (!parsed && payment.subscription && isAsaasConfigured(env)) {
    try {
      const subDoc = await asaasRequest(env, `/subscriptions/${encodeURIComponent(payment.subscription)}`, { method: "GET" });
      parsed = parseExternalReference(subDoc?.externalReference);
    } catch {}
  }

  let tenantId = parsed?.tenantId || "";
  let planId = parsed?.planId || "";

  if (!tenantId) {
    const all = await listAllTenants(env);
    const found = all.find(({ fields }) =>
      (payment.subscription && fields.asaasSubscriptionId === payment.subscription) ||
      (payment.customer && fields.asaasCustomerId === payment.customer) ||
      (fields.asaasLastPaymentId === payment.id)
    );
    if (found) {
      tenantId = found.id;
      planId = planId || text(found.fields?.asaasPlanId, 40) || FOUNDER_PLAN_ID;
    }
  }

  if (!tenantId) {
    return { ok: true, ignored: true, reason: "tenant-not-found", paymentId: payment.id };
  }

  const rest = createFirestoreRest({ getAccessToken: env.getGoogleAccessToken });
  const tx = await rest.begin();
  try {
    const tSnap = await tx.get(`tenants/${tenantId}`);
    if (!tSnap.exists) {
      await tx.rollback();
      return { ok: true, ignored: true, reason: "tenant-missing", tenantId };
    }
    const tenant = tSnap.fields || {};
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const resolvedPlanId = planId || text(tenant.asaasPlanId, 40) || FOUNDER_PLAN_ID;

    if (handledConfirmEvents.has(event)) {
      if (text(tenant.asaasLastConfirmedPaymentId, 80) === text(payment.id, 80)) {
        await tx.rollback();
        return { ok: true, duplicate: true, tenantId, paymentId: payment.id };
      }

      const rawBillingDay = Number(tenant.billingDayOfMonth);
      const monthlyBillingDay =
        Number.isInteger(rawBillingDay) && rawBillingDay >= 1 && rawBillingDay <= 28
          ? rawBillingDay
          : tenantId === "espaco-angelica"
            ? 10
            : (tenantId === "salao-michelly" || tenantId === "jessica-franco")
              ? 28
              : 0;
      let nextEndIso;
      let cyclePatch = {};
      if (monthlyBillingDay > 0) {
        const dayStr = String(monthlyBillingDay).padStart(2, "0");
        const rawDue = typeof payment.dueDate === "string" ? payment.dueDate.trim() : "";
        const refCycle = parsed?.cycleMonth && /^\d{4}-\d{2}$/.test(parsed.cycleMonth) ? parsed.cycleMonth : "";
        const lastTrackedCycle =
          text(tenant.asaasLastPaymentId, 80) === text(payment.id, 80) && /^\d{4}-\d{2}$/.test(text(tenant.asaasCurrentCycle, 7))
            ? text(tenant.asaasCurrentCycle, 7)
            : "";
        const paidCycle = refCycle || lastTrackedCycle || (/^\d{4}-\d{2}/.test(rawDue) ? rawDue.slice(0, 7) : todaySaoPauloIso().slice(0, 7));
        const [py, pm] = paidCycle.split("-").map(Number);
        const nextY = pm === 12 ? py + 1 : py;
        const nextM = pm === 12 ? 1 : pm + 1;
        const nextMonthStr = `${String(nextY).padStart(4, "0")}-${String(nextM).padStart(2, "0")}`;
        nextEndIso = new Date(`${nextMonthStr}-${dayStr}T23:59:59.999-03:00`).toISOString();
        const prevCycles = Array.isArray(tenant.asaasPaidCycles) ? tenant.asaasPaidCycles.filter((c) => typeof c === "string" && /^\d{4}-\d{2}$/.test(c)) : [];
        const updatedCycles = Array.from(new Set([...prevCycles, paidCycle])).sort().slice(-24);
        cyclePatch = {
          asaasLastPaidCycle: paidCycle,
          asaasPaidCycles: updatedCycles
        };
      } else {
        const existingEndMs = typeof tenant.subscriptionEndsAt === "string" ? Date.parse(tenant.subscriptionEndsAt) : NaN;
        const baseMs = Number.isFinite(existingEndMs) && existingEndMs > nowMs ? existingEndMs : nowMs;
        nextEndIso = new Date(baseMs + DEFAULT_BILLING_DAYS * 86400000).toISOString();
      }
      const paidMinor = Number.isFinite(Number(payment.value)) ? Math.round(Number(payment.value) * 100) : (tenant.asaasExpectedMinor || FOUNDER_PRICE_MINOR);

      tx.transform(
        `tenants/${tenantId}`,
        {
          planId: resolvedPlanId,
          subscriptionStatus: "active",
          subscriptionEndsAt: nextEndIso,
          paymentStatus: "approved",
          paymentMethod: "asaas_pix",
          asaasSubscriptionId: text(payment.subscription, 80) || text(tenant.asaasSubscriptionId, 80),
          asaasCustomerId: text(payment.customer, 80) || text(tenant.asaasCustomerId, 80),
          asaasLastConfirmedPaymentId: text(payment.id, 80),
          asaasPixPayload: "",
          asaasPixExpirationDate: "",
          lastPaymentApprovedAt: nowIso,
          lastPaymentApprovedBy: "asaas-webhook",
          lastPaymentAdminNote: `Pix automático Asaas (${text(payment.id, 40)}) · ${formatBrlMinor(paidMinor)}`,
          ...cyclePatch
        },
        ["updatedAt"],
        { merge: true }
      );
      tx.transform(
        `tenants/${tenantId}/auditLog/${crypto.randomUUID().replace(/-/g, "")}`,
        {
          tenantId,
          actorUid: "asaas-webhook",
          action: "billing.asaas_pix_confirmed",
          resourceType: "tenant",
          resourceId: tenantId,
          planId: resolvedPlanId,
          amountMinor: paidMinor,
          asaasPaymentId: text(payment.id, 80),
          asaasEvent: event
        },
        ["createdAt"]
      );
      await tx.commit();

      dispatchAdminAlert(env, ctx, {
        kind: "asaas_pix_confirmed",
        market: "br",
        paymentMethod: "asaas_pix",
        userName: text(tenant.paymentPayerName, 100) || text(tenant.name, 80),
        userEmail: text(tenant.ownerEmail || tenant.paymentReportedByEmail, 254),
        businessName: text(tenant.name, 80),
        slug: text(tenant.slug, 40),
        txid: text(payment.id, 40),
        amountFormatted: formatBrlMinor(paidMinor),
        planId: resolvedPlanId,
        subscriptionEndsAt: nextEndIso
      });

      return {
        ok: true,
        event,
        tenantId,
        planId: resolvedPlanId,
        subscriptionStatus: "active",
        subscriptionEndsAt: nextEndIso,
        paymentId: text(payment.id, 80)
      };
    }

    if (handledOverdueEvents.has(event)) {
      tx.transform(
        `tenants/${tenantId}`,
        {
          asaasLastOverduePaymentId: text(payment.id, 80),
          asaasLastInvoiceUrl: text(payment.invoiceUrl, 400) || text(tenant.asaasLastInvoiceUrl, 400)
        },
        ["updatedAt"],
        { merge: true }
      );
      await tx.commit();
      return { ok: true, event, tenantId, noted: "overdue" };
    }

    if (handledRefundEvents.has(event)) {
      if (text(tenant.asaasLastConfirmedPaymentId, 80) === text(payment.id, 80)) {
        const rawBillingDay = Number(tenant.billingDayOfMonth);
        const monthlyBillingDay =
          Number.isInteger(rawBillingDay) && rawBillingDay >= 1 && rawBillingDay <= 28
            ? rawBillingDay
            : tenantId === "espaco-angelica"
              ? 10
              : (tenantId === "salao-michelly" || tenantId === "jessica-franco")
                ? 28
                : 0;
        const refundCyclePatch = {};
        if (monthlyBillingDay > 0) {
          const rawDue = typeof payment.dueDate === "string" ? payment.dueDate.trim() : "";
          const refCycle = parsed?.cycleMonth && /^\d{4}-\d{2}$/.test(parsed.cycleMonth) ? parsed.cycleMonth : "";
          const refundedCycle = refCycle || text(tenant.asaasLastPaidCycle, 7) || (/^\d{4}-\d{2}/.test(rawDue) ? rawDue.slice(0, 7) : "");
          const prevCycles = Array.isArray(tenant.asaasPaidCycles) ? tenant.asaasPaidCycles : [];
          const remaining = prevCycles.filter((c) => c !== refundedCycle);
          refundCyclePatch.asaasPaidCycles = remaining;
          refundCyclePatch.asaasLastPaidCycle = remaining.length ? remaining[remaining.length - 1] : "";
        }
        tx.transform(
          `tenants/${tenantId}`,
          {
            subscriptionStatus: "expired",
            paymentStatus: "refunded",
            lastPaymentAdminNote: `Estorno/chargeback Asaas (${text(payment.id, 40)})`,
            ...refundCyclePatch
          },
          ["updatedAt"],
          { merge: true }
        );
        tx.transform(
          `tenants/${tenantId}/auditLog/${crypto.randomUUID().replace(/-/g, "")}`,
          {
            tenantId,
            actorUid: "asaas-webhook",
            action: "billing.asaas_payment_refunded",
            resourceType: "tenant",
            resourceId: tenantId,
            asaasPaymentId: text(payment.id, 80),
            asaasEvent: event
          },
          ["createdAt"]
        );
        await tx.commit();
        return { ok: true, event, tenantId, subscriptionStatus: "expired" };
      }
      await tx.rollback();
      return { ok: true, event, tenantId, ignored: true };
    }

    await tx.rollback();
    return { ok: true, ignored: true };
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  }
}
