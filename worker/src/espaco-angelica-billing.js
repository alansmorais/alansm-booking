import { createFirestoreRest } from "./firestore-rest.js";
import {
  STUDIO_BR_PLAN_ID,
  STUDIO_BR_PRICE_MINOR,
  asaasRequest,
  formatBrlMinor,
  getAsaasEnvironment,
  isAsaasConfigured,
  isValidCpfCnpj,
  maskCpfCnpj
} from "./asaas.js";

export const ESPACO_ANGELICA_TENANT_ID = "espaco-angelica";
export const ESPACO_ANGELICA_SLUG = "espaco-angelica";
export const ESPACO_ANGELICA_NAME = "Espaço Angélica do Carmo";
export const ESPACO_ANGELICA_EMAIL = "angelikm19@gmail.com";
export const ESPACO_ANGELICA_PLAN_ID = STUDIO_BR_PLAN_ID;
export const ESPACO_ANGELICA_PLAN_NAME = "Booking System + Landing Page";
export const ESPACO_ANGELICA_PRICE_MINOR = STUDIO_BR_PRICE_MINOR;
export const ESPACO_ANGELICA_BILLING_DAY = 10;
export const ESPACO_ANGELICA_NOTICE_START_DAY = 7;
export const ESPACO_ANGELICA_GRACE_DAYS = 2;
export const ESPACO_ANGELICA_BILLING_START_CYCLE = "2027-01";
export const DEFAULT_ESPACO_ANGELICA_APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbysNBMLthA_GvAZJR1irBGcS-3Lspbfz0NIsvz0P2ax6jzE4M01RwVJ0za6zFsq8bGojw/exec";

const PAID_ASAAS_STATUSES = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);
const OPEN_ASAAS_STATUSES = new Set(["PENDING", "OVERDUE"]);
const OWNER_TOKEN_CACHE_TTL_MS = 2 * 60 * 1000;
const verifiedOwnerTokenCache = new Map();

const text = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const digitsOnly = (v, max = 20) => String(v || "").replace(/\D+/g, "").slice(0, max);
const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });

export function resetOwnerTokenVerificationCache() {
  verifiedOwnerTokenCache.clear();
}

export function getSaoPauloDateParts(nowMs = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(nowMs));
  const yearStr = parts.find((p) => p.type === "year")?.value || "2026";
  const monthStr = parts.find((p) => p.type === "month")?.value || "01";
  const dayStr = parts.find((p) => p.type === "day")?.value || "01";
  return {
    year: Number(yearStr),
    month: Number(monthStr),
    day: Number(dayStr),
    isoDate: `${yearStr}-${monthStr}-${dayStr}`,
    cycleMonth: `${yearStr}-${monthStr}`
  };
}

export function prevCycleMonth(cycleMonth) {
  const [y, m] = String(cycleMonth || "2026-01").split("-").map(Number);
  if (m <= 1) return `${String(y - 1).padStart(4, "0")}-12`;
  return `${String(y).padStart(4, "0")}-${String(m - 1).padStart(2, "0")}`;
}

export function nextCycleMonth(cycleMonth) {
  const [y, m] = String(cycleMonth || "2026-01").split("-").map(Number);
  if (m >= 12) return `${String(y + 1).padStart(4, "0")}-01`;
  return `${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}`;
}

export function formatIsoDateBr(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || "").trim());
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(isoDate || "");
}

function formatCycleLabel(cycleMonth) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(cycleMonth || "").trim());
  return match ? `${match[2]}/${match[1]}` : String(cycleMonth || "");
}

export function endOfDaySaoPauloMs(isoDate) {
  return Date.parse(`${isoDate}T23:59:59.999-03:00`);
}

