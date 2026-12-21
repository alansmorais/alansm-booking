import { createFirestoreRest } from "./firestore-rest.js";
import {
  asaasRequest,
  formatBrlMinor,
  getAsaasEnvironment,
  isAsaasConfigured,
  isValidCpfCnpj,
  maskCpfCnpj
} from "./asaas.js";

export const SALAO_MICHELLY_TENANT_ID = "salao-michelly";
export const SALAO_MICHELLY_SLUG = "salao-michelly";
export const SALAO_MICHELLY_NAME = "Salão Michelly";
export const SALAO_MICHELLY_EMAIL = "alanpkmorais@gmail.com";
export const SALAO_MICHELLY_PLAN_ID = "salao-michelly-mensal";
export const SALAO_MICHELLY_PLAN_NAME = "Booking System + Landing Page";
export const SALAO_MICHELLY_PRICE_MINOR = 20000; // R$ 200,00/mês
export const SALAO_MICHELLY_BILLING_DAY = 28;
export const SALAO_MICHELLY_NOTICE_START_DAY = 25;
export const SALAO_MICHELLY_GRACE_DAYS = 2;
export const SALAO_MICHELLY_BILLING_START_CYCLE = "2026-11";

const PAID_ASAAS_STATUSES = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);
const OPEN_ASAAS_STATUSES = new Set(["PENDING", "OVERDUE"]);

const text = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const digitsOnly = (v, max = 20) => String(v || "").replace(/\D+/g, "").slice(0, max);
const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });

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

export function cycleDatesForMonth(cycleMonth) {
  const dueDate = `${cycleMonth}-${String(SALAO_MICHELLY_BILLING_DAY).padStart(2, "0")}`;
  const graceEndsDate = addDaysIso(dueDate, SALAO_MICHELLY_GRACE_DAYS);
  const lockDate = addDaysIso(dueDate, SALAO_MICHELLY_GRACE_DAYS + 1);
  return { dueDate, graceEndsDate, lockDate };
}

export function isCyclePaidInTenant(tenant = {}, cycleMonth = "") {
  if (!/^\d{4}-\d{2}$/.test(cycleMonth)) return false;
  const paidCycles = Array.isArray(tenant.asaasPaidCycles) ? tenant.asaasPaidCycles : [];
  if (paidCycles.includes(cycleMonth)) return true;
  if (text(tenant.asaasLastPaidCycle, 7) === cycleMonth) return true;
  return false;
}

/**
 * Evaluates the monthly day-28 billing cycle for Salão Michelly:
 * - Starts on cycle 2026-11 (already overdue and locked until paid).
 * - Checks all prior unpaid cycles from billingStartCycle..prevMonth:
 *   - If today > graceEndsDate -> locked (blocks admin panel + public site).
 *   - If today <= graceEndsDate (e.g., Mar 1-2 after Feb 28) -> grace_period.
 * - For current cycle:
 *   - Days 1..24: hidden ("upcoming")
 *   - Days 25..27: visible notice ("due_soon")
 *   - Day 28: visible notice ("due_today")
 *   - Days 29..30 (or Mar 1-2): urgent warning ("grace_period")
 *   - After graceEndsDate: locked ("locked")
 * - Paid at any moment: immediately unlocked ("paid" / "upcoming", showNotice: false, locked: false).
 */
