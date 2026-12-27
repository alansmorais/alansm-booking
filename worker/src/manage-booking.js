// Customer self-service (signed link) and owner-facing notification settings.
import { createFirestoreRest } from "./firestore-rest.js";
import { inferTenantMarket } from "./billing.js";
import { verifyManageToken, isManageConfigured, buildBookUrl } from "./manage-link.js";
import { notifyWaitlistFreed, sendCancellationNotice, tenantLang } from "./customer-flow.js";
import { normalizeLang, SUPPORTED_LANGS } from "./customer-notify.js";
import { verifyUser, manager, reader, withTx } from "./team-catalog.js";

const clean = (v, n) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, n) : "");
const fail = (code, message, status = 400) => Object.assign(new Error(message), { code, status });
const validId = (v) => typeof v === "string" && v.length > 0 && v.length <= 128 && !v.includes("/");
const auditId = () => crypto.randomUUID().replace(/-/g, "");
const ACTIVE = new Set(["pending", "booked", "confirmed"]);

function assertManageInput(input, env) {
  const tenantId = clean(input?.tenantId, 128), appointmentId = clean(input?.appointmentId, 128), token = clean(input?.token, 100);
  if (!validId(tenantId) || !validId(appointmentId) || !token) throw fail("invalid-argument", "Invalid link.");
  if (!isManageConfigured(env)) throw fail("failed-precondition", "Self-service links are not enabled.", 503);
  return { tenantId, appointmentId, token };
}

async function loadForManage(env, tenantId, appointmentId, tx) {
  const [tenantSnap, apptSnap] = await Promise.all([tx.get(`tenants/${tenantId}`), tx.get(`tenants/${tenantId}/appointments/${appointmentId}`)]);
  if (!tenantSnap.exists || !apptSnap.exists || apptSnap.fields.tenantId !== tenantId) throw fail("not-found", "Booking not found.", 404);
  return { tenant: tenantSnap.fields, appt: apptSnap.fields };
}

function cancelState(tenant, appt, nowMs = Date.now()) {
  const startMs = Date.parse(appt.startAt);
  const cutoffHours = Math.min(168, Math.max(0, Number(tenant.cancellationCutoffHours) || 0));
  if (appt.status === "cancelled") return { canCancel: false, reason: "already-cancelled", cutoffHours };
  if (!ACTIVE.has(appt.status)) return { canCancel: false, reason: "not-active", cutoffHours };
  if (!Number.isFinite(startMs) || startMs <= nowMs) return { canCancel: false, reason: "in-the-past", cutoffHours };
  if (startMs - nowMs < cutoffHours * 3600000) return { canCancel: false, reason: "too-late", cutoffHours };
  return { canCancel: true, reason: "", cutoffHours };
}

export async function getPublicAppointment(input, env) {
  const { tenantId, appointmentId, token } = assertManageInput(input, env);
  if (!(await verifyManageToken(env, tenantId, appointmentId, token))) throw fail("permission-denied", "Invalid or expired link.", 403);
  const tx = await createFirestoreRest({ getAccessToken: env.getGoogleAccessToken }).begin({ readOnly: true });
  try {
    const { tenant, appt } = await loadForManage(env, tenantId, appointmentId, tx);
    const [service, pro] = await Promise.all([
      validId(appt.serviceId) ? tx.get(`tenants/${tenantId}/services/${appt.serviceId}`) : { fields: {} },
      validId(appt.professionalId) ? tx.get(`tenants/${tenantId}/professionals/${appt.professionalId}`) : { fields: {} }
    ]);
    await tx.rollback();
    const market = inferTenantMarket(tenant);
    return {
      ok: true,
      appointment: { status: clean(appt.status, 20), startAtMs: Date.parse(appt.startAt) || null, endAtMs: Date.parse(appt.endAt) || null,
        service: clean(service.fields?.name, 100), professional: clean(pro.fields?.name, 100) },
      business: { name: clean(tenant.name, 80), slug: clean(tenant.slug, 40), timezone: clean(tenant.timezone, 80), market, lang: tenantLang(tenant), bookUrl: buildBookUrl(market, clean(tenant.slug, 40)) },
      ...cancelState(tenant, appt)
    };
  } catch (e) { await tx.rollback(); throw e; }
}

