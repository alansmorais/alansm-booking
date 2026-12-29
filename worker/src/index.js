import { createTenant, getSession, updateTenantSlug, updateTenantBranding, updateTenantName } from "./onboarding.js";
import { createAppointment } from "./appointments.js";
import { cancelAppointment } from "./cancellations.js";
import { saveScheduleSettings, saveScheduleException, saveScheduleBlock, getScheduleSettings } from "./schedules.js";
import { getTenantCatalog, getAgendaAppointments, getTenantClients, saveTenantClient } from "./tenant-data.js";
import { createMemberInvitation, acceptMemberInvitation, updateMemberAccess, getTenantMembers, saveCatalogItem, updateAppointmentStatus, saveAppointmentNotes } from "./team-catalog.js";
import { getPublicBookingPage, getPublicAvailability, createPublicAppointment } from "./public-booking.js";
import { evaluateTenantAccess, getBillingStatus, reportPixPayment, adminListTenants, adminUpdateSubscription } from "./billing.js";
import { createAsaasPixSubscription, handleAsaasWebhook } from "./asaas.js";
import { createStripeCheckoutSession, createStripePortalSession, handleStripeWebhook } from "./stripe.js";
import { getEspacoAngelicaBillingStatus, createEspacoAngelicaAsaasCharge } from "./espaco-angelica-billing.js";
import { getSalaoMichellyPublicStatus, getSalaoMichellyBillingStatus, createSalaoMichellyAsaasCharge } from "./salao-michelly-billing.js";
import { getJessicaFrancoBillingStatus, createJessicaFrancoAsaasCharge, verifyJessicaFrancoRequest } from "./jessica-franco-billing.js";
import { notifyRegistration } from "./notifications.js";
import { getPublicAppointment, cancelPublicAppointment, getNotificationSettings, saveNotificationSettings, getIntakeSettings, saveIntakeSettings, getTenantWaitlist } from "./manage-booking.js";
import { joinWaitlist, runReminders } from "./customer-flow.js";
import { sendVerificationEmail, verifyEmailToken } from "./email-verify.js";
const PROJECT_ID = "gen-lang-client-0623364466";
const FIREBASE_ISSUER = `https://securetoken.google.com/${PROJECT_ID}`;
const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_API_SCOPES = "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit";

const json = (body, status = 200, extraHeaders = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", ...extraHeaders }
});

function base64UrlToBytes(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodeJwtPart(value) {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(value)));
}

let jwksCache;
let jwksExpiresAt = 0;
export function resetJwksCache() {
  jwksCache = null;
  jwksExpiresAt = 0;
}
async function getFirebaseJwks(forceRefresh = false) {
  if (!forceRefresh && jwksCache && Date.now() < jwksExpiresAt) return jwksCache;
  const response = await fetch(FIREBASE_JWKS_URL);
  if (!response.ok) throw new Error("Não foi possível validar a assinatura do token Firebase.");
  const data = await response.json();
  jwksCache = data.keys || [];
  jwksExpiresAt = Date.now() + 50 * 60 * 1000;
  return jwksCache;
}

function unauthenticated(message) {
  const error = new Error(message);
  error.code = "unauthenticated";
  error.status = 401;
  return error;
}

async function verifyFirebaseIdToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw unauthenticated("Faça login para continuar.");
  let header, claims;
  try {
    header = decodeJwtPart(parts[0]);
    claims = decodeJwtPart(parts[1]);
  } catch {
    throw unauthenticated("Token Firebase inválido.");
  }
  if (!header || header.alg !== "RS256" || !header.kid) throw unauthenticated("Token Firebase inválido.");
  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== PROJECT_ID || claims.iss !== FIREBASE_ISSUER ||
      typeof claims.sub !== "string" || !claims.sub ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      !Number.isFinite(claims.iat) || claims.iat > now + 60 ||
      claims.auth_time > now + 60) {
    throw unauthenticated("Sessão Firebase inválida ou expirada.");
  }
  let jwk = (await getFirebaseJwks()).find((key) => key.kid === header.kid);
  if (!jwk) {
    jwk = (await getFirebaseJwks(true)).find((key) => key.kid === header.kid);
  }
  if (!jwk) throw unauthenticated("Chave de assinatura Firebase desconhecida.");
  let valid = false;
  try {
    const publicKey = await crypto.subtle.importKey(
      "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
    );
    const signed = new TextEncoder().encode(parts[0] + "." + parts[1]);
    const sigBytes = base64UrlToBytes(parts[2]);
    valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, sigBytes, signed);
  } catch {
    throw unauthenticated("Assinatura do token Firebase inválida.");
  }
  if (!valid) throw unauthenticated("Assinatura do token Firebase inválida.");
  return claims;
}

