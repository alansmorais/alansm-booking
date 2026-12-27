// Customer-facing flows: booking confirmation, scheduled reminders and the waitlist.
import { createFirestoreRest } from "./firestore-rest.js";
import { evaluateTenantAccess, inferTenantMarket } from "./billing.js";
import { langForMarket } from "./markets.js";
import { buildMessage, formatWhen, normalizeLang, sendEmail, sendWhatsAppTemplate, toWhatsAppNumber } from "./customer-notify.js";
import { buildBookUrl, buildManageUrl } from "./manage-link.js";

const clean = (v, n) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, n) : "");
const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });
const validId = (v) => typeof v === "string" && v.length > 0 && v.length <= 128 && !v.includes("/");
const eq = (field, value) => ({ fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: value } } });
const and = (...filters) => ({ compositeFilter: { op: "AND", filters } });
const range = (field, op, iso) => ({ fieldFilter: { field: { fieldPath: field }, op, value: { timestampValue: iso } } });
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export const REMINDER_HORIZON_HOURS = 49; // max reminderHoursBefore (48) + one cron interval
const MIN_LEAD_MINUTES = 20;

const rest = (env) => createFirestoreRest({ getAccessToken: env.getGoogleAccessToken });
async function readOnly(env, fn) {
  const tx = await rest(env).begin({ readOnly: true });
  try { const out = await fn(tx); await tx.rollback(); return out; } catch (e) { await tx.rollback(); throw e; }
}

export function tenantLang(tenant) {
  if (tenant?.lang) return normalizeLang(tenant.lang);
  return langForMarket(inferTenantMarket(tenant), tenant?.country || "");
}

async function loadNames(tx, tenantId, appt) {
  const [service, pro] = await Promise.all([
    validId(appt.serviceId) ? tx.get(`tenants/${tenantId}/services/${appt.serviceId}`) : { exists: false, fields: {} },
    validId(appt.professionalId) ? tx.get(`tenants/${tenantId}/professionals/${appt.professionalId}`) : { exists: false, fields: {} }
  ]);
  return { service: clean(service.fields?.name || service.fields?.title, 100), pro: clean(pro.fields?.name || pro.fields?.displayName, 100) };
}

async function messageParts(env, tenantId, tenant, appointmentId, appt, names) {
  const market = inferTenantMarket(tenant), lang = tenantLang(tenant);
  const manage = await buildManageUrl(env, market, tenantId, appointmentId);
  return {
    lang, market,
    ctx: {
      client: clean(appt.clientName, 100).split(" ")[0] || "", business: clean(tenant.name, 80),
      service: names.service, pro: names.pro, when: formatWhen(appt.startAt, tenant.timezone, lang),
      manage, book: buildBookUrl(market, clean(tenant.slug, 40))
    }
  };
}

async function deliver(env, kind, { lang, market, ctx }, { email, phone, replyTo = "", whatsapp = false }) {
  const message = buildMessage(kind, lang, ctx);
  const results = [];
  if (email) results.push(await sendEmail(env, { to: email, subject: message.subject, body: message.body, replyTo }));
  if (whatsapp && kind === "reminder") {
    results.push(await sendWhatsAppTemplate(env, {
      to: toWhatsAppNumber(phone, market), lang,
      params: [ctx.client, ctx.business, ctx.when, ctx.manage || ctx.book]
    }));
  }
  return results;
}

/** Sent right after a booking is created (email only; no-op without a client email or provider). */
export async function sendBookingConfirmation(env, tenantId, appointmentId) {
  const loaded = await readOnly(env, async (tx) => {
    const [tenantSnap, apptSnap] = await Promise.all([tx.get(`tenants/${tenantId}`), tx.get(`tenants/${tenantId}/appointments/${appointmentId}`)]);
    if (!tenantSnap.exists || !apptSnap.exists) return null;
    return { tenant: tenantSnap.fields, appt: apptSnap.fields, names: await loadNames(tx, tenantId, apptSnap.fields) };
  });
  if (!loaded || !emailOk(clean(loaded.appt.clientEmail, 254))) return { skipped: "no-email" };
  const parts = await messageParts(env, tenantId, loaded.tenant, appointmentId, loaded.appt, loaded.names);
  return { results: await deliver(env, "confirmation", parts, { email: loaded.appt.clientEmail }) };
}

export async function sendCancellationNotice(env, tenantId, appointmentId) {
  const loaded = await readOnly(env, async (tx) => {
    const [tenantSnap, apptSnap] = await Promise.all([tx.get(`tenants/${tenantId}`), tx.get(`tenants/${tenantId}/appointments/${appointmentId}`)]);
    if (!tenantSnap.exists || !apptSnap.exists) return null;
    return { tenant: tenantSnap.fields, appt: apptSnap.fields, names: await loadNames(tx, tenantId, apptSnap.fields) };
  });
  if (!loaded || !emailOk(clean(loaded.appt.clientEmail, 254))) return { skipped: "no-email" };
  const parts = await messageParts(env, tenantId, loaded.tenant, appointmentId, loaded.appt, loaded.names);
  return { results: await deliver(env, "cancelled", parts, { email: loaded.appt.clientEmail }) };
}

