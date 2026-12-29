import { createFirestoreRest } from "./firestore-rest.js";
import {
  asaasRequest,
  formatBrlMinor,
  getAsaasEnvironment,
  isAsaasConfigured,
  isValidCpfCnpj,
  maskCpfCnpj,
  parseExternalReference
} from "./asaas.js";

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

const PAID_ASAAS_STATUSES = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);
const OPEN_ASAAS_STATUSES = new Set(["PENDING", "OVERDUE"]);

const text = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const digitsOnly = (v, max = 20) => String(v || "").replace(/\D+/g, "").slice(0, max);
const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });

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
 * Evaluates the monthly day-28 billing cycle for Jéssica Franco Nails:
 * - Days 1..24: hidden ("upcoming"), unless previous cycle (>= billingStartCycle) is unpaid
 *   (which may still be in its 2-day grace period across month boundaries, e.g. Mar 1..2 after Feb 28,
 *   or already "locked").
 * - Days 25..27: visible notice ("due_soon") informing month closing is approaching (due day 28).
 * - Day 28: visible notice ("due_today") informing due today.
 * - Day 28 + 1..2 days: visible warning ("grace_period") — 2 extra days with lock notice before blocking.
 * - Day 28 + 3+ days: locked ("locked") until Pix payment is confirmed.
 * - Paid at any moment: immediately hidden ("paid", showNotice: false, locked: false).
 */
export function evaluateJessicaFrancoCycle(tenant = {}, nowMs = Date.now()) {
  const parts = getSaoPauloDateParts(nowMs);
  const rawStart = text(tenant.billingStartCycle, 7);
  const billingStartCycle =
    /^\d{4}-\d{2}$/.test(rawStart) && rawStart > JESSICA_FRANCO_BILLING_START_CYCLE
      ? rawStart
      : JESSICA_FRANCO_BILLING_START_CYCLE;

  // Check whether the previous month is within billing scope and unpaid.
  // Because billing day is 28, a 2-day grace window can spill into days 1..2 of the next month
  // (e.g. Feb 28 -> grace Mar 1 & Mar 2 -> lock Mar 3; Apr 28 -> grace Apr 29 & Apr 30 -> lock May 1).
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
        message: `O vencimento do dia ${formatIsoDateBr(prevDue)} passou. Você tem prazo extra até ${formatIsoDateBr(prevGraceEnds)} (restam ${graceDaysRemaining} dia${graceDaysRemaining === 1 ? "" : "s"}) antes do bloqueio automático do painel em ${formatIsoDateBr(prevLockDate)}. Nenhum dado da agenda é perdido.`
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
      message: `O prazo extra de ${JESSICA_FRANCO_GRACE_DAYS} dias após o vencimento (${formatIsoDateBr(prevDue)}) encerrou. Efetue o pagamento via Pix automático (Asaas) abaixo para desbloquear o painel imediatamente em segundos. Nenhum dado da agenda foi perdido.`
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
      message: `Falta${daysUntilDue === 1 ? "" : "m"} ${daysUntilDue} dia${daysUntilDue === 1 ? "" : "s"} para o fechamento do mês (dia ${JESSICA_FRANCO_BILLING_DAY}). Efetue o pagamento via Pix automático (Asaas) e este aviso some automaticamente assim que o banco confirmar.`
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
      message: `O pagamento mensal vence hoje (dia ${JESSICA_FRANCO_BILLING_DAY}). Conclua via Pix automático (Asaas) abaixo — a confirmação é instantânea e o aviso some automaticamente.`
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
    message: `O prazo extra de ${JESSICA_FRANCO_GRACE_DAYS} dias após o vencimento (${formatIsoDateBr(dueDate)}) encerrou. Efetue o pagamento via Pix automático (Asaas) abaixo para desbloquear o painel imediatamente em segundos. Nenhum dado da agenda foi perdido.`
  };
}

/**
 * Validates that the billing request originates from Jéssica Franco's allowed admin origin
 * (and, if JESSICA_FRANCO_PANEL_KEY is configured, carries a matching Bearer token).
 */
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
    paymentMethod: "asaas_pix",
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

