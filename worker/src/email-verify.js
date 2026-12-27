// Branded signup email verification via Resend + Identity Toolkit Admin API.
// Eliminates firebaseapp.com sender/links so confirmation emails land cleanly in Primary Inbox.
import { normalizeLang, sendEmail } from "./customer-notify.js";
import { isManageConfigured } from "./manage-link.js";

const PROJECT_ID = "gen-lang-client-0623364466";
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const UID_RE = /^[A-Za-z0-9_-]{4,128}$/;

const enc = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");

function httpError(code, status, message) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

function cleanText(value, max) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

export async function signVerifyToken(env, uid, email, expMs) {
  if (!isManageConfigured(env)) return "";
  const normalizedEmail = String(email || "").trim().toLowerCase();
  return b64url(await hmac(env.MANAGE_LINK_SECRET, `verify.${uid}.${normalizedEmail}.${expMs}`));
}

export async function verifyEmailSig(env, uid, email, expMs, token) {
  if (!isManageConfigured(env) || typeof token !== "string" || token.length < 20 || token.length > 100) return false;
  const expected = await signVerifyToken(env, uid, email, expMs);
  if (!expected || expected.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

function verifyBaseUrl(env, market) {
  const override = cleanText(env?.VERIFY_BASE_URL, 300);
  if (override) return override;
  return market === "pl"
    ? "https://alansmsolutions.com/rezerwacje/verify.html"
    : "https://alansmsolutions.com/bookei/verify.html";
}

async function identityToolkitAdmin(env, endpoint, body) {
  const accessToken = await env.getGoogleAccessToken();
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/${endpoint}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json"
    },
    body: JSON.stringify(body)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw httpError("internal", response.status >= 500 ? 502 : response.status, payload.error?.message || "Failed to verify account.");
  }
  return payload;
}

const EMAIL_COPY = {
  en: {
    subject: "Confirm your Bookei account",
    heading: "Confirm your email address",
    greeting: (name) => (name ? `Hi ${name},` : "Hi,"),
    intro: "Welcome to Bookei! Please confirm your email address to activate your account and open your workspace.",
    cta: "Confirm my email",
    fallbackLabel: "If the button does not work, copy and paste this link into your browser:",
    expiry: "This link expires in 24 hours. If you did not create a Bookei account, you can safely ignore this email.",
    footer: "Bookei · Online Booking"
  },
  pt: {
    subject: "Confirme a sua conta no Bookei",
    heading: "Confirme o seu endereço de e-mail",
    greeting: (name) => (name ? `Olá ${name},` : "Olá,"),
    intro: "Bem-vindo ao Bookei! Confirme o seu e-mail para ativar a sua conta e abrir o seu painel.",
    cta: "Confirmar meu e-mail",
    fallbackLabel: "Se o botão não funcionar, copie e cole este link no seu navegador:",
    expiry: "Este link expira em 24 horas. Se você não criou uma conta no Bookei, pode ignorar este e-mail.",
    footer: "Bookei · Agendamento Online"
  },
  pl: {
    subject: "Potwierdź swoje konto w Bookei",
    heading: "Potwierdź swój adres e-mail",
    greeting: (name) => (name ? `Cześć ${name},` : "Cześć,"),
    intro: "Witamy w Bookei! Potwierdź swój adres e-mail, aby aktywować konto i otworzyć panel.",
    cta: "Potwierdź adres e-mail",
    fallbackLabel: "Jeśli przycisk nie działa, skopiuj i wklej ten link w przeglądarce:",
    expiry: "Ten link wygasa za 24 godziny. Jeśli nie zakładałeś konta w Bookei, zignoruj tę wiadomość.",
    footer: "Bookei · Rezerwacje Online"
  },
  es: {
    subject: "Confirma tu cuenta de Bookei",
    heading: "Confirma tu correo electrónico",
    greeting: (name) => (name ? `Hola ${name},` : "Hola,"),
    intro: "¡Bienvenido a Bookei! Confirma tu correo electrónico para activar tu cuenta y abrir tu panel.",
    cta: "Confirmar mi correo",
    fallbackLabel: "Si el botón no funciona, copia y pega este enlace en tu navegador:",
    expiry: "Este enlace caduca en 24 horas. Si no creaste una cuenta en Bookei, puedes ignorar este correo.",
    footer: "Bookei · Reservas Online"
  },
  no: {
    subject: "Bekreft Bookei-kontoen din",
    heading: "Bekreft e-postadressen din",
    greeting: (name) => (name ? `Hei ${name},` : "Hei,"),
    intro: "Velkommen til Bookei! Bekreft e-postadressen din for å aktivere kontoen og åpne panelet.",
    cta: "Bekreft e-post",
    fallbackLabel: "Hvis knappen ikke virker, kopier og lim inn denne lenken i nettleseren:",
    expiry: "Denne lenken utløper om 24 timer. Hvis du ikke opprettet en Bookei-konto, kan du ignorere denne e-posten.",
    footer: "Bookei · Online Booking"
  }
};