const pathParts = (name) => {
  const m = String(name || "").match(/\/documents\/tenants\/([^/]+)\/appointments\/([^/]+)$/);
  return m ? { tenantId: m[1], appointmentId: m[2] } : null;
};

/** Cron entry point. Safe to run repeatedly: each appointment is claimed transactionally before sending. */
export async function runReminders(env, nowMs = Date.now()) {
  const summary = { scanned: 0, sent: 0, skipped: 0, failed: 0 };
  const from = new Date(nowMs + MIN_LEAD_MINUTES * 60000).toISOString();
  const to = new Date(nowMs + REMINDER_HORIZON_HOURS * 3600000).toISOString();
  const candidates = await readOnly(env, (tx) => tx.query({
    from: [{ collectionId: "appointments", allDescendants: true }],
    where: and(eq("status", "confirmed"), range("startAt", "GREATER_THAN_OR_EQUAL", from), range("startAt", "LESS_THAN_OR_EQUAL", to)),
    limit: 500
  }));
  for (const doc of candidates) {
    const ids = pathParts(doc.name);
    if (!ids || doc.fields?.reminderSentAt) continue;
    summary.scanned++;
    try {
      const claimed = await claimReminder(env, ids.tenantId, ids.appointmentId, nowMs);
      if (!claimed) { summary.skipped++; continue; }
      const parts = await messageParts(env, ids.tenantId, claimed.tenant, ids.appointmentId, claimed.appt, claimed.names);
      const results = await deliver(env, "reminder", parts, {
        email: emailOk(clean(claimed.appt.clientEmail, 254)) ? claimed.appt.clientEmail : "",
        phone: claimed.appt.clientPhone, whatsapp: claimed.tenant.whatsappReminders === true
      });
      if (results.some((r) => r.ok)) summary.sent++; else if (results.every((r) => r.skipped)) summary.skipped++; else summary.failed++;
    } catch (error) {
      summary.failed++;
      console.error("reminder failed", ids.tenantId, ids.appointmentId, error?.message);
    }
  }
  return summary;
}