export function evaluateSalaoMichellyCycle(tenant = {}, nowMs = Date.now()) {
  const parts = getSaoPauloDateParts(nowMs);
  const rawStart = text(tenant.billingStartCycle, 7);
  const billingStartCycle =
    /^\d{4}-\d{2}$/.test(rawStart) && rawStart >= SALAO_MICHELLY_BILLING_START_CYCLE
      ? rawStart
      : SALAO_MICHELLY_BILLING_START_CYCLE;

  let cursor = billingStartCycle;
  while (cursor < parts.cycleMonth) {
    if (!isCyclePaidInTenant(tenant, cursor)) {
      const { dueDate, graceEndsDate, lockDate } = cycleDatesForMonth(cursor);
      if (parts.isoDate <= graceEndsDate) {
        const graceDaysRemaining = Math.max(1, diffDaysIso(parts.isoDate, lockDate));
        const isLastDay = graceDaysRemaining === 1;
        return {
          cycleMonth: cursor,
          cycleLabel: formatCycleLabel(cursor),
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
            : `Mensalidade vencida (${formatIsoDateBr(dueDate)}) · Prazo extra de ${SALAO_MICHELLY_GRACE_DAYS} dias antes do bloqueio`,
          message: `O vencimento do dia ${formatIsoDateBr(dueDate)} passou. Você tem prazo extra até ${formatIsoDateBr(graceEndsDate)} (restam ${graceDaysRemaining} dia${graceDaysRemaining === 1 ? "" : "s"}) antes do bloqueio automático do painel e do site em ${formatIsoDateBr(lockDate)}. Nenhum dado da agenda é perdido.`
        };
      }
      return {
        cycleMonth: cursor,
        cycleLabel: formatCycleLabel(cursor),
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
        message: `O prazo extra de ${SALAO_MICHELLY_GRACE_DAYS} dias após o vencimento (${formatIsoDateBr(dueDate)}) encerrou. Efetue o pagamento único via Pix automático (Asaas) abaixo para liberar automaticamente o Salão Michelly e o Litoral em Movimento (painéis e sites) em segundos. Nenhum dado foi perdido.`
      };
    }
    cursor = nextCycleMonth(cursor);
  }

  const current = parts.cycleMonth;
  const { dueDate, graceEndsDate, lockDate } = cycleDatesForMonth(current);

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
      daysUntilDue: Math.max(0, SALAO_MICHELLY_BILLING_DAY - parts.day),
      graceDaysRemaining: SALAO_MICHELLY_GRACE_DAYS,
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

  if (parts.day < SALAO_MICHELLY_NOTICE_START_DAY) {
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
      daysUntilDue: SALAO_MICHELLY_BILLING_DAY - parts.day,
      graceDaysRemaining: SALAO_MICHELLY_GRACE_DAYS,
      headline: "",
      message: ""
    };
  }

  if (parts.day >= SALAO_MICHELLY_NOTICE_START_DAY && parts.day < SALAO_MICHELLY_BILLING_DAY) {
    const daysUntilDue = SALAO_MICHELLY_BILLING_DAY - parts.day;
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
      graceDaysRemaining: SALAO_MICHELLY_GRACE_DAYS,
      headline: `Fechamento do mês chegando · Mensalidade vence em ${formatIsoDateBr(dueDate)}`,
      message: `Falta${daysUntilDue === 1 ? "" : "m"} ${daysUntilDue} dia${daysUntilDue === 1 ? "" : "s"} para o fechamento do mês (dia 28). Efetue o pagamento via Pix automático (Asaas) e este aviso some automaticamente assim que o banco confirmar.`
    };
  }

  if (parts.day === SALAO_MICHELLY_BILLING_DAY) {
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
      graceDaysRemaining: SALAO_MICHELLY_GRACE_DAYS,
      headline: `Fechamento do mês · Mensalidade vence hoje (${formatIsoDateBr(dueDate)})`,
      message: "O pagamento mensal vence hoje (dia 28). Conclua via Pix automático (Asaas) abaixo — a confirmação é instantânea e o aviso some automaticamente."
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
        : `Mensalidade vencida (${formatIsoDateBr(dueDate)}) · Prazo extra de ${SALAO_MICHELLY_GRACE_DAYS} dias antes do bloqueio`,
      message: `O vencimento do dia ${formatIsoDateBr(dueDate)} passou. Você tem prazo extra até ${formatIsoDateBr(graceEndsDate)} (restam ${graceDaysRemaining} dia${graceDaysRemaining === 1 ? "" : "s"}) antes do bloqueio automático do painel e do site em ${formatIsoDateBr(lockDate)}. Nenhum dado da agenda é perdido.`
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
    message: `O prazo extra de ${SALAO_MICHELLY_GRACE_DAYS} dias após o vencimento (${formatIsoDateBr(dueDate)}) encerrou. Efetue o pagamento via Pix automático (Asaas) abaixo para liberar o painel e o site de agendamentos imediatamente em segundos. Nenhum dado da agenda foi perdido.`
  };
}