export async function cancelPublicAppointment(input, env, ctx) {
  const { tenantId, appointmentId, token } = assertManageInput(input, env);
  if (!(await verifyManageToken(env, tenantId, appointmentId, token))) throw fail("permission-denied", "Invalid or expired link.", 403);
  const tx = await createFirestoreRest({ getAccessToken: env.getGoogleAccessToken }).begin();
  try {
    const { tenant, appt } = await loadForManage(env, tenantId, appointmentId, tx);
    if (appt.status === "cancelled") { await tx.rollback(); return { ok: true, status: "cancelled", alreadyCancelled: true }; }
    const state = cancelState(tenant, appt);
    if (!state.canCancel) throw fail("failed-precondition", state.reason === "too-late"
      ? `This booking can only be cancelled up to ${state.cutoffHours}h before it starts. Please contact the business.`
      : "This booking can no longer be cancelled.", 412);
    tx.transform(`tenants/${tenantId}/appointments/${appointmentId}`, { status: "cancelled", cancelledBy: "customer", cancellationReason: "customer self-service" }, ["updatedAt", "cancelledAt"], { merge: true });
    tx.transform(`tenants/${tenantId}/auditLog/${auditId()}`, { tenantId, actorUid: "customer", action: "appointment.cancelled_by_customer", resourceType: "appointment", resourceId: appointmentId }, ["createdAt"]);
    await tx.commit();
  } catch (e) { await tx.rollback(); throw e; }
  const followUp = (async () => {
    await notifyWaitlistFreed(env, tenantId, appointmentId).catch((e) => console.error("waitlist notify failed", e?.message));
    await sendCancellationNotice(env, tenantId, appointmentId).catch((e) => console.error("cancel notice failed", e?.message));
  })();
  if (ctx?.waitUntil) ctx.waitUntil(followUp); else await followUp;
  return { ok: true, status: "cancelled", alreadyCancelled: false };
}

// ── Owner/admin notification settings ──

export async function getTenantWaitlist(claims, input, env) {
  const tenantId = clean(input?.tenantId, 128);
  await verifyUser(claims, env);
  return withTx(env, async (tx) => {
    await reader(tx, claims.sub, tenantId);
    const docs = await tx.query({ from: [{ collectionId: "waitlist" }], where: { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: { stringValue: "waiting" } } }, limit: 200 }, `tenants/${tenantId}`);
    return {
      ok: true,
      entries: docs.map((d) => ({ id: d.id, date: clean(d.fields.date, 10), serviceId: clean(d.fields.serviceId, 128), professionalId: clean(d.fields.professionalId, 128),
        clientName: clean(d.fields.clientName, 100), clientEmail: clean(d.fields.clientEmail, 254), clientPhone: clean(d.fields.clientPhone, 30) }))
        .sort((a, b) => a.date.localeCompare(b.date))
    };
  });
}

export async function getNotificationSettings(claims, input, env) {
  const tenantId = clean(input?.tenantId, 128);
  await verifyUser(claims, env);
  return withTx(env, async (tx) => {
    const { tenant } = await manager(tx, claims.sub, tenantId);
    return { ok: true, settings: settingsView(tenant), emailConfigured: Boolean(env.RESEND_API_KEY && env.EMAIL_FROM), linksConfigured: isManageConfigured(env) };
  });
}

const settingsView = (tenant) => ({
  remindersEnabled: tenant.remindersEnabled !== false,
  reminderHoursBefore: Math.min(48, Math.max(1, Number(tenant.reminderHoursBefore) || 24)),
  cancellationCutoffHours: Math.min(168, Math.max(0, Number(tenant.cancellationCutoffHours) || 0)),
  whatsappReminders: tenant.whatsappReminders === true,
  language: tenantLang(tenant)
});

export async function saveNotificationSettings(claims, input, env) {
  const tenantId = clean(input?.tenantId, 128);
  if (!validId(tenantId)) throw fail("invalid-argument", "Invalid business.");
  const patch = {};
  if (input?.remindersEnabled !== undefined) { if (typeof input.remindersEnabled !== "boolean") throw fail("invalid-argument", "Invalid reminder setting."); patch.remindersEnabled = input.remindersEnabled; }
  if (input?.whatsappReminders !== undefined) { if (typeof input.whatsappReminders !== "boolean") throw fail("invalid-argument", "Invalid WhatsApp setting."); patch.whatsappReminders = input.whatsappReminders; }
  if (input?.reminderHoursBefore !== undefined) { if (!Number.isInteger(input.reminderHoursBefore) || input.reminderHoursBefore < 1 || input.reminderHoursBefore > 48) throw fail("invalid-argument", "Reminder time must be 1–48 hours."); patch.reminderHoursBefore = input.reminderHoursBefore; }
  if (input?.cancellationCutoffHours !== undefined) { if (!Number.isInteger(input.cancellationCutoffHours) || input.cancellationCutoffHours < 0 || input.cancellationCutoffHours > 168) throw fail("invalid-argument", "Cancellation window must be 0–168 hours."); patch.cancellationCutoffHours = input.cancellationCutoffHours; }
  if (input?.language !== undefined) { const l = clean(input.language, 4).toLowerCase(); if (!SUPPORTED_LANGS.includes(l)) throw fail("invalid-argument", "Unsupported language."); patch.lang = normalizeLang(l); }
  if (!Object.keys(patch).length) throw fail("invalid-argument", "Nothing to update.");
  await verifyUser(claims, env);
  return withTx(env, async (tx) => {
    const { tenant } = await manager(tx, claims.sub, tenantId);
    tx.transform(`tenants/${tenantId}`, patch, ["updatedAt"], { merge: true });
    tx.transform(`tenants/${tenantId}/auditLog/${auditId()}`, { tenantId, actorUid: claims.sub, action: "tenant.notification_settings_updated", resourceType: "tenant", resourceId: tenantId }, ["createdAt"]);
    return { ok: true, settings: settingsView({ ...tenant, ...patch }) };
  });
}