export function isCyclePaidInTenant(tenant = {}, cycleMonth = "") {
  if (!/^\d{4}-\d{2}$/.test(cycleMonth)) return false;
  const paidCycles = Array.isArray(tenant.asaasPaidCycles) ? tenant.asaasPaidCycles : [];
  if (paidCycles.includes(cycleMonth)) return true;
  if (text(tenant.asaasLastPaidCycle, 7) === cycleMonth) return true;
  if (text(tenant.subscriptionStatus, 40) === "active" && typeof tenant.subscriptionEndsAt === "string") {
    const endsMs = Date.parse(tenant.subscriptionEndsAt);
    const graceEndDay = String(ESPACO_ANGELICA_BILLING_DAY + ESPACO_ANGELICA_GRACE_DAYS).padStart(2, "0");
    const graceEndMs = endOfDaySaoPauloMs(`${cycleMonth}-${graceEndDay}`);
    if (Number.isFinite(endsMs) && Number.isFinite(graceEndMs) && endsMs > graceEndMs) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluates the monthly day-10 billing cycle for Espaço Angélica:
 * - Days 1..6: hidden ("upcoming"), unless previous cycle (>= billingStartCycle) is unpaid ("locked").
 * - Days 7..9: visible notice ("due_soon") informing month closing is approaching (due day 10).
 * - Day 10: visible notice ("due_today") informing due today.
 * - Days 11..12: visible warning ("grace_period") — 2 extra days with lock notice before blocking.
 * - Day 13+: locked ("locked") until Pix payment is confirmed.
 * - Paid at any moment: immediately hidden ("paid", showNotice: false, locked: false).
 */
export function evaluateEspacoAngelicaCycle(tenant = {}, nowMs = Date.now()) {
  const parts = getSaoPauloDateParts(nowMs);
  const rawStart = text(tenant.billingStartCycle, 7);
  const billingStartCycle =
    /^\d{4}-\d{2}$/.test(rawStart) && rawStart > ESPACO_ANGELICA_BILLING_START_CYCLE
      ? rawStart
      : ESPACO_ANGELICA_BILLING_START_CYCLE;
  const dueDayStr = String(ESPACO_ANGELICA_BILLING_DAY).padStart(2, "0");
  const graceEndDay = ESPACO_ANGELICA_BILLING_DAY + ESPACO_ANGELICA_GRACE_DAYS;
  const graceEndDayStr = String(graceEndDay).padStart(2, "0");
  const lockDay = graceEndDay + 1;
  const lockDayStr = String(lockDay).padStart(2, "0");

  // If the previous month is within billing scope and was never paid, its grace window already ended.
  const previous = prevCycleMonth(parts.cycleMonth);
  if (previous >= billingStartCycle && !isCyclePaidInTenant(tenant, previous)) {
    const prevDue = `${previous}-${dueDayStr}`;
    const prevGraceEnds = `${previous}-${graceEndDayStr}`;
    const prevLockDate = `${previous}-${lockDayStr}`;
    return {
      cycleMonth: previous,
      cycleLabel: formatCycleLabel(previous),
      todayIso: parts.isoDate,
      dueDate: prevDue,
      dueDateBr: formatIsoDateBr(prevDue),
      graceEndsDate: prevGraceEnds,
      graceEndsDateBr: formatIsoDateBr(prevGraceEnds),
      lockDate: prevLockDate,
      lockDateBr: formatIsoDateBr(prevLockDate),
      phase: "locked",
      showNotice: true,
      locked: true,
      paid: false,
      daysUntilDue: 0,
      graceDaysRemaining: 0,
      headline: `Painel bloqueado · Mensalidade de ${formatIsoDateBr(prevDue)} em aberto`,
      message: `O prazo extra de ${ESPACO_ANGELICA_GRACE_DAYS} dias após o vencimento (${formatIsoDateBr(prevDue)}) encerrou. Efetue o pagamento via Pix automático (Asaas) abaixo para desbloquear o painel imediatamente em segundos. Nenhum dado da agenda foi perdido.`
    };
  }

  const current = parts.cycleMonth;
  const dueDate = `${current}-${dueDayStr}`;
  const graceEndsDate = `${current}-${graceEndDayStr}`;
  const lockDate = `${current}-${lockDayStr}`;

  if (current < billingStartCycle) {
    return {
      cycleMonth: current,
      cycleLabel: formatCycleLabel(current),
      todayIso: parts.isoDate,
      dueDate,
      dueDateBr: formatIsoDateBr(dueDate),
      graceEndsDate,
      graceEndsDateBr: formatIsoDateBr(graceEndsDate),
      lockDate,
      lockDateBr: formatIsoDateBr(lockDate),
      phase: "upcoming",
      showNotice: false,
      locked: false,
      paid: false,
      daysUntilDue: Math.max(0, ESPACO_ANGELICA_BILLING_DAY - parts.day),
      graceDaysRemaining: ESPACO_ANGELICA_GRACE_DAYS,
      headline: "",
      message: ""
    };
  }

  if (isCyclePaidInTenant(tenant, current)) {
    return {
      cycleMonth: current,
      cycleLabel: formatCycleLabel(current),
      todayIso: parts.isoDate,
      dueDate,
      dueDateBr: formatIsoDateBr(dueDate),
      graceEndsDate,
      graceEndsDateBr: formatIsoDateBr(graceEndsDate),
      lockDate,
      lockDateBr: formatIsoDateBr(lockDate),
      phase: "paid",
      showNotice: false,
      locked: false,
      paid: true,
      daysUntilDue: 0,
      graceDaysRemaining: 0,
      headline: "",
      message: ""
    };
  }

  if (parts.day < ESPACO_ANGELICA_NOTICE_START_DAY) {
    return {
      cycleMonth: current,
      cycleLabel: formatCycleLabel(current),
      todayIso: parts.isoDate,
      dueDate,
      dueDateBr: formatIsoDateBr(dueDate),
      graceEndsDate,
      graceEndsDateBr: formatIsoDateBr(graceEndsDate),
      lockDate,
      lockDateBr: formatIsoDateBr(lockDate),
      phase: "upcoming",
      showNotice: false,
      locked: false,
      paid: false,
      daysUntilDue: ESPACO_ANGELICA_BILLING_DAY - parts.day,
      graceDaysRemaining: ESPACO_ANGELICA_GRACE_DAYS,
      headline: "",
      message: ""
    };
  }

  if (parts.day >= ESPACO_ANGELICA_NOTICE_START_DAY && parts.day < ESPACO_ANGELICA_BILLING_DAY) {
    const daysUntilDue = ESPACO_ANGELICA_BILLING_DAY - parts.day;
    return {
      cycleMonth: current,
      cycleLabel: formatCycleLabel(current),
      todayIso: parts.isoDate,
      dueDate,
      dueDateBr: formatIsoDateBr(dueDate),
      graceEndsDate,
      graceEndsDateBr: formatIsoDateBr(graceEndsDate),
      lockDate,
      lockDateBr: formatIsoDateBr(lockDate),
      phase: "due_soon",
      showNotice: true,
      locked: false,
      paid: false,
      daysUntilDue,
      graceDaysRemaining: ESPACO_ANGELICA_GRACE_DAYS,
      headline: `Fechamento do mês chegando · Mensalidade vence em ${formatIsoDateBr(dueDate)}`,
      message: `Falta${daysUntilDue === 1 ? "" : "m"} ${daysUntilDue} dia${daysUntilDue === 1 ? "" : "s"} para o fechamento do mês (dia 10). Efetue o pagamento via Pix automático (Asaas) e este aviso some automaticamente assim que o banco confirmar.`
    };
  }

  if (parts.day === ESPACO_ANGELICA_BILLING_DAY) {
    return {
      cycleMonth: current,
      cycleLabel: formatCycleLabel(current),
      todayIso: parts.isoDate,
      dueDate,
      dueDateBr: formatIsoDateBr(dueDate),
      graceEndsDate,
      graceEndsDateBr: formatIsoDateBr(graceEndsDate),
      lockDate,
      lockDateBr: formatIsoDateBr(lockDate),
      phase: "due_today",
      showNotice: true,
      locked: false,
      paid: false,
      daysUntilDue: 0,
      graceDaysRemaining: ESPACO_ANGELICA_GRACE_DAYS,
      headline: `Fechamento do mês · Mensalidade vence hoje (${formatIsoDateBr(dueDate)})`,
      message: "O pagamento mensal vence hoje (dia 10). Conclua via Pix automático (Asaas) abaixo — a confirmação é instantânea e o aviso some automaticamente."
    };
  }

  if (parts.day <= graceEndDay) {
    const graceDaysRemaining = lockDay - parts.day;
    const isLastDay = graceDaysRemaining === 1;
    return {
      cycleMonth: current,
      cycleLabel: formatCycleLabel(current),
      todayIso: parts.isoDate,
      dueDate,
      dueDateBr: formatIsoDateBr(dueDate),
      graceEndsDate,
      graceEndsDateBr: formatIsoDateBr(graceEndsDate),
      lockDate,
      lockDateBr: formatIsoDateBr(lockDate),
      phase: "grace_period",
      showNotice: true,
      locked: false,
      paid: false,
      daysUntilDue: 0,
      graceDaysRemaining,
      headline: isLastDay
        ? `Último dia antes do bloqueio · Mensalidade vencida em ${formatIsoDateBr(dueDate)}`
        : `Mensalidade vencida (${formatIsoDateBr(dueDate)}) · Prazo extra de ${ESPACO_ANGELICA_GRACE_DAYS} dias antes do bloqueio`,
      message: `O vencimento do dia ${formatIsoDateBr(dueDate)} passou. Você tem prazo extra até ${formatIsoDateBr(graceEndsDate)} (restam ${graceDaysRemaining} dia${graceDaysRemaining === 1 ? "" : "s"}) antes do bloqueio automático do painel em ${formatIsoDateBr(lockDate)}. Nenhum dado da agenda é perdido.`
    };
  }

  return {
    cycleMonth: current,
    cycleLabel: formatCycleLabel(current),
    todayIso: parts.isoDate,
    dueDate,
    dueDateBr: formatIsoDateBr(dueDate),
    graceEndsDate,
    graceEndsDateBr: formatIsoDateBr(graceEndsDate),
    lockDate,
    lockDateBr: formatIsoDateBr(lockDate),
    phase: "locked",
    showNotice: true,
    locked: true,
    paid: false,
    daysUntilDue: 0,
    graceDaysRemaining: 0,
    headline: `Painel bloqueado · Mensalidade de ${formatIsoDateBr(dueDate)} em aberto`,
    message: `O prazo extra de ${ESPACO_ANGELICA_GRACE_DAYS} dias após o vencimento (${formatIsoDateBr(dueDate)}) encerrou. Efetue o pagamento via Pix automático (Asaas) abaixo para desbloquear o painel imediatamente em segundos. Nenhum dado da agenda foi perdido.`
  };
}

async function sha256Hex(value) {
  const data = new TextEncoder().encode(String(value || ""));
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Verifies the owner session token issued by Espaço Angélica's Apps Script (@57)
 * using the read-only owner-only `getEmailStatus` action.
 * Rejects unauthenticated tokens with 401 and professional tokens (e.g. Angelina) with 403.
 */
export async function verifyEspacoAngelicaOwnerToken(token, env) {
  const cleanToken = String(token || "").trim();
  if (!cleanToken || cleanToken.length < 8 || cleanToken.length > 512) {
    throw fail("unauthenticated", "Sessão administrativa inválida ou ausente.", 401);
  }

  const cacheKey = await sha256Hex(cleanToken);
  const cachedUntil = verifiedOwnerTokenCache.get(cacheKey);
  if (cachedUntil && Date.now() < cachedUntil) {
    return { ok: true, role: "owner" };
  }

  const appsScriptUrl = text(env?.ESPACO_ANGELICA_APPS_SCRIPT_URL, 500) || DEFAULT_ESPACO_ANGELICA_APPS_SCRIPT_URL;
  const fetchFn = typeof env?.fetchFn === "function" ? env.fetchFn : fetch;

  let res;
  try {
    res = await fetchFn(appsScriptUrl, {
      method: "POST",
      headers: { "content-type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "getEmailStatus", token: cleanToken }),
      redirect: "follow"
    });
  } catch {
    throw fail("unavailable", "Não foi possível validar a sessão administrativa no momento.", 503);
  }

  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload || typeof payload !== "object") {
    throw fail("unauthenticated", "Não foi possível validar a sessão administrativa.", 401);
  }
  if (payload.code === "FORBIDDEN_FOR_PROFESSIONAL") {
    throw fail("permission-denied", "Acesso restrito à administradora titular.", 403);
  }
  if (payload.status !== "success" || payload.success !== true) {
    throw fail("unauthenticated", payload.message || "Sessão administrativa inválida ou expirada.", 401);
  }

  if (verifiedOwnerTokenCache.size >= 50) {
    verifiedOwnerTokenCache.clear();
  }
  verifiedOwnerTokenCache.set(cacheKey, Date.now() + OWNER_TOKEN_CACHE_TTL_MS);
  return { ok: true, role: "owner" };
}

async function loadOrSeedEspacoAngelicaTenant(env) {
  const rest = createFirestoreRest({
    getAccessToken: env.getGoogleAccessToken,
    fetchImpl: typeof env?.fetchFn === "function" ? env.fetchFn : fetch
  });

  const readTx = await rest.begin({ readOnly: true });
  try {
    const snap = await readTx.get(`tenants/${ESPACO_ANGELICA_TENANT_ID}`);
    await readTx.rollback();
    if (snap.exists) {
      return snap.fields || {};
    }
  } catch (e) {
    await readTx.rollback().catch(() => {});
    throw e;
  }

  const seed = {
    name: ESPACO_ANGELICA_NAME,
    slug: ESPACO_ANGELICA_SLUG,
    ownerEmail: ESPACO_ANGELICA_EMAIL,
    status: "active",
    market: "br",
    currency: "BRL",
    timezone: "America/Sao_Paulo",
    planId: ESPACO_ANGELICA_PLAN_ID,
    subscriptionStatus: "active",
    paymentStatus: "none",
    paymentMethod: "asaas_pix",
    billingDayOfMonth: ESPACO_ANGELICA_BILLING_DAY,
    billingStartCycle: ESPACO_ANGELICA_BILLING_START_CYCLE,
    asaasPlanId: ESPACO_ANGELICA_PLAN_ID,
    asaasExpectedMinor: ESPACO_ANGELICA_PRICE_MINOR,
    asaasLastPaidCycle: "2026-12",
    asaasPaidCycles: ["2026-12"],
    externalStandalone: true
  };

  const writeTx = await rest.begin();
  try {
    const snap = await writeTx.get(`tenants/${ESPACO_ANGELICA_TENANT_ID}`);
    if (snap.exists) {
      await writeTx.rollback();
      return snap.fields || {};
    }
    writeTx.transform(
      `tenants/${ESPACO_ANGELICA_TENANT_ID}`,
      seed,
      ["createdAt", "updatedAt"],
      { merge: true }
    );
    await writeTx.commit();
    return seed;
  } catch (e) {
    await writeTx.rollback().catch(() => {});
    throw e;
  }
}

async function persistCyclePaid(tenant, cycleMonth, payment, env) {
  const rest = createFirestoreRest({
    getAccessToken: env.getGoogleAccessToken,
    fetchImpl: typeof env?.fetchFn === "function" ? env.fetchFn : fetch
  });
  const nextMonth = nextCycleMonth(cycleMonth);
  const nextEndIso = new Date(`${nextMonth}-${String(ESPACO_ANGELICA_BILLING_DAY).padStart(2, "0")}T23:59:59.999-03:00`).toISOString();
  const prevCycles = Array.isArray(tenant.asaasPaidCycles)
    ? tenant.asaasPaidCycles.filter((c) => typeof c === "string" && /^\d{4}-\d{2}$/.test(c))
    : [];
  const updatedCycles = Array.from(new Set([...prevCycles, cycleMonth])).sort().slice(-24);
  const paidMinor = Number.isFinite(Number(payment?.value))
    ? Math.round(Number(payment.value) * 100)
    : ESPACO_ANGELICA_PRICE_MINOR;
  const nowIso = new Date().toISOString();

  const patch = {
    planId: ESPACO_ANGELICA_PLAN_ID,
    subscriptionStatus: "active",
    subscriptionEndsAt: nextEndIso,
    paymentStatus: "approved",
    paymentMethod: "asaas_pix",
    asaasLastConfirmedPaymentId: text(payment?.id, 80) || text(tenant.asaasLastConfirmedPaymentId, 80),
    asaasLastPaidCycle: cycleMonth,
    asaasPaidCycles: updatedCycles,
    asaasPixPayload: "",
    asaasPixExpirationDate: "",
    lastPaymentApprovedAt: nowIso,
    lastPaymentApprovedBy: "asaas-sync",
    lastPaymentAdminNote: `Pix automático Asaas (${text(payment?.id, 40)}) · ${formatBrlMinor(paidMinor)} · Ref ${cycleMonth}`
  };

  const tx = await rest.begin();
  try {
    tx.transform(`tenants/${ESPACO_ANGELICA_TENANT_ID}`, patch, ["updatedAt"], { merge: true });
    await tx.commit();
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  }
  return { ...tenant, ...patch };
}

function paymentMatchesCycle(payment, cycleMonth, tenant) {
  if (!payment || !payment.id) return false;
  const due = String(payment.dueDate || "").trim();
  if (due.startsWith(cycleMonth)) return true;
  if (text(tenant.asaasCurrentCycle, 7) === cycleMonth && text(tenant.asaasLastPaymentId, 80) === text(payment.id, 80)) {
    return true;
  }
  return false;
}

async function fetchAsaasPaymentsForTenant(tenant, env) {
  const payments = [];
  const seen = new Set();
  const subId = text(tenant.asaasSubscriptionId, 80);
  if (subId) {
    try {
      const resp = await asaasRequest(env, `/subscriptions/${encodeURIComponent(subId)}/payments?limit=12`, { method: "GET" });
      for (const p of Array.isArray(resp?.data) ? resp.data : []) {
        if (p?.id && !seen.has(p.id)) {
          seen.add(p.id);
          payments.push(p);
        }
      }
    } catch {
      // Fall through to individual payment check if subscription lookup fails
    }
  }
  const lastPayId = text(tenant.asaasLastPaymentId, 80);
  if (lastPayId && !seen.has(lastPayId)) {
    try {
      const single = await asaasRequest(env, `/payments/${encodeURIComponent(lastPayId)}`, { method: "GET" });
      if (single?.id) {
        seen.add(single.id);
        payments.push(single);
      }
    } catch {
      // Ignore deleted/inaccessible legacy payment
    }
  }
  return payments;
}

async function buildLivePendingPayment(payment, env) {
  const pixQr = await asaasRequest(env, `/payments/${encodeURIComponent(payment.id)}/pixQrCode`, { method: "GET" });
  const amountMinor = Number.isFinite(Number(payment.value))
    ? Math.round(Number(payment.value) * 100)
    : ESPACO_ANGELICA_PRICE_MINOR;
  return {
    paymentId: text(payment.id, 80),
    status: text(payment.status, 32) || "PENDING",
    planId: ESPACO_ANGELICA_PLAN_ID,
    amountMinor,
    amountFormatted: formatBrlMinor(amountMinor),
    dueDate: text(payment.dueDate, 32),
    dueDateBr: formatIsoDateBr(text(payment.dueDate, 32)),
    invoiceUrl: text(payment.invoiceUrl || payment.bankSlipUrl, 400),
    pixPayload: String(pixQr?.payload || "").trim(),
    encodedImage: String(pixQr?.encodedImage || "").trim(),
    expirationDate: text(pixQr?.expirationDate, 64)
  };
}

function buildCachedPendingPayment(tenant, cycleMonth) {
  const pixPayload = text(tenant.asaasPixPayload, 600);
  const dueDate = text(tenant.asaasLastDueDate, 32);
  if (!pixPayload) return null;
  if (dueDate && !dueDate.startsWith(cycleMonth) && text(tenant.asaasCurrentCycle, 7) !== cycleMonth) {
    return null;
  }
  const amountMinor = Number.isSafeInteger(tenant.asaasExpectedMinor) ? tenant.asaasExpectedMinor : ESPACO_ANGELICA_PRICE_MINOR;
  return {
    paymentId: text(tenant.asaasLastPaymentId, 80),
    status: "PENDING",
    planId: ESPACO_ANGELICA_PLAN_ID,
    amountMinor,
    amountFormatted: formatBrlMinor(amountMinor),
    dueDate,
    dueDateBr: formatIsoDateBr(dueDate),
    invoiceUrl: text(tenant.asaasLastInvoiceUrl, 400),
    pixPayload,
    encodedImage: "",
    expirationDate: text(tenant.asaasPixExpirationDate, 64)
  };
}

export async function getEspacoAngelicaBillingStatus(token, env, { nowMs = Date.now() } = {}) {
  await verifyEspacoAngelicaOwnerToken(token, env);
  let tenant = await loadOrSeedEspacoAngelicaTenant(env);
  let cycle = evaluateEspacoAngelicaCycle(tenant, nowMs);
  const asaasEnabled = isAsaasConfigured(env);

  let pendingPayment = null;

  if (cycle.showNotice && asaasEnabled && (text(tenant.asaasSubscriptionId, 80) || text(tenant.asaasLastPaymentId, 80))) {
    try {
      const payments = await fetchAsaasPaymentsForTenant(tenant, env);
      const matching = payments.filter((p) => paymentMatchesCycle(p, cycle.cycleMonth, tenant));
      const paidPayment = matching.find((p) => PAID_ASAAS_STATUSES.has(String(p.status || "").toUpperCase()));
      if (paidPayment) {
        tenant = await persistCyclePaid(tenant, cycle.cycleMonth, paidPayment, env);
        cycle = evaluateEspacoAngelicaCycle(tenant, nowMs);
      } else {
        const openPayment = matching.find((p) => OPEN_ASAAS_STATUSES.has(String(p.status || "").toUpperCase()));
        if (openPayment) {
          pendingPayment = await buildLivePendingPayment(openPayment, env);
        }
      }
    } catch {
      pendingPayment = buildCachedPendingPayment(tenant, cycle.cycleMonth);
    }
  } else if (cycle.showNotice) {
    pendingPayment = buildCachedPendingPayment(tenant, cycle.cycleMonth);
  }

  return {
    ok: true,
    tenantId: ESPACO_ANGELICA_TENANT_ID,
    tenantName: text(tenant.name, 80) || ESPACO_ANGELICA_NAME,
    planId: ESPACO_ANGELICA_PLAN_ID,
    planName: ESPACO_ANGELICA_PLAN_NAME,
    amountMinor: ESPACO_ANGELICA_PRICE_MINOR,
    amountFormatted: formatBrlMinor(ESPACO_ANGELICA_PRICE_MINOR),
    billingDay: ESPACO_ANGELICA_BILLING_DAY,
    noticeStartDay: ESPACO_ANGELICA_NOTICE_START_DAY,
    graceDays: ESPACO_ANGELICA_GRACE_DAYS,
    cycle,
    asaas: {
      enabled: asaasEnabled,
      environment: getAsaasEnvironment(env),
      subscriptionId: text(tenant.asaasSubscriptionId, 80),
      hasCpfCnpj: Boolean(text(tenant.asaasCpfCnpj, 20)),
      cpfCnpjMasked: maskCpfCnpj(tenant.asaasCpfCnpj),
      payerName: text(tenant.paymentPayerName, 100) || ESPACO_ANGELICA_NAME,
      pendingPayment
    }
  };
}

export async function createEspacoAngelicaAsaasCharge(token, input, env, { nowMs = Date.now() } = {}) {
  await verifyEspacoAngelicaOwnerToken(token, env);
  if (!isAsaasConfigured(env)) {
    throw fail("failed-precondition", "Pagamento automático via Asaas ainda não foi configurado.", 503);
  }

  let tenant = await loadOrSeedEspacoAngelicaTenant(env);
  let cycle = evaluateEspacoAngelicaCycle(tenant, nowMs);

  // If already paid for the current cycle, do not generate a duplicate charge.
  if (cycle.paid) {
    return {
      ok: true,
      alreadyPaid: true,
      tenantId: ESPACO_ANGELICA_TENANT_ID,
      cycle,
      asaas: {
        enabled: true,
        environment: getAsaasEnvironment(env),
        subscriptionId: text(tenant.asaasSubscriptionId, 80),
        hasCpfCnpj: Boolean(text(tenant.asaasCpfCnpj, 20)),
        cpfCnpjMasked: maskCpfCnpj(tenant.asaasCpfCnpj),
        payerName: text(tenant.paymentPayerName, 100) || ESPACO_ANGELICA_NAME,
        pendingPayment: null
      }
    };
  }

  const payerNameInput = text(input?.payerName, 100);
  const cpfCnpjInput = digitsOnly(input?.cpfCnpj, 14);
  const mobilePhoneInput = digitsOnly(input?.mobilePhone, 15);

  const cpfCnpj = cpfCnpjInput || digitsOnly(tenant.asaasCpfCnpj, 14);
  if (!isValidCpfCnpj(cpfCnpj)) {
    throw fail("invalid-argument", "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido para gerar o Pix.");
  }

  const customerName = payerNameInput || text(tenant.paymentPayerName, 100) || ESPACO_ANGELICA_NAME;
  const externalReference = `bookei:${ESPACO_ANGELICA_TENANT_ID}:${ESPACO_ANGELICA_PLAN_ID}`;
  const valueBrl = Number((ESPACO_ANGELICA_PRICE_MINOR / 100).toFixed(2));
  const parts = getSaoPauloDateParts(nowMs);
  const cycleDueDate = `${cycle.cycleMonth}-${String(ESPACO_ANGELICA_BILLING_DAY).padStart(2, "0")}`;

  // 1. Check live Asaas payments first to avoid duplicates or confirm if just paid
  if (text(tenant.asaasSubscriptionId, 80) || text(tenant.asaasLastPaymentId, 80)) {
    const existingPayments = await fetchAsaasPaymentsForTenant(tenant, env);
    const matching = existingPayments.filter((p) => paymentMatchesCycle(p, cycle.cycleMonth, tenant));
    const paidPayment = matching.find((p) => PAID_ASAAS_STATUSES.has(String(p.status || "").toUpperCase()));
    if (paidPayment) {
      tenant = await persistCyclePaid(tenant, cycle.cycleMonth, paidPayment, env);
      cycle = evaluateEspacoAngelicaCycle(tenant, nowMs);
      return {
        ok: true,
        alreadyPaid: true,
        tenantId: ESPACO_ANGELICA_TENANT_ID,
        cycle,
        asaas: {
          enabled: true,
          environment: getAsaasEnvironment(env),
          subscriptionId: text(tenant.asaasSubscriptionId, 80),
          hasCpfCnpj: true,
          cpfCnpjMasked: maskCpfCnpj(cpfCnpj),
          payerName: customerName,
          pendingPayment: null
        }
      };
    }
    const openPayment = matching.find((p) => OPEN_ASAAS_STATUSES.has(String(p.status || "").toUpperCase()));
    if (openPayment) {
      const pendingPayment = await buildLivePendingPayment(openPayment, env);
      return {
        ok: true,
        alreadyPaid: false,
        tenantId: ESPACO_ANGELICA_TENANT_ID,
        planId: ESPACO_ANGELICA_PLAN_ID,
        planName: ESPACO_ANGELICA_PLAN_NAME,
        amountMinor: ESPACO_ANGELICA_PRICE_MINOR,
        amountFormatted: formatBrlMinor(ESPACO_ANGELICA_PRICE_MINOR),
        cycle,
        asaas: {
          enabled: true,
          environment: getAsaasEnvironment(env),
          subscriptionId: text(tenant.asaasSubscriptionId, 80),
          hasCpfCnpj: true,
          cpfCnpjMasked: maskCpfCnpj(cpfCnpj),
          payerName: customerName,
          pendingPayment
        }
      };
    }
  }

  // 2. Create or reuse Asaas customer
  let asaasCustomerId = text(tenant.asaasCustomerId, 80);
  if (!asaasCustomerId) {
    const createdCustomer = await asaasRequest(env, "/customers", {
      method: "POST",
      body: JSON.stringify({
        name: customerName,
        email: ESPACO_ANGELICA_EMAIL,
        cpfCnpj,
        mobilePhone: mobilePhoneInput.length >= 10 ? mobilePhoneInput : undefined,
        externalReference: ESPACO_ANGELICA_TENANT_ID,
        notificationDisabled: false
      })
    });
    asaasCustomerId = text(createdCustomer?.id, 80);
    if (!asaasCustomerId) throw fail("internal", "Não foi possível criar o cliente no Asaas.", 502);
  }

  // 3. Ensure recurring monthly Pix subscription anchored to day 10
  let asaasSubscriptionId = text(tenant.asaasSubscriptionId, 80);
  const isCycleDueInPast = parts.isoDate > cycleDueDate;
  const subNextDueDate = isCycleDueInPast
    ? `${nextCycleMonth(cycle.cycleMonth)}-${String(ESPACO_ANGELICA_BILLING_DAY).padStart(2, "0")}`
    : cycleDueDate;

  if (!asaasSubscriptionId) {
    const createdSub = await asaasRequest(env, "/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        customer: asaasCustomerId,
        billingType: "PIX",
        cycle: "MONTHLY",
        value: valueBrl,
        nextDueDate: subNextDueDate,
        description: `${ESPACO_ANGELICA_NAME} — ${ESPACO_ANGELICA_PLAN_NAME} (venc. dia 10)`,
        externalReference
      })
    });
    asaasSubscriptionId = text(createdSub?.id, 80);
    if (!asaasSubscriptionId) throw fail("internal", "Não foi possível criar a assinatura Pix no Asaas.", 502);
  }

  // 4. Resolve or create the payment for the active billing cycle
  let targetPayment = null;
  if (!isCycleDueInPast) {
    const subPaymentsResp = await asaasRequest(
      env,
      `/subscriptions/${encodeURIComponent(asaasSubscriptionId)}/payments?limit=10`,
      { method: "GET" }
    );
    const list = Array.isArray(subPaymentsResp?.data) ? subPaymentsResp.data : [];
    targetPayment =
      list.find((p) => p && String(p.dueDate || "").startsWith(cycle.cycleMonth) && OPEN_ASAAS_STATUSES.has(String(p.status || "").toUpperCase())) ||
      list.find((p) => p && OPEN_ASAAS_STATUSES.has(String(p.status || "").toUpperCase())) ||
      list[0] ||
      null;
  } else {
    // Active cycle's day 10 already passed: issue a single immediate Pix charge for this overdue cycle
    // while the recurring monthly subscription starts cleanly on next month's day 10.
    targetPayment = await asaasRequest(env, "/payments", {
      method: "POST",
      body: JSON.stringify({
        customer: asaasCustomerId,
        billingType: "PIX",
        value: valueBrl,
        dueDate: parts.isoDate,
        description: `${ESPACO_ANGELICA_NAME} — Mensalidade ${cycle.cycleLabel} (venc. ${formatIsoDateBr(cycleDueDate)})`,
        externalReference
      })
    });
  }

  if (!targetPayment?.id) {
    throw fail("internal", "A assinatura foi criada no Asaas, mas a cobrança Pix ainda está sendo gerada. Tente novamente em instantes.", 502);
  }

  const pendingPayment = await buildLivePendingPayment(targetPayment, env);

  // 5. Persist metadata in Firestore
  const rest = createFirestoreRest({
    getAccessToken: env.getGoogleAccessToken,
    fetchImpl: typeof env?.fetchFn === "function" ? env.fetchFn : fetch
  });
  const writeTx = await rest.begin();
  try {
    writeTx.transform(
      `tenants/${ESPACO_ANGELICA_TENANT_ID}`,
      {
        asaasCustomerId,
        asaasSubscriptionId,
        asaasPlanId: ESPACO_ANGELICA_PLAN_ID,
        asaasCpfCnpj: cpfCnpj,
        asaasLastPaymentId: pendingPayment.paymentId,
        asaasCurrentCycle: cycle.cycleMonth,
        asaasLastInvoiceUrl: pendingPayment.invoiceUrl,
        asaasLastDueDate: pendingPayment.dueDate,
        asaasPixPayload: pendingPayment.pixPayload,
        asaasPixExpirationDate: pendingPayment.expirationDate,
        asaasExpectedMinor: ESPACO_ANGELICA_PRICE_MINOR,
        paymentMethod: "asaas_pix",
        paymentPayerName: customerName,
        billingDayOfMonth: ESPACO_ANGELICA_BILLING_DAY
      },
      ["updatedAt"],
      { merge: true }
    );
    writeTx.transform(
      `tenants/${ESPACO_ANGELICA_TENANT_ID}/auditLog/${crypto.randomUUID().replace(/-/g, "")}`,
      {
        tenantId: ESPACO_ANGELICA_TENANT_ID,
        actorUid: "espaco-angelica-owner",
        action: "billing.espaco_angelica_asaas_charge_created",
        resourceType: "tenant",
        resourceId: ESPACO_ANGELICA_TENANT_ID,
        planId: ESPACO_ANGELICA_PLAN_ID,
        cycleMonth: cycle.cycleMonth,
        amountMinor: ESPACO_ANGELICA_PRICE_MINOR,
        asaasSubscriptionId,
        asaasPaymentId: pendingPayment.paymentId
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
    alreadyPaid: false,
    tenantId: ESPACO_ANGELICA_TENANT_ID,
    planId: ESPACO_ANGELICA_PLAN_ID,
    planName: ESPACO_ANGELICA_PLAN_NAME,
    amountMinor: ESPACO_ANGELICA_PRICE_MINOR,
    amountFormatted: formatBrlMinor(ESPACO_ANGELICA_PRICE_MINOR),
    cycle,
    asaas: {
      enabled: true,
      environment: getAsaasEnvironment(env),
      subscriptionId: asaasSubscriptionId,
      hasCpfCnpj: true,
      cpfCnpjMasked: maskCpfCnpj(cpfCnpj),
      payerName: customerName,
      pendingPayment
    }
  };
}
