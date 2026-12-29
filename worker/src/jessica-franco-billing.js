import { createFirestoreRest } from "./firestore-rest.js";
import {
  PIX_KEY,
  PIX_KEY_TYPE,
  PIX_RECIPIENT_CITY,
  PIX_RECIPIENT_NAME,
  buildPixBrCode
} from "./billing.js";
import { dispatchAdminAlert } from "./notifications.js";

export const JESSICA_FRANCO_TENANT_ID = "jessica-franco";
export const JESSICA_FRANCO_SLUG = "jessica-franco";
export const JESSICA_FRANCO_NAME = "Jéssica Franco Nails";
export const JESSICA_FRANCO_EMAIL = "jefranco64@gmail.com";
export const JESSICA_FRANCO_PLAN_ID = "jessica-franco-monthly-br";
export const JESSICA_FRANCO_PLAN_NAME = "Sistema de Agendamento + Site";
export const JESSICA_FRANCO_PRICE_MINOR = 5000;
export const JESSICA_FRANCO_BILLING_DAY = 28;
export const JESSICA_FRANCO_NOTICE_START_DAY = 25;
export const JESSICA_FRANCO_GRACE_DAYS = 2;
export const JESSICA_FRANCO_BILLING_START_CYCLE = "2026-12";
export const PIX_KEY_FORMATTED = "347.763.278-80";

const text = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });

