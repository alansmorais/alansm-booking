// Customer-facing notifications (email via Resend, WhatsApp via Meta Cloud API).
// Every sender is a no-op ("skipped") until its secrets are configured, so deploying this
// code never sends anything by itself.
//
// Secrets / vars (wrangler secret put …):
//   RESEND_API_KEY, EMAIL_FROM                         → email
//   WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID,
//   WHATSAPP_TEMPLATE_REMINDER                         → WhatsApp (template message)
//   MANAGE_LINK_SECRET                                 → signs self-service cancel links
//   MANAGE_BASE_URL (optional)                         → overrides the manage page URL

const LOCALES = { pt: "pt-BR", pl: "pl-PL", en: "en-GB", es: "es-ES", no: "nb-NO" };
const WA_LANG = { pt: "pt_BR", pl: "pl", en: "en", es: "es", no: "nb" };
export const SUPPORTED_LANGS = Object.freeze(Object.keys(LOCALES));

const text = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

export function normalizeLang(lang) {
  const l = text(lang, 8).toLowerCase().slice(0, 2);
  return SUPPORTED_LANGS.includes(l) ? l : "en";
}

export function formatWhen(iso, timezone, lang) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(LOCALES[normalizeLang(lang)], { timeZone: timezone || "UTC", dateStyle: "full", timeStyle: "short" }).format(d);
  } catch {
    return d.toISOString();
  }
}

const COPY = {
  pt: {
    confirmation: (c) => ({ subject: `Reserva confirmada · ${c.business}`, body: `Olá ${c.client}, a sua reserva está confirmada.\n\n${c.service}${c.pro ? ` com ${c.pro}` : ""}\n${c.when}\n${c.business}\n${c.manage ? `\nPrecisa cancelar? ${c.manage}\n` : ""}` }),
    reminder: (c) => ({ subject: `Lembrete: ${c.service} · ${c.when}`, body: `Olá ${c.client}, lembrete da sua reserva em ${c.business}.\n\n${c.service}${c.pro ? ` com ${c.pro}` : ""}\n${c.when}\n${c.manage ? `\nNão pode comparecer? Cancele aqui para liberar o horário: ${c.manage}\n` : ""}` }),
    waitlist: (c) => ({ subject: `Abriu um horário em ${c.business}`, body: `Olá ${c.client}, abriu um horário para ${c.service} em ${c.when}.\nReserve antes que outra pessoa o faça: ${c.book}\n` }),
    cancelled: (c) => ({ subject: `Reserva cancelada · ${c.business}`, body: `Olá ${c.client}, a sua reserva de ${c.service} em ${c.when} foi cancelada.\nPara marcar outro horário: ${c.book}\n` })
  },
  pl: {
    confirmation: (c) => ({ subject: `Rezerwacja potwierdzona · ${c.business}`, body: `Cześć ${c.client}, Twoja rezerwacja jest potwierdzona.\n\n${c.service}${c.pro ? ` – ${c.pro}` : ""}\n${c.when}\n${c.business}\n${c.manage ? `\nChcesz odwołać? ${c.manage}\n` : ""}` }),
    reminder: (c) => ({ subject: `Przypomnienie: ${c.service} · ${c.when}`, body: `Cześć ${c.client}, przypominamy o rezerwacji w ${c.business}.\n\n${c.service}${c.pro ? ` – ${c.pro}` : ""}\n${c.when}\n${c.manage ? `\nNie możesz przyjść? Odwołaj tutaj, aby zwolnić termin: ${c.manage}\n` : ""}` }),
    waitlist: (c) => ({ subject: `Zwolnił się termin w ${c.business}`, body: `Cześć ${c.client}, zwolnił się termin na ${c.service}: ${c.when}.\nZarezerwuj, zanim zrobi to ktoś inny: ${c.book}\n` }),
    cancelled: (c) => ({ subject: `Rezerwacja odwołana · ${c.business}`, body: `Cześć ${c.client}, Twoja rezerwacja (${c.service}, ${c.when}) została odwołana.\nNowy termin: ${c.book}\n` })
  },
  en: {
    confirmation: (c) => ({ subject: `Booking confirmed · ${c.business}`, body: `Hi ${c.client}, your booking is confirmed.\n\n${c.service}${c.pro ? ` with ${c.pro}` : ""}\n${c.when}\n${c.business}\n${c.manage ? `\nNeed to cancel? ${c.manage}\n` : ""}` }),
    reminder: (c) => ({ subject: `Reminder: ${c.service} · ${c.when}`, body: `Hi ${c.client}, a reminder of your booking at ${c.business}.\n\n${c.service}${c.pro ? ` with ${c.pro}` : ""}\n${c.when}\n${c.manage ? `\nCan't make it? Cancel here so someone else can have the slot: ${c.manage}\n` : ""}` }),
    waitlist: (c) => ({ subject: `A slot opened up at ${c.business}`, body: `Hi ${c.client}, a slot opened up for ${c.service} on ${c.when}.\nBook it before someone else does: ${c.book}\n` }),
    cancelled: (c) => ({ subject: `Booking cancelled · ${c.business}`, body: `Hi ${c.client}, your booking for ${c.service} on ${c.when} has been cancelled.\nTo book another time: ${c.book}\n` })
  },
  es: {
    confirmation: (c) => ({ subject: `Reserva confirmada · ${c.business}`, body: `Hola ${c.client}, tu reserva está confirmada.\n\n${c.service}${c.pro ? ` con ${c.pro}` : ""}\n${c.when}\n${c.business}\n${c.manage ? `\n¿Necesitas cancelar? ${c.manage}\n` : ""}` }),
    reminder: (c) => ({ subject: `Recordatorio: ${c.service} · ${c.when}`, body: `Hola ${c.client}, te recordamos tu reserva en ${c.business}.\n\n${c.service}${c.pro ? ` con ${c.pro}` : ""}\n${c.when}\n${c.manage ? `\n¿No puedes venir? Cancela aquí para liberar el horario: ${c.manage}\n` : ""}` }),
    waitlist: (c) => ({ subject: `Se liberó un horario en ${c.business}`, body: `Hola ${c.client}, se liberó un horario para ${c.service} el ${c.when}.\nReserva antes de que lo haga otra persona: ${c.book}\n` }),
    cancelled: (c) => ({ subject: `Reserva cancelada · ${c.business}`, body: `Hola ${c.client}, tu reserva de ${c.service} el ${c.when} fue cancelada.\nPara reservar otro horario: ${c.book}\n` })
  },
  no: {
    confirmation: (c) => ({ subject: `Time bekreftet · ${c.business}`, body: `Hei ${c.client}, timen din er bekreftet.\n\n${c.service}${c.pro ? ` hos ${c.pro}` : ""}\n${c.when}\n${c.business}\n${c.manage ? `\nMå du avbestille? ${c.manage}\n` : ""}` }),
    reminder: (c) => ({ subject: `Påminnelse: ${c.service} · ${c.when}`, body: `Hei ${c.client}, en påminnelse om timen din hos ${c.business}.\n\n${c.service}${c.pro ? ` hos ${c.pro}` : ""}\n${c.when}\n${c.manage ? `\nKan du ikke komme? Avbestill her så andre kan ta timen: ${c.manage}\n` : ""}` }),
    waitlist: (c) => ({ subject: `En time ble ledig hos ${c.business}`, body: `Hei ${c.client}, det ble ledig en time for ${c.service} ${c.when}.\nBook før noen andre gjør det: ${c.book}\n` }),
    cancelled: (c) => ({ subject: `Time avbestilt · ${c.business}`, body: `Hei ${c.client}, timen din (${c.service}, ${c.when}) er avbestilt.\nBook ny time: ${c.book}\n` })
  }
};

export function buildMessage(kind, lang, ctx) {
  const l = normalizeLang(lang);
  const fn = COPY[l]?.[kind];
  if (!fn) throw new Error(`Unknown message kind: ${kind}`);
  return fn(ctx);
}

/** Digits-only international number for WhatsApp, or "" when it cannot be determined safely. */
export function toWhatsAppNumber(phone, market) {
  const raw = text(phone, 40);
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? digits : "";
  if (raw.startsWith("00")) return digits.length >= 10 && digits.length <= 17 ? digits.slice(2) : "";
  const cc = market === "br" ? "55" : market === "pl" ? "48" : "";
  if (!cc) return "";
  const local = digits.replace(/^0+/, "");
  if (local.startsWith(cc) && local.length >= cc.length + 8) return local;
  return local.length >= 8 && local.length <= 11 ? cc + local : "";
}

export async function sendEmail(env, { to, subject, body, html = "", replyTo = "" }) {
  if (!env?.RESEND_API_KEY || !env?.EMAIL_FROM) return { ok: false, skipped: "email-not-configured" };
  const address = text(to, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return { ok: false, skipped: "invalid-recipient" };
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: env.EMAIL_FROM, to: [address], subject, text: body,
        ...(typeof html === "string" && html.trim() ? { html } : {}),
        ...(replyTo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(replyTo) ? { reply_to: replyTo } : {})
      })
    });
    return response.ok ? { ok: true } : { ok: false, error: `email-http-${response.status}` };
  } catch {
    return { ok: false, error: "email-network" };
  }
}