export async function loadOrSeedSalaoMichellyTenant(env) {
  const rest = createFirestoreRest({
    getAccessToken: env.getGoogleAccessToken,
    fetchImpl: typeof env?.fetchFn === "function" ? env.fetchFn : fetch
  });

  const readTx = await rest.begin({ readOnly: true });
  try {
    const snap = await readTx.get(`tenants/${SALAO_MICHELLY_TENANT_ID}`);
    await readTx.rollback();
    if (snap.exists && snap.fields) {
      return snap.fields;
    }
  } catch (e) {
    await readTx.rollback().catch(() => {});
    throw e;
  }

  const seed = {
    name: SALAO_MICHELLY_NAME,
    slug: SALAO_MICHELLY_SLUG,
    ownerEmail: SALAO_MICHELLY_EMAIL,
    status: "active",
    market: "br",
    currency: "BRL",
    timezone: "America/Sao_Paulo",
    planId: SALAO_MICHELLY_PLAN_ID,
    subscriptionStatus: "expired",
    paymentStatus: "pending",
    paymentMethod: "asaas_pix",
    billingDayOfMonth: SALAO_MICHELLY_BILLING_DAY,
    billingStartCycle: SALAO_MICHELLY_BILLING_START_CYCLE,
    asaasPlanId: SALAO_MICHELLY_PLAN_ID,
    asaasExpectedMinor: SALAO_MICHELLY_PRICE_MINOR,
    asaasLastPaidCycle: "",
    asaasPaidCycles: [],
    externalStandalone: true
  };

  const writeTx = await rest.begin();
  try {
    const snap = await writeTx.get(`tenants/${SALAO_MICHELLY_TENANT_ID}`);
    if (snap.exists) {
      await writeTx.rollback();
      return snap.fields || {};
    }
    writeTx.transform(
      `tenants/${SALAO_MICHELLY_TENANT_ID}`,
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
  const nextEndIso = new Date(`${nextMonth}-${String(SALAO_MICHELLY_BILLING_DAY).padStart(2, "0")}T23:59:59.999-03:00`).toISOString();
  const prevCycles = Array.isArray(tenant.asaasPaidCycles)
    ? tenant.asaasPaidCycles.filter((c) => typeof c === "string" && /^\d{4}-\d{2}$/.test(c))
    : [];
  const updatedCycles = Array.from(new Set([...prevCycles, cycleMonth])).sort().slice(-24);
  const paidMinor = Number.isFinite(Number(payment?.value))
    ? Math.round(Number(payment.value) * 100)
    : SALAO_MICHELLY_PRICE_MINOR;
  const nowIso = new Date().toISOString();

  const patch = {
    planId: SALAO_MICHELLY_PLAN_ID,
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
    tx.transform(`tenants/${SALAO_MICHELLY_TENANT_ID}`, patch, ["updatedAt"], { merge: true });
    await tx.commit();
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  }
  return { ...tenant, ...patch };
}

function paymentMatchesCycle(payment, cycleMonth, tenant) {
  if (!payment || !payment.id) return false;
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
    } catch {}
  }
  const lastPayId = text(tenant.asaasLastPaymentId, 80);
  if (lastPayId && !seen.has(lastPayId)) {
    try {
      const single = await asaasRequest(env, `/payments/${encodeURIComponent(lastPayId)}`, { method: "GET" });
      if (single?.id) {
        seen.add(single.id);
        payments.push(single);
      }
    } catch {}
  }
  return payments;
}