function formatBrlMinor(minor) {
  const val = Number.isSafeInteger(minor) ? minor / 100 : 0;
  return `R$ ${val.toFixed(2).replace(".", ",")}`;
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

export function addDaysIso(isoDate, days) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || "").trim());
  if (!match) return String(isoDate || "");
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + Number(days || 0)));
  const y = String(dt.getUTCFullYear()).padStart(4, "0");
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function diffDaysIso(fromIso, toIso) {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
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

function cycleDateBounds(cycleMonth) {
  const dueDayStr = String(JESSICA_FRANCO_BILLING_DAY).padStart(2, "0");
  const dueDate = `${cycleMonth}-${dueDayStr}`;
  const graceEndsDate = addDaysIso(dueDate, JESSICA_FRANCO_GRACE_DAYS);
  const lockDate = addDaysIso(dueDate, JESSICA_FRANCO_GRACE_DAYS + 1);
  return { dueDate, graceEndsDate, lockDate };
}

export function isCyclePaidInTenant(tenant = {}, cycleMonth = "") {
  if (!/^\d{4}-\d{2}$/.test(cycleMonth)) return false;
  const paidCycles = Array.isArray(tenant.asaasPaidCycles) ? tenant.asaasPaidCycles : [];
  if (paidCycles.includes(cycleMonth)) return true;
  if (text(tenant.asaasLastPaidCycle, 7) === cycleMonth) return true;
  if (text(tenant.subscriptionStatus, 40) === "active" && typeof tenant.subscriptionEndsAt === "string") {
    const endsMs = Date.parse(tenant.subscriptionEndsAt);
    const { graceEndsDate } = cycleDateBounds(cycleMonth);
    const graceEndMs = endOfDaySaoPauloMs(graceEndsDate);
    if (Number.isFinite(endsMs) && Number.isFinite(graceEndMs) && endsMs > graceEndMs) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluates the monthly day-28 billing cycle for Jéssica Franco Nails (direct Pix + manual review):
 * - Days 1..24: hidden ("upcoming"), unless previous cycle (>= billingStartCycle) is unpaid.
 * - Days 25..27: visible notice ("due_soon") informing month closing is approaching (due day 28).
 * - Day 28: visible notice ("due_today") informing due today.
 * - Day 28 + 1..2 days: visible warning ("grace_period") — 2 extra days with lock notice before blocking.
 * - Day 28 + 3+ days: locked ("locked") until manual Pix verification is approved.
 * - Paid at any moment: immediately hidden ("paid", showNotice: false, locked: false).
 */
export function evaluateJessicaFrancoCycle(tenant = {}, nowMs = Date.now()) {
  const parts = getSaoPauloDateParts(nowMs);
  const rawStart = text(tenant.billingStartCycle, 7);
  const billingStartCycle =
    /^\d{4}-\d{2}$/.test(rawStart) && rawStart > JESSICA_FRANCO_BILLING_START_CYCLE
      ? rawStart
      : JESSICA_FRANCO_BILLING_START_CYCLE;

  const previous = prevCycleMonth(parts.cycleMonth);
  if (previous >= billingStartCycle && !isCyclePaidInTenant(tenant, previous)) {
    const { dueDate: prevDue, graceEndsDate: prevGraceEnds, lockDate: prevLockDate } = cycleDateBounds(previous);
    if (parts.isoDate <= prevGraceEnds) {
      const graceDaysRemaining = Math.max(1, diffDaysIso(parts.isoDate, prevLockDate));
      const isLastDay = graceDaysRemaining === 1;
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
        phase: "grace_period",
        showNotice: true,
        locked: false,
        paid: false,
        daysUntilDue: 0,
        graceDaysRemaining,
        headline: isLastDay
          ? `Último dia antes do bloqueio · Mensalidade vencida em ${formatIsoDateBr(prevDue)}`
          : `Mensalidade vencida (${formatIsoDateBr(prevDue)}) · Prazo extra de ${JESSICA_FRANCO_GRACE_DAYS} dias antes do bloqueio`,
        message: `O vencimento do dia ${formatIsoDateBr(prevDue)} passou. Você tem prazo extra até ${formatIsoDateBr(prevGraceEnds)} (restam ${graceDaysRemaining} dia${graceDaysRemaining === 1 ? "" : "s"}) antes do bloqueio do painel em ${formatIsoDateBr(prevLockDate)}. Faça o Pix direto abaixo e clique em "Já fiz o Pix" para conferência manual. Nenhum dado da agenda é perdido.`
      };
    }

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
      message: `O prazo extra de ${JESSICA_FRANCO_GRACE_DAYS} dias após o vencimento (${formatIsoDateBr(prevDue)}) encerrou. Efetue o pagamento via Pix direto abaixo e clique em "Já fiz o Pix" para conferência manual e desbloqueio. Nenhum dado da agenda foi perdido.`
    };
  }

  const current = parts.cycleMonth;
  const { dueDate, graceEndsDate, lockDate } = cycleDateBounds(current);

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
      daysUntilDue: Math.max(0, JESSICA_FRANCO_BILLING_DAY - parts.day),
      graceDaysRemaining: JESSICA_FRANCO_GRACE_DAYS,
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

  if (parts.day < JESSICA_FRANCO_NOTICE_START_DAY) {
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
      daysUntilDue: JESSICA_FRANCO_BILLING_DAY - parts.day,
      graceDaysRemaining: JESSICA_FRANCO_GRACE_DAYS,
      headline: "",
      message: ""
    };
  }

  if (parts.day >= JESSICA_FRANCO_NOTICE_START_DAY && parts.day < JESSICA_FRANCO_BILLING_DAY) {
    const daysUntilDue = JESSICA_FRANCO_BILLING_DAY - parts.day;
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
      graceDaysRemaining: JESSICA_FRANCO_GRACE_DAYS,
      headline: `Fechamento do mês chegando · Mensalidade vence em ${formatIsoDateBr(dueDate)}`,
      message: `Falta${daysUntilDue === 1 ? "" : "m"} ${daysUntilDue} dia${daysUntilDue === 1 ? "" : "s"} para o fechamento do mês (dia ${JESSICA_FRANCO_BILLING_DAY}). Efetue o pagamento via Pix direto abaixo e clique em "Já fiz o Pix" para conferência manual.`
    };
  }

  if (parts.day === JESSICA_FRANCO_BILLING_DAY) {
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
      graceDaysRemaining: JESSICA_FRANCO_GRACE_DAYS,
      headline: `Fechamento do mês · Mensalidade vence hoje (${formatIsoDateBr(dueDate)})`,
      message: `O pagamento mensal vence hoje (dia ${JESSICA_FRANCO_BILLING_DAY}). Efetue o pagamento via Pix direto abaixo e clique em "Já fiz o Pix" para conferência manual.`
    };
  }

  if (parts.isoDate <= graceEndsDate) {
    const graceDaysRemaining = Math.max(1, diffDaysIso(parts.isoDate, lockDate));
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
        : `Mensalidade vencida (${formatIsoDateBr(dueDate)}) · Prazo extra de ${JESSICA_FRANCO_GRACE_DAYS} dias antes do bloqueio`,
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
    message: `O prazo extra de ${JESSICA_FRANCO_GRACE_DAYS} dias após o vencimento (${formatIsoDateBr(dueDate)}) encerrou. Efetue o pagamento via Pix direto abaixo e clique em "Já fiz o Pix" para conferência manual e desbloqueio. Nenhum dado da agenda foi perdido.`
  };
}