export async function sendWhatsAppTemplate(env, { to, lang, params }) {
  if (!env?.WHATSAPP_TOKEN || !env?.WHATSAPP_PHONE_NUMBER_ID || !env?.WHATSAPP_TEMPLATE_REMINDER) return { ok: false, skipped: "whatsapp-not-configured" };
  if (!to) return { ok: false, skipped: "no-whatsapp-number" };
  try {
    const response = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(env.WHATSAPP_PHONE_NUMBER_ID)}/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp", to, type: "template",
        template: {
          name: env.WHATSAPP_TEMPLATE_REMINDER,
          language: { code: WA_LANG[normalizeLang(lang)] },
          components: [{ type: "body", parameters: params.map((p) => ({ type: "text", text: text(String(p ?? ""), 400) || "-" })) }]
        }
      })
    });
    return response.ok ? { ok: true } : { ok: false, error: `whatsapp-http-${response.status}` };
  } catch {
    return { ok: false, error: "whatsapp-network" };
  }
}

/** Base URL of the public self-service page for a tenant market. */
export function manageBaseUrl(env, market) {
  const override = text(env?.MANAGE_BASE_URL, 300);
  if (override) return override;
  return market === "pl" ? "https://alansmsolutions.com/rezerwacje/manage.html" : "https://alansmsolutions.com/bookei/manage.html";
}
export function bookingBaseUrl(market) {
  return market === "pl" ? "https://alansmsolutions.com/rezerwacje/" : "https://alansmsolutions.com/bookei/";
}