function pemToArrayBuffer(pem) {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  return base64UrlToBytes(body.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")).buffer;
}

let googleAccessToken;
let googleAccessTokenExpiresAt = 0;
async function getGoogleAccessToken(env) {
  if (typeof env?.getGoogleAccessToken === "function" && env.getGoogleAccessToken !== getGoogleAccessToken) {
    return env.getGoogleAccessToken();
  }
  if (googleAccessToken && Date.now() < googleAccessTokenExpiresAt - 60_000) return googleAccessToken;
  if (!env.GOOGLE_SERVICE_ACCOUNT_JSON) throw new Error("Backend ainda não configurado: falta a credencial segura do Google.");
  const account = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (!account.client_email || !account.private_key) throw new Error("Credencial de serviço inválida.");
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value))))
    .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const unsigned = encode({ alg: "RS256", typ: "JWT" }) + "." + encode({
    iss: account.client_email, scope: GOOGLE_API_SCOPES, aud: GOOGLE_TOKEN_URL,
    iat: now, exp: now + 3600
  });
  const privateKey = await crypto.subtle.importKey(
    "pkcs8", pemToArrayBuffer(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(unsigned));
  const jwt = unsigned + "." + btoa(String.fromCharCode(...new Uint8Array(signature)))
    .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt })
  });
  const result = await response.json();
  if (!response.ok || !result.access_token) throw new Error("Não foi possível autenticar o backend no Firestore.");
  googleAccessToken = result.access_token;
  googleAccessTokenExpiresAt = Date.now() + Number(result.expires_in || 3600) * 1000;
  return googleAccessToken;
}

