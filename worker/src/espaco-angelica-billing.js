import { createFirestoreRest } from "./firestore-rest.js";
import {
  PIX_KEY,
  PIX_KEY_TYPE,
  PIX_RECIPIENT_CITY,
  PIX_RECIPIENT_NAME,
  buildPixBrCode
} from "./billing.js";
import { dispatchAdminAlert } from "./notifications.js";

export const ESPACO_ANGELICA_TENANT_ID = "espaco-angelica";
export const ESPACO_ANGELICA_SLUG = "espaco-angelica";
export const ESPACO_ANGELICA_NAME = "Espaço Angélica do Carmo";
export const ESPACO_ANGELICA_EMAIL = "angelikm19@gmail.com";
export const ESPACO_ANGELICA_PLAN_ID = "studio-br";
export const ESPACO_ANGELICA_PLAN_NAME = "Booking System + Landing Page";
export const ESPACO_ANGELICA_PRICE_MINOR = 15000;
export const ESPACO_ANGELICA_BILLING_DAY = 10;
export const ESPACO_ANGELICA_NOTICE_START_DAY = 7;
export const ESPACO_ANGELICA_GRACE_DAYS = 2;
export const ESPACO_ANGELICA_BILLING_START_CYCLE = "2027-01";
export const PIX_KEY_FORMATTED = "347.763.278-80";
export const DEFAULT_ESPACO_ANGELICA_APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbysNBMLthA_GvAZJR1irBGcS-3Lspbfz0NIsvz0P2ax6jzE4M01RwVJ0za6zFsq8bGojw/exec";

const OWNER_TOKEN_CACHE_TTL_MS = 2 * 60 * 1000;
const verifiedOwnerTokenCache = new Map();

const text = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });

function formatBrlMinor(minor) {
  const val = Number.isSafeInteger(minor) ? minor / 100 : 0;
  return `R$ ${val.toFixed(2).replace(".", ",")}`;
}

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
 * Evaluates the monthly day-10 billing cycle for Espaço Angélica (direct Pix + manual review):
 * - Days 1..6: hidden ("upcoming"), unless previous cycle (>= billingStartCycle) is unpaid ("locked").
 * - Days 7..9: visible notice ("due_soon") informing month closing is approaching (due day 10).
 * - Day 10: visible notice ("due_today") informing due today.
 * - Days 11..12: visible warning ("grace_period") — 2 extra days with lock notice before blocking.
 * - Day 13+: locked ("locked") until manual Pix verification is approved.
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
      message: `O prazo extra de ${ESPACO_ANGELICA_GRACE_DAYS} dias após o vencimento (${formatIsoDateBr(prevDue)}) encerrou. Efetue o pagamento via Pix direto abaixo e clique em "Já fiz o Pix" para conferência manual e desbloqueio. Nenhum dado da agenda foi perdido.`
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
      message: `Falta${daysUntilDue === 1 ? "" : "m"} ${daysUntilDue} dia${daysUntilDue === 1 ? "" : "s"} para o fechamento do mês (dia 10). Efetue o pagamento via Pix direto abaixo e clique em "Já fiz o Pix" para conferência manual.`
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
      message: "O pagamento mensal vence hoje (dia 10). Efetue o pagamento via Pix direto abaixo e clique em \"Já fiz o Pix\" para conferência manual."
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
      message: `O vencimento do dia ${formatIsoDateBr(dueDate)} passou. Você tem prazo extra até ${formatIsoDateBr(graceEndsDate)} (restam ${graceDaysRemaining} dia${graceDaysRemaining === 1 ? "" : "s"}) antes do bloqueio do painel em ${formatIsoDateBr(lockDate)}. Faça o Pix direto abaixo e clique em "Já fiz o Pix" para conferência manual. Nenhum dado da agenda é perdido.`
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
    message: `O prazo extra de ${ESPACO_ANGELICA_GRACE_DAYS} dias após o vencimento (${formatIsoDateBr(dueDate)}) encerrou. Efetue o pagamento via Pix direto abaixo e clique em "Já fiz o Pix" para conferência manual e desbloqueio. Nenhum dado da agenda foi perdido.`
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

function buildDirectPixPayload(cycleMonth, env) {
  const pixKey = text(env?.PIX_KEY, 80) || PIX_KEY;
  const txid = `ANGELICA${String(cycleMonth || "2027-01").replace("-", "")}`;
  return {
    key: pixKey,
    keyFormatted: pixKey === PIX_KEY ? PIX_KEY_FORMATTED : pixKey,
    keyType: PIX_KEY_TYPE,
    recipientName: PIX_RECIPIENT_NAME,
    recipientCity: PIX_RECIPIENT_CITY,
    amountMinor: ESPACO_ANGELICA_PRICE_MINOR,
    amountFormatted: formatBrlMinor(ESPACO_ANGELICA_PRICE_MINOR),
    txid,
    brCode: buildPixBrCode({
      key: pixKey,
      name: PIX_RECIPIENT_NAME,
      city: PIX_RECIPIENT_CITY,
      amountMinor: ESPACO_ANGELICA_PRICE_MINOR,
      txid
    })
  };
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
    paymentMethod: "direct_pix",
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

export async function getEspacoAngelicaBillingStatus(token, env, { nowMs = Date.now() } = {}) {
  await verifyEspacoAngelicaOwnerToken(token, env);
  const tenant = await loadOrSeedEspacoAngelicaTenant(env);
  const cycle = evaluateEspacoAngelicaCycle(tenant, nowMs);
  const pix = buildDirectPixPayload(cycle.cycleMonth, env);
  const reportedForCycle =
    text(tenant.paymentStatus, 40) === "pending_review" &&
    (!text(tenant.paymentReportedCycle, 7) || text(tenant.paymentReportedCycle, 7) === cycle.cycleMonth);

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
    paymentMode: "direct_pix",
    paymentStatus: cycle.paid ? "approved" : reportedForCycle ? "pending_review" : "none",
    paymentReportedAt: reportedForCycle ? tenant.paymentReportedAt || null : null,
    cycle,
    pix
  };
}