function buildVerificationEmail(lang, { name, verifyUrl }) {
  const l = normalizeLang(lang);
  const c = EMAIL_COPY[l] || EMAIL_COPY.en;
  const safeName = cleanText(name, 80);
  const greeting = c.greeting(safeName);
  const body = `${greeting}\n\n${c.intro}\n\n${c.cta}: ${verifyUrl}\n\n${c.expiry}\n\n${c.footer}`;
  const html = `<!DOCTYPE html>
<html lang="${escapeHtml(l)}">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:24px 12px;background:#f4f6fb;font-family:Inter,Arial,Helvetica,sans-serif;color:#162033;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e3e8f2;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="padding:28px 28px 8px;">
        <div style="font-size:13px;font-weight:800;letter-spacing:0.04em;text-transform:uppercase;color:#4568e8;">Bookei</div>
        <h1 style="margin:12px 0 0;font-size:22px;line-height:1.3;color:#162033;">${escapeHtml(c.heading)}</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:12px 28px 24px;font-size:15px;line-height:1.55;color:#334155;">
        <p style="margin:0 0 12px;">${escapeHtml(greeting)}</p>
        <p style="margin:0 0 22px;">${escapeHtml(c.intro)}</p>
        <table role="presentation" cellspacing="0" cellpadding="0">
          <tr>
            <td style="border-radius:10px;background:#4568e8;">
              <a href="${escapeHtml(verifyUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">${escapeHtml(c.cta)}</a>
            </td>
          </tr>
        </table>
        <p style="margin:22px 0 6px;font-size:12px;color:#64748b;">${escapeHtml(c.fallbackLabel)}</p>
        <p style="margin:0 0 18px;font-size:12px;word-break:break-all;"><a href="${escapeHtml(verifyUrl)}" style="color:#4568e8;">${escapeHtml(verifyUrl)}</a></p>
        <p style="margin:0;font-size:12px;color:#64748b;line-height:1.5;">${escapeHtml(c.expiry)}</p>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 28px;background:#f8f9fc;border-top:1px solid #e6ebf4;font-size:11px;color:#8a94a6;text-align:center;">
        ${escapeHtml(c.footer)}
      </td>
    </tr>
  </table>
</body>
</html>`;
  return { subject: c.subject, body, html };
}

export async function sendVerificationEmail(claims, input = {}, env) {
  const uid = cleanText(claims?.sub, 128);
  const email = cleanText(claims?.email, 254).toLowerCase();
  if (!uid || !email) {
    throw httpError("unauthenticated", 401, "Sign in to request a verification email.");
  }
  if (claims?.email_verified === true) {
    return { ok: true, alreadyVerified: true };
  }
  if (!env?.RESEND_API_KEY || !env?.EMAIL_FROM || !isManageConfigured(env)) {
    return { ok: false, skipped: "not-configured", fallback: true };
  }

  const rawMarket = cleanText(input?.market, 16).toLowerCase();
  const lang = normalizeLang(input?.lang || (rawMarket === "pl" ? "pl" : rawMarket === "br" ? "pt" : "en"));
  const market = rawMarket || (lang === "pl" ? "pl" : lang === "pt" ? "br" : "intl");
  const displayName = cleanText(input?.name || claims?.name, 80);

  const expMs = Date.now() + TOKEN_TTL_MS;
  const token = await signVerifyToken(env, uid, email, expMs);
  const url = new URL(verifyBaseUrl(env, market));
  url.searchParams.set("u", uid);
  url.searchParams.set("e", String(expMs));
  url.searchParams.set("k", token);
  url.searchParams.set("lang", lang);

  const emailContent = buildVerificationEmail(lang, { name: displayName, verifyUrl: url.toString() });
  const sent = await sendEmail(env, { to: email, ...emailContent });
  if (!sent.ok) {
    return { ok: false, error: sent.error || sent.skipped || "email-failed", fallback: true };
  }
  return { ok: true, sent: true };
}

export async function verifyEmailToken(input = {}, env) {
  const uid = cleanText(input?.uid, 128);
  const expMs = Number(input?.exp);
  const token = cleanText(input?.token, 128);
  if (!UID_RE.test(uid) || !Number.isFinite(expMs) || !Number.isInteger(expMs) || !token) {
    throw httpError("invalid-argument", 400, "Invalid verification link.");
  }
  if (!isManageConfigured(env)) {
    throw httpError("failed-precondition", 503, "Verification service is not configured.");
  }
  const now = Date.now();
  if (expMs < now || expMs > now + 7 * 86400_000) {
    throw httpError("failed-precondition", 410, "This verification link has expired. Sign in to request a new one.");
  }

  const lookup = await identityToolkitAdmin(env, "accounts:lookup", { localId: [uid] });
  const user = lookup?.users?.[0];
  if (!user?.email) {
    throw httpError("not-found", 404, "Account not found.");
  }

  const valid = await verifyEmailSig(env, uid, user.email, expMs, token);
  if (!valid) {
    throw httpError("permission-denied", 403, "Invalid verification link.");
  }

  if (user.emailVerified === true) {
    return { ok: true, verified: true, alreadyVerified: true };
  }

  await identityToolkitAdmin(env, "accounts:update", { localId: uid, emailVerified: true });
  return { ok: true, verified: true };
}