async function firestoreRequest(env, path, init = {}) {
  const accessToken = await getGoogleAccessToken(env);
  const response = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`, {
    ...init,
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json", ...(init.headers || {}) }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error?.message || "Falha ao consultar o banco de dados.");
    error.status = response.status;
    throw error;
  }
  return payload;
}

function isAllowedOrigin(origin, env) {
  if (!origin) return false;
  const configured = (env?.ALLOWED_ORIGINS || "")
    .split(",").map((item) => item.trim()).filter(Boolean);
  const allowed = new Set(configured);
  if (allowed.has(origin)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  return false;
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  return {
    "access-control-allow-origin": isAllowedOrigin(origin, env) ? origin : "null",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "Authorization,Content-Type",
    "vary": "Origin"
  };
}

export default {
  // Cron Trigger (see wrangler.toml): sends appointment reminders. No-op until email/WhatsApp secrets are set.
  async scheduled(event, env, ctx) {
    const apiEnv = { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) };
    ctx.waitUntil(runReminders(apiEnv).then((summary) => console.log("reminders", JSON.stringify(summary))).catch((error) => console.error("reminders failed", error?.message)));
  },
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        ok: true,
        service: "alansm-booking-api",
        stage: "foundation",
        credentialsConfigured: Boolean(env.GOOGLE_SERVICE_ACCOUNT_JSON),
        asaasConfigured: Boolean(env.ASAAS_API_KEY),
        stripeConfigured: Boolean(env.STRIPE_SECRET_KEY),
        emailConfigured: Boolean(env.RESEND_API_KEY && env.EMAIL_FROM),
        whatsappConfigured: Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_TEMPLATE_REMINDER),
        manageLinksConfigured: Boolean(env.MANAGE_LINK_SECRET)
      }, 200, cors);
    }
    if (url.pathname === "/webhooks/asaas") {
      if (request.method !== "POST") {
        return json({ error: { code: "method-not-allowed", message: "Método não permitido." } }, 405);
      }
      try {
        const apiEnv = { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) };
        const result = await handleAsaasWebhook(request, apiEnv, ctx);
        return json(result, 200);
      } catch (error) {
        const status = error.status || (error.code === "unauthenticated" ? 401 : 400);
        return json({ error: { code: error.code || "internal", message: status >= 500 ? "Erro interno." : error.message } }, status);
      }
    }
    if (url.pathname === "/webhooks/stripe") {
      if (request.method !== "POST") {
        return json({ error: { code: "method-not-allowed", message: "Método não permitido." } }, 405);
      }
      try {
        const apiEnv = { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) };
        const result = await handleStripeWebhook(request, apiEnv, ctx);
        return json(result, 200);
      } catch (error) {
        const status = error.status || (error.code === "unauthenticated" ? 401 : error.code === "failed-precondition" ? 503 : 400);
        return json({ error: { code: error.code || "internal", message: status >= 500 ? "Erro interno." : error.message } }, status);
      }
    }
    if (url.pathname === "/geo" && request.method === "GET") {
      const rawCountry = String(request.cf?.country || request.headers.get("CF-IPCountry") || "").trim().toUpperCase();
      const country = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : "";
      return json({ ok: true, country }, 200, { ...cors, "cache-control": "no-store" });
    }
    if (["/api/getPublicBookingPage", "/api/getPublicAvailability", "/api/createPublicAppointment", "/api/getPublicAppointment", "/api/cancelPublicAppointment", "/api/joinWaitlist", "/api/verifyEmailToken"].includes(url.pathname)) {
      if (request.method !== "POST") return json({ error: { code: "method-not-allowed", message: "Método não permitido." } }, 405, cors);
      try {
        const body = await request.json().catch(() => ({}));
        const apiEnv = { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) };
        const result = url.pathname === "/api/getPublicBookingPage"
          ? await getPublicBookingPage(body, apiEnv)
          : url.pathname === "/api/getPublicAvailability"
            ? await getPublicAvailability(body, apiEnv)
            : url.pathname === "/api/createPublicAppointment" ? await createPublicAppointment(body, apiEnv, ctx)
            : url.pathname === "/api/getPublicAppointment" ? await getPublicAppointment(body, apiEnv)
            : url.pathname === "/api/cancelPublicAppointment" ? await cancelPublicAppointment(body, apiEnv, ctx)
            : url.pathname === "/api/verifyEmailToken" ? await verifyEmailToken(body, apiEnv)
            : await joinWaitlist(body, apiEnv);
        return json(result, 200, cors);
      } catch (error) {
        const code = error.code || "internal";
        const status = error.status || (code === "permission-denied" ? 403 : code === "not-found" ? 404 : code === "failed-precondition" ? 412 : code === "invalid-argument" ? 400 : code === "already-exists" ? 409 : code === "resource-exhausted" ? 429 : 500);
        return json({ error: { code, message: status >= 500 ? "Não foi possível concluir a consulta. Tente novamente." : error.message } }, status, cors);
      }
    }
    if (url.pathname === "/api/espaco-angelica/billing-status" || url.pathname === "/api/espaco-angelica/billing-charge") {
      if (request.method !== "POST") {
        return json({ error: { code: "method-not-allowed", message: "Método não permitido." } }, 405, cors);
      }
      try {
        const authorization = request.headers.get("Authorization") || "";
        const match = authorization.match(/^Bearer\s+(.+)$/i);
        if (!match) {
          return json({ error: { code: "unauthenticated", message: "Sessão administrativa ausente." } }, 401, cors);
        }
        const body = await request.json().catch(() => ({}));
        const apiEnv = { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) };
        const result = url.pathname === "/api/espaco-angelica/billing-status"
          ? await getEspacoAngelicaBillingStatus(match[1], apiEnv)
          : await createEspacoAngelicaAsaasCharge(match[1], body, apiEnv, { ctx });
        return json(result, 200, { ...cors, "cache-control": "no-store" });
      } catch (error) {
        const code = error.code || (error.status === 401 ? "unauthenticated" : "internal");
        const status = error.status || (code === "permission-denied" ? 403 : code === "invalid-argument" ? 400 : code === "failed-precondition" ? 503 : 500);
        return json({ error: { code, message: status >= 500 ? "Não foi possível consultar a cobrança no momento." : error.message } }, status, { ...cors, "cache-control": "no-store" });
      }
    }
    if (
      url.pathname === "/api/salao-michelly/public-status" ||
      url.pathname === "/api/salao-michelly/billing-status" ||
      url.pathname === "/api/salao-michelly/billing-charge"
    ) {
      if (request.method !== "POST") {
        return json({ error: { code: "method-not-allowed", message: "Método não permitido." } }, 405, cors);
      }
      try {
        const body = await request.json().catch(() => ({}));
        const apiEnv = { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) };
        const result = url.pathname === "/api/salao-michelly/public-status"
          ? await getSalaoMichellyPublicStatus(apiEnv)
          : url.pathname === "/api/salao-michelly/billing-status"
            ? await getSalaoMichellyBillingStatus(apiEnv)
            : await createSalaoMichellyAsaasCharge(body, apiEnv);
        return json(result, 200, { ...cors, "cache-control": "no-store" });
      } catch (error) {
        const code = error.code || "internal";
        const status = error.status || (code === "invalid-argument" ? 400 : code === "failed-precondition" ? 503 : 500);
        return json({ error: { code, message: status >= 500 ? "Não foi possível consultar a cobrança no momento." : error.message } }, status, { ...cors, "cache-control": "no-store" });
      }
    }
    if (url.pathname === "/api/jessica-franco/billing-status" || url.pathname === "/api/jessica-franco/billing-charge") {
      if (request.method !== "POST") {
        return json({ error: { code: "method-not-allowed", message: "Método não permitido." } }, 405, cors);
      }
      try {
        verifyJessicaFrancoRequest(request, env, isAllowedOrigin);
        const body = await request.json().catch(() => ({}));
        const apiEnv = { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) };
        const result = url.pathname === "/api/jessica-franco/billing-status"
          ? await getJessicaFrancoBillingStatus(apiEnv)
          : await createJessicaFrancoAsaasCharge(body, apiEnv, { ctx });
        return json(result, 200, { ...cors, "cache-control": "no-store" });
      } catch (error) {
        const code = error.code || (error.status === 401 ? "unauthenticated" : "internal");
        const status = error.status || (code === "permission-denied" ? 403 : code === "invalid-argument" ? 400 : code === "failed-precondition" ? 503 : 500);
        return json({ error: { code, message: status >= 500 ? "Não foi possível consultar a cobrança no momento." : error.message } }, status, { ...cors, "cache-control": "no-store" });
      }
    }
    if (url.pathname.startsWith("/api/")) {
      try {
        const authorization = request.headers.get("Authorization") || "";
        const match = authorization.match(/^Bearer\s+(.+)$/i);
        if (!match) return json({ error: { code: "unauthenticated", message: "Faça login para continuar." } }, 401, cors);
        const claims = await verifyFirebaseIdToken(match[1]);
        if (claims.email_verified !== true && url.pathname === "/api/createTenant") {
          return json({ error: { code: "failed-precondition", message: "Confirme o seu e-mail antes de criar uma empresa." } }, 412, cors);
        }
        const authClaims = { ...claims, __idToken: match[1] };
        let result;
        if (request.method !== "POST") return json({ error: { code: "method-not-allowed", message: "Método não permitido." } }, 405, cors);
        const body = await request.json().catch(() => ({}));
        const subscriptionBypassRoutes = new Set([
          "/api/notifyRegistration",
          "/api/sendVerificationEmail",
          "/api/createTenant",
          "/api/getSession",
          "/api/getBillingStatus",
          "/api/reportPixPayment",
          "/api/createAsaasPixSubscription",
          "/api/createStripeCheckoutSession",
          "/api/createStripePortalSession",
          "/api/adminListTenants",
          "/api/adminUpdateSubscription"
        ]);
        if (!subscriptionBypassRoutes.has(url.pathname) && typeof body.tenantId === "string" && body.tenantId.trim() && !body.tenantId.includes("/")) {
          const tenantDoc = await firestoreRequest(env, "tenants/" + encodeURIComponent(body.tenantId.trim())).catch((err) => err.status === 404 ? null : Promise.reject(err));
          if (tenantDoc?.fields) {
            const access = evaluateTenantAccess({
              market: tenantDoc.fields?.market?.stringValue || "",
              currency: tenantDoc.fields?.currency?.stringValue || "",
              timezone: tenantDoc.fields?.timezone?.stringValue || "",
              subscriptionStatus: tenantDoc.fields?.subscriptionStatus?.stringValue || "",
              planId: tenantDoc.fields?.planId?.stringValue || "",
              trialEndsAt: tenantDoc.fields?.trialEndsAt?.stringValue || "",
              subscriptionEndsAt: tenantDoc.fields?.subscriptionEndsAt?.stringValue || "",
              paymentStatus: tenantDoc.fields?.paymentStatus?.stringValue || ""
            });
            if (!access.allowed) {
              return json({ error: {
                code: access.reason || "trial-expired",
                message: access.message
              } }, 402, cors);
            }
          }
        }
        const apiEnv = { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) };
        if (url.pathname === "/api/notifyRegistration") result = await notifyRegistration(authClaims, body, apiEnv, ctx);
        else if (url.pathname === "/api/sendVerificationEmail") result = await sendVerificationEmail(authClaims, body, apiEnv);
        else if (url.pathname === "/api/createTenant") result = await createTenant(authClaims, { ...body, country: body.country || String(request.cf?.country || request.headers.get("CF-IPCountry") || "") }, apiEnv, ctx);
        else if (url.pathname === "/api/updateTenantSlug") result = await updateTenantSlug(authClaims, body, apiEnv);
        else if (url.pathname === "/api/updateTenantBranding") result = await updateTenantBranding(authClaims, body, apiEnv);
        else if (url.pathname === "/api/updateTenantName") result = await updateTenantName(authClaims, body, apiEnv);
        else if (url.pathname === "/api/getSession") result = await getSession(authClaims, apiEnv);
        else if (url.pathname === "/api/getBillingStatus") result = await getBillingStatus(authClaims, body, apiEnv);
        else if (url.pathname === "/api/reportPixPayment") result = await reportPixPayment(authClaims, body, apiEnv, ctx);
        else if (url.pathname === "/api/createAsaasPixSubscription") result = await createAsaasPixSubscription(authClaims, body, apiEnv);
        else if (url.pathname === "/api/createStripeCheckoutSession") result = await createStripeCheckoutSession(authClaims, body, apiEnv);
        else if (url.pathname === "/api/createStripePortalSession") result = await createStripePortalSession(authClaims, body, apiEnv);
        else if (url.pathname === "/api/adminListTenants") result = await adminListTenants(authClaims, apiEnv);
        else if (url.pathname === "/api/adminUpdateSubscription") result = await adminUpdateSubscription(authClaims, body, apiEnv);
        else if (url.pathname === "/api/createAppointment") result = await createAppointment(authClaims, body, {
          ...env,
          getGoogleAccessToken: () => getGoogleAccessToken(env)
        });
        else if (url.pathname === "/api/cancelAppointment") result = await cancelAppointment(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) }, ctx);
        else if (url.pathname === "/api/getNotificationSettings") result = await getNotificationSettings(authClaims, body, apiEnv);
        else if (url.pathname === "/api/saveNotificationSettings") result = await saveNotificationSettings(authClaims, body, apiEnv);
        else if (url.pathname === "/api/getIntakeSettings") result = await getIntakeSettings(authClaims, body, apiEnv);
        else if (url.pathname === "/api/saveIntakeSettings") result = await saveIntakeSettings(authClaims, body, apiEnv);
        else if (url.pathname === "/api/saveAppointmentNotes") result = await saveAppointmentNotes(authClaims, body, apiEnv);
        else if (url.pathname === "/api/getTenantWaitlist") result = await getTenantWaitlist(authClaims, body, apiEnv);
        else if (url.pathname === "/api/saveScheduleSettings") result = await saveScheduleSettings(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/saveScheduleException") result = await saveScheduleException(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/saveScheduleBlock") result = await saveScheduleBlock(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/getScheduleSettings") result = await getScheduleSettings(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/getTenantCatalog") result = await getTenantCatalog(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/getAgendaAppointments") result = await getAgendaAppointments(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/getTenantClients") result = await getTenantClients(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/saveTenantClient") result = await saveTenantClient(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/createMemberInvitation") result = await createMemberInvitation(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/acceptMemberInvitation") result = await acceptMemberInvitation(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/updateMemberAccess") result = await updateMemberAccess(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/getTenantMembers") result = await getTenantMembers(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/saveCatalogItem") result = await saveCatalogItem(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else if (url.pathname === "/api/updateAppointmentStatus") result = await updateAppointmentStatus(authClaims, body, { ...env, getGoogleAccessToken: () => getGoogleAccessToken(env) });
        else return json({ error: { code: "not-implemented", message: "Esta operação ainda está em migração. Nenhum dado foi alterado." } }, 501, cors);
        return json(result, 200, cors);
      } catch (error) {
        const code = error.code || (error.status === 401 ? "unauthenticated" : "internal");
        const status = error.status || (
          code === "unauthenticated" ? 401 :
          code === "permission-denied" ? 403 :
          code === "not-found" ? 404 :
          code === "already-exists" ? 409 :
          code === "failed-precondition" ? 412 :
          code === "resource-exhausted" ? 429 :
          code === "invalid-argument" ? 400 : 500
        );
        const message = status >= 500 ? "Não foi possível concluir a operação. Tente novamente." : (error.message || "Não foi possível concluir a operação.");
        return json({ error: { code, message } }, status, cors);
      }
    }
    return json({ error: { code: "not-found", message: "Rota não encontrada." } }, 404, cors);
  }
};
