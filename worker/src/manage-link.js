// Stateless self-service links: token = HMAC-SHA256(MANAGE_LINK_SECRET, "<tenantId>.<appointmentId>").
// No token is stored, so it works for every appointment (including staff-created and
// pre-existing ones) and cannot be guessed without the server secret.
import { manageBaseUrl, bookingBaseUrl } from "./customer-notify.js";

const enc = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

export const isManageConfigured = (env) => typeof env?.MANAGE_LINK_SECRET === "string" && env.MANAGE_LINK_SECRET.length >= 16;

export async function signManageToken(env, tenantId, appointmentId) {
  if (!isManageConfigured(env)) return "";
  return b64url(await hmac(env.MANAGE_LINK_SECRET, `${tenantId}.${appointmentId}`));
}

export async function verifyManageToken(env, tenantId, appointmentId, token) {
  if (!isManageConfigured(env) || typeof token !== "string" || token.length < 20 || token.length > 100) return false;
  const expected = await signManageToken(env, tenantId, appointmentId);
  if (expected.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

export async function buildManageUrl(env, market, tenantId, appointmentId) {
  const token = await signManageToken(env, tenantId, appointmentId);
  if (!token) return "";
  const url = new URL(manageBaseUrl(env, market));
  url.searchParams.set("t", tenantId);
  url.searchParams.set("a", appointmentId);
  url.searchParams.set("k", token);
  return url.toString();
}

export function buildBookUrl(market, slug) {
  return slug ? `${bookingBaseUrl(market)}?s=${encodeURIComponent(slug)}` : bookingBaseUrl(market);
}