export function verifyJessicaFrancoRequest(request, env, isAllowedOriginFn) {
  const configuredKey = text(env?.JESSICA_FRANCO_PANEL_KEY, 256);
  if (configuredKey) {
    const auth = request.headers.get("Authorization") || "";
    const match = auth.match(/^Bearer\s+(.+)$/i);
    if (!match || !timingSafeEqualStr(match[1].trim(), configuredKey)) {
      throw fail("unauthenticated", "Sessão administrativa inválida ou ausente.", 401);
    }
    return { ok: true, mode: "key" };
  }

  const origin = request.headers.get("Origin") || "";
  if (!origin || (typeof isAllowedOriginFn === "function" && !isAllowedOriginFn(origin, env))) {
    throw fail("permission-denied", "Origem não autorizada para consultar a cobrança.", 403);
  }
  return { ok: true, mode: "origin", origin };
}

function buildDirectPixPayload(cycleMonth, env) {
  const pixKey = text(env?.PIX_KEY, 80) || PIX_KEY;
  const txid = `JESSICA${String(cycleMonth || "2026-12").replace("-", "")}`;
  return {
    key: pixKey,
    keyFormatted: pixKey === PIX_KEY ? PIX_KEY_FORMATTED : pixKey,
    keyType: PIX_KEY_TYPE,
    recipientName: PIX_RECIPIENT_NAME,
    recipientCity: PIX_RECIPIENT_CITY,
    amountMinor: JESSICA_FRANCO_PRICE_MINOR,
    amountFormatted: formatBrlMinor(JESSICA_FRANCO_PRICE_MINOR),
    txid,
    brCode: buildPixBrCode({
      key: pixKey,
      name: PIX_RECIPIENT_NAME,
      city: PIX_RECIPIENT_CITY,
      amountMinor: JESSICA_FRANCO_PRICE_MINOR,
      txid
    })
  };
}