/**
 * Registers a direct Pix payment report for manual verification by the platform admin
 * (no Asaas dependency) and dispatches an admin email alert.
 */
export async function reportEspacoAngelicaDirectPix(token, input, env, { nowMs = Date.now(), ctx = null } = {}) {
  await verifyEspacoAngelicaOwnerToken(token, env);
  const tenant = await loadOrSeedEspacoAngelicaTenant(env);
  const cycle = evaluateEspacoAngelicaCycle(tenant, nowMs);
  const pix = buildDirectPixPayload(cycle.cycleMonth, env);

  if (cycle.paid) {
    return {
      ok: true,
      alreadyPaid: true,
      tenantId: ESPACO_ANGELICA_TENANT_ID,
      tenantName: text(tenant.name, 80) || ESPACO_ANGELICA_NAME,
      amountMinor: ESPACO_ANGELICA_PRICE_MINOR,
      amountFormatted: formatBrlMinor(ESPACO_ANGELICA_PRICE_MINOR),
      paymentMode: "direct_pix",
      paymentStatus: "approved",
      cycle,
      pix
    };
  }

  const payerName = text(input?.payerName, 100) || text(tenant.paymentPayerName, 100) || ESPACO_ANGELICA_NAME;
  const note = text(input?.note, 300) || `Pix direto mensalidade ${cycle.cycleLabel}`;
  const nowIso = new Date(nowMs).toISOString();

  const rest = createFirestoreRest({
    getAccessToken: env.getGoogleAccessToken,
    fetchImpl: typeof env?.fetchFn === "function" ? env.fetchFn : fetch
  });
  const tx = await rest.begin();
  try {
    tx.transform(
      `tenants/${ESPACO_ANGELICA_TENANT_ID}`,
      {
        paymentMethod: "direct_pix",
        paymentStatus: "pending_review",
        paymentPayerName: payerName,
        paymentNote: note,
        paymentTxid: pix.txid,
        paymentReportedAt: nowIso,
        paymentReportedByEmail: ESPACO_ANGELICA_EMAIL,
        paymentReportedCycle: cycle.cycleMonth
      },
      ["updatedAt"],
      { merge: true }
    );
    tx.transform(
      `tenants/${ESPACO_ANGELICA_TENANT_ID}/auditLog/${crypto.randomUUID().replace(/-/g, "")}`,
      {
        tenantId: ESPACO_ANGELICA_TENANT_ID,
        actorUid: "espaco-angelica-owner",
        action: "billing.espaco_angelica_direct_pix_reported",
        resourceType: "tenant",
        resourceId: ESPACO_ANGELICA_TENANT_ID,
        planId: ESPACO_ANGELICA_PLAN_ID,
        cycleMonth: cycle.cycleMonth,
        amountMinor: ESPACO_ANGELICA_PRICE_MINOR,
        txid: pix.txid
      },
      ["createdAt"]
    );
    await tx.commit();
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  }

  dispatchAdminAlert(env, ctx, {
    kind: "pix_reported",
    market: "br",
    paymentMethod: "direct_pix",
    userName: payerName,
    userEmail: ESPACO_ANGELICA_EMAIL,
    businessName: ESPACO_ANGELICA_NAME,
    slug: ESPACO_ANGELICA_SLUG,
    txid: pix.txid,
    amountFormatted: pix.amountFormatted,
    note: `Ref ${cycle.cycleLabel} (venc. ${cycle.dueDateBr}) · ${note}`
  });

  return {
    ok: true,
    alreadyPaid: false,
    tenantId: ESPACO_ANGELICA_TENANT_ID,
    tenantName: text(tenant.name, 80) || ESPACO_ANGELICA_NAME,
    planId: ESPACO_ANGELICA_PLAN_ID,
    planName: ESPACO_ANGELICA_PLAN_NAME,
    amountMinor: ESPACO_ANGELICA_PRICE_MINOR,
    amountFormatted: formatBrlMinor(ESPACO_ANGELICA_PRICE_MINOR),
    billingDay: ESPACO_ANGELICA_BILLING_DAY,
    noticeStartDay: ESPACO_ANGELICA_NOTICE_START_DAY,
    graceDays: ESPACO_ANGELICA_GRACE_DAYS,
    paymentMode: "direct_pix",
    paymentStatus: "pending_review",
    paymentReportedAt: nowIso,
    cycle,
    pix
  };
}

// Backwards-compatible export alias used by worker/src/index.js
export const createEspacoAngelicaAsaasCharge = reportEspacoAngelicaDirectPix;