async function persistCyclePaid(tenant, cycleMonth, payment, env) {
  const rest = createFirestoreRest({
    getAccessToken: env.getGoogleAccessToken,
    fetchImpl: typeof env?.fetchFn === "function" ? env.fetchFn : fetch
  });
  const nextMonth = nextCycleMonth(cycleMonth);
  const nextEndIso = new Date(`${nextMonth}-${String(JESSICA_FRANCO_BILLING_DAY).padStart(2, "0")}T23:59:59.999-03:00`).toISOString();
  const prevCycles = Array.isArray(tenant.asaasPaidCycles)
    ? tenant.asaasPaidCycles.filter((c) => typeof c === "string" && /^\d{4}-\d{2}$/.test(c))
    : [];
  const updatedCycles = Array.from(new Set([...prevCycles, cycleMonth])).sort().slice(-24);
  const paidMinor = Number.isFinite(Number(payment?.value))
    ? Math.round(Number(payment.value) * 100)
    : JESSICA_FRANCO_PRICE_MINOR;
  const nowIso = new Date().toISOString();

  const patch = {
    planId: JESSICA_FRANCO_PLAN_ID,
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
    tx.transform(`tenants/${JESSICA_FRANCO_TENANT_ID}`, patch, ["updatedAt"], { merge: true });
    await tx.commit();
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  }
  return { ...tenant, ...patch };
}