async function loadOrSeedJessicaFrancoTenant(env) {
  const rest = createFirestoreRest({
    getAccessToken: env.getGoogleAccessToken,
    fetchImpl: typeof env?.fetchFn === "function" ? env.fetchFn : fetch
  });

  const readTx = await rest.begin({ readOnly: true });
  try {
    const snap = await readTx.get(`tenants/${JESSICA_FRANCO_TENANT_ID}`);
    await readTx.rollback();
    if (snap.exists) {
      return snap.fields || {};
    }
  } catch (e) {
    await readTx.rollback().catch(() => {});
    throw e;
  }

  const seed = {
    name: JESSICA_FRANCO_NAME,
    slug: JESSICA_FRANCO_SLUG,
    ownerEmail: JESSICA_FRANCO_EMAIL,
    status: "active",
    market: "br",
    currency: "BRL",
    timezone: "America/Sao_Paulo",
    planId: JESSICA_FRANCO_PLAN_ID,
    subscriptionStatus: "active",
    paymentStatus: "none",
    paymentMethod: "direct_pix",
    billingDayOfMonth: JESSICA_FRANCO_BILLING_DAY,
    billingStartCycle: JESSICA_FRANCO_BILLING_START_CYCLE,
    asaasPlanId: JESSICA_FRANCO_PLAN_ID,
    asaasExpectedMinor: JESSICA_FRANCO_PRICE_MINOR,
    asaasLastPaidCycle: "",
    asaasPaidCycles: [],
    externalStandalone: true
  };

  const writeTx = await rest.begin();
  try {
    const snap = await writeTx.get(`tenants/${JESSICA_FRANCO_TENANT_ID}`);
    if (snap.exists) {
      await writeTx.rollback();
      return snap.fields || {};
    }
    writeTx.transform(
      `tenants/${JESSICA_FRANCO_TENANT_ID}`,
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

export async function getJessicaFrancoBillingStatus(env, { nowMs = Date.now() } = {}) {
  const tenant = await loadOrSeedJessicaFrancoTenant(env);
  const cycle = evaluateJessicaFrancoCycle(tenant, nowMs);
  const pix = buildDirectPixPayload(cycle.cycleMonth, env);
  const reportedForCycle =
    text(tenant.paymentStatus, 40) === "pending_review" &&
    (!text(tenant.paymentReportedCycle, 7) || text(tenant.paymentReportedCycle, 7) === cycle.cycleMonth);

  return {
    ok: true,
    tenantId: JESSICA_FRANCO_TENANT_ID,
    tenantName: text(tenant.name, 80) || JESSICA_FRANCO_NAME,
    planId: JESSICA_FRANCO_PLAN_ID,
    planName: JESSICA_FRANCO_PLAN_NAME,
    amountMinor: JESSICA_FRANCO_PRICE_MINOR,
    amountFormatted: formatBrlMinor(JESSICA_FRANCO_PRICE_MINOR),
    billingDay: JESSICA_FRANCO_BILLING_DAY,
    noticeStartDay: JESSICA_FRANCO_NOTICE_START_DAY,
    graceDays: JESSICA_FRANCO_GRACE_DAYS,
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
export async function reportJessicaFrancoDirectPix(input, env, { nowMs = Date.now(), ctx = null } = {}) {
  const tenant = await loadOrSeedJessicaFrancoTenant(env);
  const cycle = evaluateJessicaFrancoCycle(tenant, nowMs);
  const pix = buildDirectPixPayload(cycle.cycleMonth, env);

  if (cycle.paid) {
    return {
      ok: true,
      alreadyPaid: true,
      tenantId: JESSICA_FRANCO_TENANT_ID,
      tenantName: text(tenant.name, 80) || JESSICA_FRANCO_NAME,
      amountMinor: JESSICA_FRANCO_PRICE_MINOR,
      amountFormatted: formatBrlMinor(JESSICA_FRANCO_PRICE_MINOR),
      paymentMode: "direct_pix",
      paymentStatus: "approved",
      cycle,
      pix
    };
  }

  const payerName = text(input?.payerName, 100) || text(tenant.paymentPayerName, 100) || JESSICA_FRANCO_NAME;
  const note = text(input?.note, 300) || `Pix direto mensalidade ${cycle.cycleLabel}`;
  const nowIso = new Date(nowMs).toISOString();

  const rest = createFirestoreRest({
    getAccessToken: env.getGoogleAccessToken,
    fetchImpl: typeof env?.fetchFn === "function" ? env.fetchFn : fetch
  });
  const tx = await rest.begin();
  try {
    tx.transform(
      `tenants/${JESSICA_FRANCO_TENANT_ID}`,
      {
        paymentMethod: "direct_pix",
        paymentStatus: "pending_review",
        paymentPayerName: payerName,
        paymentNote: note,
        paymentTxid: pix.txid,
        paymentReportedAt: nowIso,
        paymentReportedByEmail: JESSICA_FRANCO_EMAIL,
        paymentReportedCycle: cycle.cycleMonth
      },
      ["updatedAt"],
      { merge: true }
    );
    tx.transform(
      `tenants/${JESSICA_FRANCO_TENANT_ID}/auditLog/${crypto.randomUUID().replace(/-/g, "")}`,
      {
        tenantId: JESSICA_FRANCO_TENANT_ID,
        actorUid: "jessica-franco-owner",
        action: "billing.jessica_franco_direct_pix_reported",
        resourceType: "tenant",
        resourceId: JESSICA_FRANCO_TENANT_ID,
        planId: JESSICA_FRANCO_PLAN_ID,
        cycleMonth: cycle.cycleMonth,
        amountMinor: JESSICA_FRANCO_PRICE_MINOR,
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
    userEmail: JESSICA_FRANCO_EMAIL,
    businessName: JESSICA_FRANCO_NAME,
    slug: JESSICA_FRANCO_SLUG,
    txid: pix.txid,
    amountFormatted: pix.amountFormatted,
    note: `Ref ${cycle.cycleLabel} (venc. ${cycle.dueDateBr}) · ${note}`
  });

  return {
    ok: true,
    alreadyPaid: false,
    tenantId: JESSICA_FRANCO_TENANT_ID,
    tenantName: text(tenant.name, 80) || JESSICA_FRANCO_NAME,
    planId: JESSICA_FRANCO_PLAN_ID,
    planName: JESSICA_FRANCO_PLAN_NAME,
    amountMinor: JESSICA_FRANCO_PRICE_MINOR,
    amountFormatted: formatBrlMinor(JESSICA_FRANCO_PRICE_MINOR),
    billingDay: JESSICA_FRANCO_BILLING_DAY,
    noticeStartDay: JESSICA_FRANCO_NOTICE_START_DAY,
    graceDays: JESSICA_FRANCO_GRACE_DAYS,
    paymentMode: "direct_pix",
    paymentStatus: "pending_review",
    paymentReportedAt: nowIso,
    cycle,
    pix
  };
}

// Backwards-compatible export alias used by worker/src/index.js
export const createJessicaFrancoAsaasCharge = reportJessicaFrancoDirectPix;