async function buildLivePendingPayment(payment, env) {
  const pixQr = await asaasRequest(env, `/payments/${encodeURIComponent(payment.id)}/pixQrCode`, { method: "GET" });
  const amountMinor = Number.isFinite(Number(payment.value))
    ? Math.round(Number(payment.value) * 100)
    : SALAO_MICHELLY_PRICE_MINOR;
  return {
    paymentId: text(payment.id, 80),
    status: text(payment.status, 32) || "PENDING",
    planId: SALAO_MICHELLY_PLAN_ID,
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
  const amountMinor = Number.isSafeInteger(tenant.asaasExpectedMinor) ? tenant.asaasExpectedMinor : SALAO_MICHELLY_PRICE_MINOR;
  return {
    paymentId: text(tenant.asaasLastPaymentId, 80),
    status: "PENDING",
    planId: SALAO_MICHELLY_PLAN_ID,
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

async function syncTenantAndEvaluate(env, nowMs) {
  let tenant = await loadOrSeedSalaoMichellyTenant(env);
  let cycle = evaluateSalaoMichellyCycle(tenant, nowMs);
  const asaasEnabled = isAsaasConfigured(env);
  let pendingPayment = null;

  if (cycle.showNotice && asaasEnabled && (text(tenant.asaasSubscriptionId, 80) || text(tenant.asaasLastPaymentId, 80))) {
    try {
      const payments = await fetchAsaasPaymentsForTenant(tenant, env);
      const matching = payments.filter((p) => paymentMatchesCycle(p, cycle.cycleMonth, tenant));
      const paidPayment = matching.find((p) => PAID_ASAAS_STATUSES.has(String(p.status || "").toUpperCase()));
      if (paidPayment) {
        tenant = await persistCyclePaid(tenant, cycle.cycleMonth, paidPayment, env);
        cycle = evaluateSalaoMichellyCycle(tenant, nowMs);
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

  return { tenant, cycle, asaasEnabled, pendingPayment };
}

export async function getSalaoMichellyPublicStatus(env, { nowMs = Date.now() } = {}) {
  const { cycle } = await syncTenantAndEvaluate(env, nowMs);
  return {
    ok: true,
    tenantId: SALAO_MICHELLY_TENANT_ID,
    locked: Boolean(cycle.locked),
    phase: cycle.phase
  };
}

export async function getSalaoMichellyBillingStatus(env, { nowMs = Date.now() } = {}) {
  const { tenant, cycle, asaasEnabled, pendingPayment } = await syncTenantAndEvaluate(env, nowMs);
  return {
    ok: true,
    tenantId: SALAO_MICHELLY_TENANT_ID,
    tenantName: text(tenant.name, 80) || SALAO_MICHELLY_NAME,
    planId: SALAO_MICHELLY_PLAN_ID,
    planName: SALAO_MICHELLY_PLAN_NAME,
    amountMinor: SALAO_MICHELLY_PRICE_MINOR,
    amountFormatted: formatBrlMinor(SALAO_MICHELLY_PRICE_MINOR),
    billingDay: SALAO_MICHELLY_BILLING_DAY,
    noticeStartDay: SALAO_MICHELLY_NOTICE_START_DAY,
    graceDays: SALAO_MICHELLY_GRACE_DAYS,
    cycle,
    asaas: {
      enabled: asaasEnabled,
      environment: getAsaasEnvironment(env),
      subscriptionId: text(tenant.asaasSubscriptionId, 80),
      hasCpfCnpj: Boolean(text(tenant.asaasCpfCnpj, 20)),
      cpfCnpjMasked: maskCpfCnpj(tenant.asaasCpfCnpj),
      payerName: text(tenant.paymentPayerName, 100) || SALAO_MICHELLY_NAME,
      pendingPayment
    }
  };
}

export async function createSalaoMichellyAsaasCharge(input, env, { nowMs = Date.now() } = {}) {
  if (!isAsaasConfigured(env)) {
    throw fail("failed-precondition", "Integração Asaas Pix ainda não configurada no servidor.", 503);
  }

  let tenant = await loadOrSeedSalaoMichellyTenant(env);
  let cycle = evaluateSalaoMichellyCycle(tenant, nowMs);

  if (cycle.paid || !cycle.showNotice) {
    return {
      ok: true,
      alreadyPaid: true,
      tenantId: SALAO_MICHELLY_TENANT_ID,
      planId: SALAO_MICHELLY_PLAN_ID,
      planName: SALAO_MICHELLY_PLAN_NAME,
      amountMinor: SALAO_MICHELLY_PRICE_MINOR,
      amountFormatted: formatBrlMinor(SALAO_MICHELLY_PRICE_MINOR),
      cycle,
      asaas: {
        enabled: true,
        environment: getAsaasEnvironment(env),
        subscriptionId: text(tenant.asaasSubscriptionId, 80),
        hasCpfCnpj: Boolean(text(tenant.asaasCpfCnpj, 20)),
        cpfCnpjMasked: maskCpfCnpj(tenant.asaasCpfCnpj),
        payerName: text(tenant.paymentPayerName, 100) || SALAO_MICHELLY_NAME,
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

  const customerName = payerNameInput || text(tenant.paymentPayerName, 100) || SALAO_MICHELLY_NAME;
  const externalReference = `bookei:${SALAO_MICHELLY_TENANT_ID}:${SALAO_MICHELLY_PLAN_ID}`;
  const valueBrl = Number((SALAO_MICHELLY_PRICE_MINOR / 100).toFixed(2));
  const parts = getSaoPauloDateParts(nowMs);
  const cycleDueDate = `${cycle.cycleMonth}-${String(SALAO_MICHELLY_BILLING_DAY).padStart(2, "0")}`;

  if (text(tenant.asaasSubscriptionId, 80) || text(tenant.asaasLastPaymentId, 80)) {
    const existingPayments = await fetchAsaasPaymentsForTenant(tenant, env);
    const matching = existingPayments.filter((p) => paymentMatchesCycle(p, cycle.cycleMonth, tenant));
    const paidPayment = matching.find((p) => PAID_ASAAS_STATUSES.has(String(p.status || "").toUpperCase()));
    if (paidPayment) {
      tenant = await persistCyclePaid(tenant, cycle.cycleMonth, paidPayment, env);
      cycle = evaluateSalaoMichellyCycle(tenant, nowMs);
      return {
        ok: true,
        alreadyPaid: true,
        tenantId: SALAO_MICHELLY_TENANT_ID,
        planId: SALAO_MICHELLY_PLAN_ID,
        planName: SALAO_MICHELLY_PLAN_NAME,
        amountMinor: SALAO_MICHELLY_PRICE_MINOR,
        amountFormatted: formatBrlMinor(SALAO_MICHELLY_PRICE_MINOR),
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
        tenantId: SALAO_MICHELLY_TENANT_ID,
        planId: SALAO_MICHELLY_PLAN_ID,
        planName: SALAO_MICHELLY_PLAN_NAME,
        amountMinor: SALAO_MICHELLY_PRICE_MINOR,
        amountFormatted: formatBrlMinor(SALAO_MICHELLY_PRICE_MINOR),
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

  let asaasCustomerId = text(tenant.asaasCustomerId, 80);
  if (!asaasCustomerId) {
    const createdCustomer = await asaasRequest(env, "/customers", {
      method: "POST",
      body: JSON.stringify({
        name: customerName,
        email: SALAO_MICHELLY_EMAIL,
        cpfCnpj,
        mobilePhone: mobilePhoneInput.length >= 10 ? mobilePhoneInput : undefined,
        externalReference: SALAO_MICHELLY_TENANT_ID,
        notificationDisabled: false
      })
    });
    asaasCustomerId = text(createdCustomer?.id, 80);
    if (!asaasCustomerId) throw fail("internal", "Não foi possível criar o cliente no Asaas.", 502);
  }

  let asaasSubscriptionId = text(tenant.asaasSubscriptionId, 80);
  const isCycleDueInPast = parts.isoDate > cycleDueDate;
  const subNextDueDate = isCycleDueInPast
    ? (parts.day <= SALAO_MICHELLY_BILLING_DAY
        ? `${parts.cycleMonth}-${String(SALAO_MICHELLY_BILLING_DAY).padStart(2, "0")}`
        : `${nextCycleMonth(parts.cycleMonth)}-${String(SALAO_MICHELLY_BILLING_DAY).padStart(2, "0")}`)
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
        description: `${SALAO_MICHELLY_NAME} — ${SALAO_MICHELLY_PLAN_NAME} (venc. dia 28)`,
        externalReference
      })
    });
    asaasSubscriptionId = text(createdSub?.id, 80);
    if (!asaasSubscriptionId) throw fail("internal", "Não foi possível criar a assinatura Pix no Asaas.", 502);
  }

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
    targetPayment = await asaasRequest(env, "/payments", {
      method: "POST",
      body: JSON.stringify({
        customer: asaasCustomerId,
        billingType: "PIX",
        value: valueBrl,
        dueDate: parts.isoDate,
        description: `${SALAO_MICHELLY_NAME} — Mensalidade ${cycle.cycleLabel} (venc. ${formatIsoDateBr(cycleDueDate)})`,
        externalReference
      })
    });
  }

  if (!targetPayment?.id) {
    throw fail("internal", "A assinatura foi criada no Asaas, mas a cobrança Pix ainda está sendo gerada. Tente novamente em instantes.", 502);
  }

  const pendingPayment = await buildLivePendingPayment(targetPayment, env);

  const rest = createFirestoreRest({
    getAccessToken: env.getGoogleAccessToken,
    fetchImpl: typeof env?.fetchFn === "function" ? env.fetchFn : fetch
  });
  const writeTx = await rest.begin();
  try {
    writeTx.transform(
      `tenants/${SALAO_MICHELLY_TENANT_ID}`,
      {
        asaasCustomerId,
        asaasSubscriptionId,
        asaasPlanId: SALAO_MICHELLY_PLAN_ID,
        asaasCpfCnpj: cpfCnpj,
        asaasLastPaymentId: pendingPayment.paymentId,
        asaasCurrentCycle: cycle.cycleMonth,
        asaasLastInvoiceUrl: pendingPayment.invoiceUrl,
        asaasLastDueDate: pendingPayment.dueDate,
        asaasPixPayload: pendingPayment.pixPayload,
        asaasPixExpirationDate: pendingPayment.expirationDate,
        asaasExpectedMinor: SALAO_MICHELLY_PRICE_MINOR,
        paymentMethod: "asaas_pix",
        paymentPayerName: customerName,
        billingDayOfMonth: SALAO_MICHELLY_BILLING_DAY
      },
      ["updatedAt"],
      { merge: true }
    );
    writeTx.transform(
      `tenants/${SALAO_MICHELLY_TENANT_ID}/auditLog/${crypto.randomUUID().replace(/-/g, "")}`,
      {
        tenantId: SALAO_MICHELLY_TENANT_ID,
        actorUid: "salao-michelly-owner",
        action: "billing.salao_michelly_asaas_charge_created",
        resourceType: "tenant",
        resourceId: SALAO_MICHELLY_TENANT_ID,
        planId: SALAO_MICHELLY_PLAN_ID,
        cycleMonth: cycle.cycleMonth,
        amountMinor: SALAO_MICHELLY_PRICE_MINOR,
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
    tenantId: SALAO_MICHELLY_TENANT_ID,
    planId: SALAO_MICHELLY_PLAN_ID,
    planName: SALAO_MICHELLY_PLAN_NAME,
    amountMinor: SALAO_MICHELLY_PRICE_MINOR,
    amountFormatted: formatBrlMinor(SALAO_MICHELLY_PRICE_MINOR),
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