function paymentMatchesCycle(payment, cycleMonth, tenant) {
  if (!payment || !payment.id) return false;
  const parsedRef = parseExternalReference(payment.externalReference);
  if (parsedRef?.cycleMonth) {
    return parsedRef.cycleMonth === cycleMonth;
  }
  if (text(tenant.asaasCurrentCycle, 7) === cycleMonth && text(tenant.asaasLastPaymentId, 80) === text(payment.id, 80)) {
    return true;
  }
  const due = String(payment.dueDate || "").trim();
  if (due.startsWith(cycleMonth)) return true;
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
    : JESSICA_FRANCO_PRICE_MINOR;
  return {
    paymentId: text(payment.id, 80),
    status: text(payment.status, 32) || "PENDING",
    planId: JESSICA_FRANCO_PLAN_ID,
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
  if (text(tenant.asaasCurrentCycle, 7) !== cycleMonth && !(dueDate && dueDate.startsWith(cycleMonth))) {
    return null;
  }
  const amountMinor = Number.isSafeInteger(tenant.asaasExpectedMinor) ? tenant.asaasExpectedMinor : JESSICA_FRANCO_PRICE_MINOR;
  return {
    paymentId: text(tenant.asaasLastPaymentId, 80),
    status: "PENDING",
    planId: JESSICA_FRANCO_PLAN_ID,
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

export async function getJessicaFrancoBillingStatus(env, { nowMs = Date.now() } = {}) {
  let tenant = await loadOrSeedJessicaFrancoTenant(env);
  let cycle = evaluateJessicaFrancoCycle(tenant, nowMs);
  const asaasEnabled = isAsaasConfigured(env);

  let pendingPayment = null;

  if (cycle.showNotice && asaasEnabled && (text(tenant.asaasSubscriptionId, 80) || text(tenant.asaasLastPaymentId, 80))) {
    try {
      const payments = await fetchAsaasPaymentsForTenant(tenant, env);
      const matching = payments.filter((p) => paymentMatchesCycle(p, cycle.cycleMonth, tenant));
      const paidPayment = matching.find((p) => PAID_ASAAS_STATUSES.has(String(p.status || "").toUpperCase()));
      if (paidPayment) {
        tenant = await persistCyclePaid(tenant, cycle.cycleMonth, paidPayment, env);
        cycle = evaluateJessicaFrancoCycle(tenant, nowMs);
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
    tenantId: JESSICA_FRANCO_TENANT_ID,
    tenantName: text(tenant.name, 80) || JESSICA_FRANCO_NAME,
    planId: JESSICA_FRANCO_PLAN_ID,
    planName: JESSICA_FRANCO_PLAN_NAME,
    amountMinor: JESSICA_FRANCO_PRICE_MINOR,
    amountFormatted: formatBrlMinor(JESSICA_FRANCO_PRICE_MINOR),
    billingDay: JESSICA_FRANCO_BILLING_DAY,
    noticeStartDay: JESSICA_FRANCO_NOTICE_START_DAY,
    graceDays: JESSICA_FRANCO_GRACE_DAYS,
    cycle,
    asaas: {
      enabled: asaasEnabled,
      environment: getAsaasEnvironment(env),
      subscriptionId: text(tenant.asaasSubscriptionId, 80),
      hasCpfCnpj: Boolean(text(tenant.asaasCpfCnpj, 20)),
      cpfCnpjMasked: maskCpfCnpj(tenant.asaasCpfCnpj),
      payerName: text(tenant.paymentPayerName, 100) || JESSICA_FRANCO_NAME,
      pendingPayment
    }
  };
}

export async function createJessicaFrancoAsaasCharge(input, env, { nowMs = Date.now() } = {}) {
  if (!isAsaasConfigured(env)) {
    throw fail("failed-precondition", "Pagamento automático via Asaas ainda não foi configurado.", 503);
  }

  let tenant = await loadOrSeedJessicaFrancoTenant(env);
  let cycle = evaluateJessicaFrancoCycle(tenant, nowMs);

  // If already paid for the current cycle, do not generate a duplicate charge.
  if (cycle.paid) {
    return {
      ok: true,
      alreadyPaid: true,
      tenantId: JESSICA_FRANCO_TENANT_ID,
      cycle,
      asaas: {
        enabled: true,
        environment: getAsaasEnvironment(env),
        subscriptionId: text(tenant.asaasSubscriptionId, 80),
        hasCpfCnpj: Boolean(text(tenant.asaasCpfCnpj, 20)),
        cpfCnpjMasked: maskCpfCnpj(tenant.asaasCpfCnpj),
        payerName: text(tenant.paymentPayerName, 100) || JESSICA_FRANCO_NAME,
        pendingPayment: null
      }
    };
  }

  const payerNameInput = text(input?.payerName, 100);
  const cpfCnpjInput = digitsOnly(input?.cpfCnpj, 14);
  const mobilePhoneInput = digitsOnly(input?.mobilePhone, 15);

  const savedCpfCnpj = digitsOnly(tenant.asaasCpfCnpj, 14);
  const cpfCnpj = savedCpfCnpj || cpfCnpjInput;
  if (!isValidCpfCnpj(cpfCnpj)) {
    throw fail("invalid-argument", "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido para gerar o Pix.");
  }

  const customerName = text(tenant.paymentPayerName, 100) || payerNameInput || JESSICA_FRANCO_NAME;
  const subscriptionExternalReference = `bookei:${JESSICA_FRANCO_TENANT_ID}:${JESSICA_FRANCO_PLAN_ID}`;
  const overdueExternalReference = `bookei:${JESSICA_FRANCO_TENANT_ID}:${JESSICA_FRANCO_PLAN_ID}:${cycle.cycleMonth}`;
  const valueBrl = Number((JESSICA_FRANCO_PRICE_MINOR / 100).toFixed(2));
  const parts = getSaoPauloDateParts(nowMs);
  const cycleDueDate = `${cycle.cycleMonth}-${String(JESSICA_FRANCO_BILLING_DAY).padStart(2, "0")}`;

  // 1. Check live Asaas payments first to avoid duplicates or confirm if just paid
  if (text(tenant.asaasSubscriptionId, 80) || text(tenant.asaasLastPaymentId, 80)) {
    const existingPayments = await fetchAsaasPaymentsForTenant(tenant, env);
    const matching = existingPayments.filter((p) => paymentMatchesCycle(p, cycle.cycleMonth, tenant));
    const paidPayment = matching.find((p) => PAID_ASAAS_STATUSES.has(String(p.status || "").toUpperCase()));
    if (paidPayment) {
      tenant = await persistCyclePaid(tenant, cycle.cycleMonth, paidPayment, env);
      cycle = evaluateJessicaFrancoCycle(tenant, nowMs);
      return {
        ok: true,
        alreadyPaid: true,
        tenantId: JESSICA_FRANCO_TENANT_ID,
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
        tenantId: JESSICA_FRANCO_TENANT_ID,
        planId: JESSICA_FRANCO_PLAN_ID,
        planName: JESSICA_FRANCO_PLAN_NAME,
        amountMinor: JESSICA_FRANCO_PRICE_MINOR,
        amountFormatted: formatBrlMinor(JESSICA_FRANCO_PRICE_MINOR),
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
        email: JESSICA_FRANCO_EMAIL,
        cpfCnpj,
        mobilePhone: mobilePhoneInput.length >= 10 ? mobilePhoneInput : undefined,
        externalReference: JESSICA_FRANCO_TENANT_ID,
        notificationDisabled: false
      })
    });
    asaasCustomerId = text(createdCustomer?.id, 80);
    if (!asaasCustomerId) throw fail("internal", "Não foi possível criar o cliente no Asaas.", 502);
  }

  // 3. Ensure recurring monthly Pix subscription anchored to day 28
  let asaasSubscriptionId = text(tenant.asaasSubscriptionId, 80);
  const isCycleDueInPast = parts.isoDate > cycleDueDate;
  const subNextDueDate = isCycleDueInPast
    ? `${nextCycleMonth(cycle.cycleMonth)}-${String(JESSICA_FRANCO_BILLING_DAY).padStart(2, "0")}`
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
        description: `${JESSICA_FRANCO_NAME} — ${JESSICA_FRANCO_PLAN_NAME} (venc. dia ${JESSICA_FRANCO_BILLING_DAY})`,
        externalReference: subscriptionExternalReference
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
    // Active cycle's day 28 already passed: issue a single immediate Pix charge for this overdue cycle
    // (tagged with cycleMonth in externalReference so cross-month payments unlock the exact cycle)
    // while the recurring monthly subscription starts cleanly on next month's day 28.
    targetPayment = await asaasRequest(env, "/payments", {
      method: "POST",
      body: JSON.stringify({
        customer: asaasCustomerId,
        billingType: "PIX",
        value: valueBrl,
        dueDate: parts.isoDate,
        description: `${JESSICA_FRANCO_NAME} — Mensalidade ${cycle.cycleLabel} (venc. ${formatIsoDateBr(cycleDueDate)})`,
        externalReference: overdueExternalReference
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
      `tenants/${JESSICA_FRANCO_TENANT_ID}`,
      {
        asaasCustomerId,
        asaasSubscriptionId,
        asaasPlanId: JESSICA_FRANCO_PLAN_ID,
        asaasCpfCnpj: cpfCnpj,
        asaasLastPaymentId: pendingPayment.paymentId,
        asaasCurrentCycle: cycle.cycleMonth,
        asaasLastInvoiceUrl: pendingPayment.invoiceUrl,
        asaasLastDueDate: pendingPayment.dueDate,
        asaasPixPayload: pendingPayment.pixPayload,
        asaasPixExpirationDate: pendingPayment.expirationDate,
        asaasExpectedMinor: JESSICA_FRANCO_PRICE_MINOR,
        paymentMethod: "asaas_pix",
        paymentPayerName: customerName,
        billingDayOfMonth: JESSICA_FRANCO_BILLING_DAY
      },
      ["updatedAt"],
      { merge: true }
    );
    writeTx.transform(
      `tenants/${JESSICA_FRANCO_TENANT_ID}/auditLog/${crypto.randomUUID().replace(/-/g, "")}`,
      {
        tenantId: JESSICA_FRANCO_TENANT_ID,
        actorUid: "jessica-franco-owner",
        action: "billing.jessica_franco_asaas_charge_created",
        resourceType: "tenant",
        resourceId: JESSICA_FRANCO_TENANT_ID,
        planId: JESSICA_FRANCO_PLAN_ID,
        cycleMonth: cycle.cycleMonth,
        amountMinor: JESSICA_FRANCO_PRICE_MINOR,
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
    tenantId: JESSICA_FRANCO_TENANT_ID,
    planId: JESSICA_FRANCO_PLAN_ID,
    planName: JESSICA_FRANCO_PLAN_NAME,
    amountMinor: JESSICA_FRANCO_PRICE_MINOR,
    amountFormatted: formatBrlMinor(JESSICA_FRANCO_PRICE_MINOR),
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
