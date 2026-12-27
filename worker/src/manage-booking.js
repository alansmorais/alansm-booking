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

// ── Pre-visit intake & consent form settings ──

const DEFAULT_CONSENT_TEXT = "I confirm the information above is accurate and consent to my appointment and the clinic's cancellation policy.";
const DEFAULT_INTAKE_QUESTIONS = Object.freeze([
  Object.freeze({ id: "q1", label: "Main reason for visit / area of discomfort", required: true }),
  Object.freeze({ id: "q2", label: "Relevant injuries, surgeries, or health conditions", required: false }),
  Object.freeze({ id: "q3", label: "Goals or notes for your practitioner", required: false })
]);

export function normalizeIntakeConfig(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const enabled = src.enabled === true;
  const consentRequired = src.consentRequired !== false;
  const consentText = clean(src.consentText, 600) || DEFAULT_CONSENT_TEXT;
  const rawQuestions = Array.isArray(src.questions) ? src.questions : null;
  let questions;
  if (rawQuestions && rawQuestions.length) {
    questions = rawQuestions.slice(0, 5).flatMap((q, i) => {
      const label = clean(q?.label, 160);
      if (label.length < 2) return [];
      const rawId = typeof q?.id === "string" ? q.id.trim() : "";
      const id = /^[a-zA-Z0-9_-]{1,24}$/.test(rawId) ? rawId : `q${i + 1}`;
      return [{ id, label, required: q?.required === true }];
    });
  } else {
    questions = DEFAULT_INTAKE_QUESTIONS.map((q) => ({ ...q }));
  }
  return { enabled, consentRequired, consentText, questions };
}

export async function getIntakeSettings(claims, input, env) {
  const tenantId = clean(input?.tenantId, 128);
  await verifyUser(claims, env);
  return withTx(env, async (tx) => {
    const { tenant } = await manager(tx, claims.sub, tenantId);
    return { ok: true, intake: normalizeIntakeConfig(tenant.intakeConfig) };
  });
}

export async function saveIntakeSettings(claims, input, env) {
  const tenantId = clean(input?.tenantId, 128);
  if (!validId(tenantId)) throw fail("invalid-argument", "Invalid business.");
  if (typeof input?.enabled !== "boolean") throw fail("invalid-argument", "Invalid intake enabled flag.");
  if (input?.consentRequired !== undefined && typeof input.consentRequired !== "boolean") {
    throw fail("invalid-argument", "Invalid consent required flag.");
  }
  const consentRequired = input?.consentRequired !== false;
  const consentText = clean(input?.consentText, 600);
  if (input.enabled && consentRequired && consentText.length < 10) {
    throw fail("invalid-argument", "Consent text must be at least 10 characters when consent is required.");
  }
  const rawQuestions = input?.questions;
  if (!Array.isArray(rawQuestions) || rawQuestions.length > 5) {
    throw fail("invalid-argument", "Provide between 0 and 5 intake questions.");
  }
  const seenIds = new Set();
  const questions = rawQuestions.map((q, i) => {
    const rawId = typeof q?.id === "string" ? q.id.trim() : `q${i + 1}`;
    const id = /^[a-zA-Z0-9_-]{1,24}$/.test(rawId) ? rawId : `q${i + 1}`;
    const label = clean(q?.label, 160);
    if (label.length < 2) throw fail("invalid-argument", `Question ${i + 1} must be at least 2 characters.`);
    if (seenIds.has(id)) throw fail("invalid-argument", "Duplicate intake question id.");
    seenIds.add(id);
    return { id, label, required: q?.required === true };
  });
  const intakeConfig = {
    enabled: input.enabled,
    consentRequired,
    consentText: consentText || DEFAULT_CONSENT_TEXT,
    questions
  };
  await verifyUser(claims, env);
  return withTx(env, async (tx) => {
    await manager(tx, claims.sub, tenantId);
    tx.transform(`tenants/${tenantId}`, { intakeConfig }, ["updatedAt"], { merge: true });
    tx.transform(`tenants/${tenantId}/auditLog/${auditId()}`, {
      tenantId, actorUid: claims.sub, action: "tenant.intake_settings_updated",
      resourceType: "tenant", resourceId: tenantId
    }, ["createdAt"]);
    return { ok: true, intake: intakeConfig };
  });
}