async function claimReminder(env, tenantId, appointmentId, nowMs) {
  const tx = await rest(env).begin();
  try {
    const [tenantSnap, apptSnap] = await Promise.all([tx.get(`tenants/${tenantId}`), tx.get(`tenants/${tenantId}/appointments/${appointmentId}`)]);
    const tenant = tenantSnap.fields, appt = apptSnap.fields;
    const path = `tenants/${tenantId}/appointments/${appointmentId}`;
    const mark = (value, reason = "") => { tx.set(path, { reminderSentAt: value, ...(reason ? { reminderSkipReason: reason } : {}) }, { merge: true }); };
    if (!tenantSnap.exists || !apptSnap.exists || appt.reminderSentAt || appt.status !== "confirmed") { await tx.rollback(); return null; }
    const startMs = Date.parse(appt.startAt);
    const hours = Math.min(48, Math.max(1, Number(tenant.reminderHoursBefore) || 24));
    if (tenant.status !== "active" || tenant.remindersEnabled === false || !evaluateTenantAccess(tenant, nowMs).allowed) { await tx.rollback(); return null; }
    if (!Number.isFinite(startMs) || startMs - nowMs > hours * 3600000) { await tx.rollback(); return null; }
    const createdMs = Date.parse(appt.createdAt);
    const hasContact = emailOk(clean(appt.clientEmail, 254)) || (tenant.whatsappReminders === true && clean(appt.clientPhone, 40));
    if (!hasContact) { mark("skipped", "no-contact"); await tx.commit(); return null; }
    if (Number.isFinite(createdMs) && createdMs > startMs - hours * 3600000) { mark("skipped", "booked-inside-window"); await tx.commit(); return null; }
    mark(new Date(nowMs).toISOString());
    // Reads must precede writes inside the transaction, so names are loaded before commit via a second read tx.
    await tx.commit();
    const names = await readOnly(env, (rtx) => loadNames(rtx, tenantId, appt));
    return { tenant, appt, names };
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}

// ───────────────────────────── Waitlist ─────────────────────────────

function localDate(iso, timezone) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export async function joinWaitlist(input, env) {
  const slug = clean(input?.slug, 80).toLowerCase(), serviceId = clean(input?.serviceId, 128), professionalId = clean(input?.professionalId, 128);
  const date = input?.date, name = clean(input?.clientName, 100), email = clean(input?.clientEmail, 254).toLowerCase(), phone = clean(input?.clientPhone, 30);
  if (slug.length < 3 || !validId(serviceId) || (professionalId && !validId(professionalId)) || name.length < 2 || !emailOk(email) ||
      (phone && !/^[+0-9() .-]{7,30}$/.test(phone)) || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw fail("invalid-argument", "Waitlist request is incomplete or invalid.");
  }
  const tx = await rest(env).begin();
  try {
    const slugDoc = await tx.get(`tenantSlugs/${slug}`);
    const tenantId = clean(slugDoc.fields?.tenantId, 128);
    if (!slugDoc.exists || !validId(tenantId)) throw fail("not-found", "Business not found.", 404);
    const parent = `tenants/${tenantId}`;
    const [tenantSnap, serviceSnap, existing] = await Promise.all([
      tx.get(parent), tx.get(`${parent}/services/${serviceId}`),
      tx.query({ from: [{ collectionId: "waitlist" }], where: eq("clientEmail", email), limit: 50 }, parent)
    ]);
    const tenant = tenantSnap.fields;
    if (!tenantSnap.exists || tenant.status !== "active" || !evaluateTenantAccess(tenant).allowed) throw fail("not-found", "Business not available.", 404);
    if (!serviceSnap.exists || serviceSnap.fields.status !== "active") throw fail("not-found", "Service not available.", 404);
    const today = localDate(new Date().toISOString(), tenant.timezone), max = localDate(new Date(Date.now() + 60 * 86400000).toISOString(), tenant.timezone);
    if (date < today || date > max) throw fail("invalid-argument", "Choose a date within the next 60 days.");
    const active = existing.filter((d) => d.fields.status === "waiting" && d.fields.date >= today);
    const duplicate = active.find((d) => d.fields.date === date && d.fields.serviceId === serviceId);
    if (duplicate) { await tx.rollback(); return { ok: true, waitlistId: duplicate.id, replayed: true }; }
    if (active.length >= 3) throw fail("resource-exhausted", "Waitlist limit reached for this email.", 429);
    const waitlistId = crypto.randomUUID().replace(/-/g, "");
    tx.transform(`${parent}/waitlist/${waitlistId}`, {
      tenantId, serviceId, professionalId: professionalId || "", date, clientName: name, clientEmail: email, clientPhone: phone,
      lang: normalizeLang(input?.lang || tenantLang(tenant)), status: "waiting"
    }, ["createdAt"]);
    await tx.commit();
    return { ok: true, waitlistId, replayed: false };
  } catch (e) { await tx.rollback(); throw e; }
}

/** Called after a cancellation: offers the freed slot to up to three waiting customers (oldest first). */
export async function notifyWaitlistFreed(env, tenantId, appointmentId) {
  const loaded = await readOnly(env, async (tx) => {
    const [tenantSnap, apptSnap] = await Promise.all([tx.get(`tenants/${tenantId}`), tx.get(`tenants/${tenantId}/appointments/${appointmentId}`)]);
    if (!tenantSnap.exists || !apptSnap.exists) return null;
    const tenant = tenantSnap.fields, appt = apptSnap.fields, date = localDate(appt.startAt, tenant.timezone);
    if (!date || Date.parse(appt.startAt) <= Date.now()) return null;
    const entries = await tx.query({ from: [{ collectionId: "waitlist" }], where: and(eq("date", date), eq("status", "waiting")), limit: 50 }, `tenants/${tenantId}`);
    return { tenant, appt, names: await loadNames(tx, tenantId, appt), entries };
  });
  if (!loaded) return { notified: 0 };
  const eligible = loaded.entries
    .filter((d) => d.fields.serviceId === loaded.appt.serviceId && (!d.fields.professionalId || d.fields.professionalId === loaded.appt.professionalId))
    .sort((a, b) => String(a.fields.createdAt).localeCompare(String(b.fields.createdAt))).slice(0, 3);
  let notified = 0;
  for (const entry of eligible) {
    const claimed = await (async () => {
      const tx = await rest(env).begin();
      try {
        const snap = await tx.get(`tenants/${tenantId}/waitlist/${entry.id}`);
        if (!snap.exists || snap.fields.status !== "waiting") { await tx.rollback(); return false; }
        tx.set(`tenants/${tenantId}/waitlist/${entry.id}`, { status: "notified", notifiedAt: new Date().toISOString() }, { merge: true });
        await tx.commit();
        return true;
      } catch (e) { await tx.rollback(); throw e; }
    })();
    if (!claimed) continue;
    const market = inferTenantMarket(loaded.tenant), lang = normalizeLang(entry.fields.lang || tenantLang(loaded.tenant));
    const parts = {
      lang, market,
      ctx: {
        client: clean(entry.fields.clientName, 100).split(" ")[0], business: clean(loaded.tenant.name, 80), service: loaded.names.service,
        pro: "", when: formatWhen(loaded.appt.startAt, loaded.tenant.timezone, lang), manage: "", book: buildBookUrl(market, clean(loaded.tenant.slug, 40))
      }
    };
    const results = await deliver(env, "waitlist", parts, { email: entry.fields.clientEmail });
    if (results.some((r) => r.ok)) notified++;
  }
  return { notified };
}
