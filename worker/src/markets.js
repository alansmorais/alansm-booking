// Country → default market / timezone / currency / message language.
// "market" decides which billing rails are offered:
//   br   → Pix (Asaas) + Stripe
//   pl   → BLIK + Stripe
//   intl → Stripe only (card, plus BLIK for PLN when enabled)
// Multi-timezone countries (US, CA, AU, MX, BR, …) get their most populated zone;
// the browser-reported timezone always wins when it is valid.

const ROWS = [
  // code, market, timezone, currency, lang
  ["BR", "br", "America/Sao_Paulo", "BRL", "pt"],
  ["PL", "pl", "Europe/Warsaw", "PLN", "pl"],
  ["NO", "intl", "Europe/Oslo", "NOK", "no"],
  ["PT", "intl", "Europe/Lisbon", "EUR", "pt"],
  ["GB", "intl", "Europe/London", "GBP", "en"],
  ["IE", "intl", "Europe/Dublin", "EUR", "en"],
  ["US", "intl", "America/New_York", "USD", "en"],
  ["CA", "intl", "America/Toronto", "CAD", "en"],
  ["AU", "intl", "Australia/Sydney", "AUD", "en"],
  ["NZ", "intl", "Pacific/Auckland", "NZD", "en"],
  ["ZA", "intl", "Africa/Johannesburg", "ZAR", "en"],
  ["AE", "intl", "Asia/Dubai", "AED", "en"],
  ["SA", "intl", "Asia/Riyadh", "SAR", "en"],
  ["QA", "intl", "Asia/Qatar", "QAR", "en"],
  ["KW", "intl", "Asia/Kuwait", "KWD", "en"],
  ["IN", "intl", "Asia/Kolkata", "INR", "en"],
  ["SG", "intl", "Asia/Singapore", "SGD", "en"],
  ["HK", "intl", "Asia/Hong_Kong", "HKD", "en"],
  ["DE", "intl", "Europe/Berlin", "EUR", "en"],
  ["FR", "intl", "Europe/Paris", "EUR", "en"],
  ["NL", "intl", "Europe/Amsterdam", "EUR", "en"],
  ["BE", "intl", "Europe/Brussels", "EUR", "en"],
  ["AT", "intl", "Europe/Vienna", "EUR", "en"],
  ["IT", "intl", "Europe/Rome", "EUR", "en"],
  ["FI", "intl", "Europe/Helsinki", "EUR", "en"],
  ["GR", "intl", "Europe/Athens", "EUR", "en"],
  ["ES", "intl", "Europe/Madrid", "EUR", "es"],
  ["SE", "intl", "Europe/Stockholm", "SEK", "en"],
  ["DK", "intl", "Europe/Copenhagen", "DKK", "en"],
  ["CH", "intl", "Europe/Zurich", "CHF", "en"],
  ["CZ", "intl", "Europe/Prague", "CZK", "en"],
  ["MX", "intl", "America/Mexico_City", "MXN", "es"],
  ["AR", "intl", "America/Argentina/Buenos_Aires", "ARS", "es"],
  ["CL", "intl", "America/Santiago", "CLP", "es"],
  ["CO", "intl", "America/Bogota", "COP", "es"],
  ["PE", "intl", "America/Lima", "PEN", "es"],
  ["UY", "intl", "America/Montevideo", "UYU", "es"]
];

export const COUNTRY_DEFAULTS = Object.freeze(Object.fromEntries(
  ROWS.map(([code, market, timezone, currency, lang]) => [code, Object.freeze({ country: code, market, timezone, currency, lang })])
));

// Currencies for which Bookei has a Stripe price list (see stripe.js catalog).
export const STRIPE_BILLING_CURRENCIES = Object.freeze(["BRL", "PLN", "NOK", "EUR", "USD", "GBP", "AUD", "CAD", "AED"]);

const BRAZIL_TZ = /^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Belem|Manaus|Cuiaba|Campo_Grande|Porto_Velho|Rio_Branco|Boa_Vista|Araguaina|Maceio|Noronha|Santarem|Eirunepe)$/;

export function normalizeCountry(value) {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return /^[A-Z]{2}$/.test(code) ? code : "";
}

export function isValidTimezone(tz) {
  if (typeof tz !== "string" || !tz || tz.length > 80) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

// Currency Stripe should bill in for a given tenant (local currency when we have a price list, else USD).
export function billingCurrencyFor(currency) {
  const cur = typeof currency === "string" ? currency.trim().toUpperCase() : "";
  return STRIPE_BILLING_CURRENCIES.includes(cur) ? cur : "USD";
}

export function langForMarket(market, country = "") {
  if (market === "br") return "pt";
  if (market === "pl") return "pl";
  return COUNTRY_DEFAULTS[normalizeCountry(country)]?.lang || "en";
}

/**
 * Decide market/timezone/currency/lang for a new tenant.
 * Explicit, valid client input wins over country defaults. With neither explicit input nor a
 * known country the legacy default (Brazil) is preserved so existing clients keep working.
 */
export function resolveTenantRegion({ country = "", market = "", timezone = "", currency = "" } = {}) {
  const code = normalizeCountry(country);
  const base = COUNTRY_DEFAULTS[code];
  const explicitMarket = String(market || "").trim().toLowerCase();
  const tz = typeof timezone === "string" ? timezone.trim() : "";
  const cur = typeof currency === "string" ? currency.trim().toUpperCase() : "";

  const polishSignals = explicitMarket === "pl" || cur === "PLN" || tz === "Europe/Warsaw";
  let resolvedMarket;
  if (["br", "pl", "intl"].includes(explicitMarket)) resolvedMarket = explicitMarket;
  else if (polishSignals) resolvedMarket = "pl";
  else if (base) resolvedMarket = base.market;
  else if (cur === "BRL" || BRAZIL_TZ.test(tz)) resolvedMarket = "br";
  else if (cur || tz) resolvedMarket = "intl";
  else resolvedMarket = "br";

  const marketDefaults = {
    br: { timezone: "America/Sao_Paulo", currency: "BRL" },
    pl: { timezone: "Europe/Warsaw", currency: "PLN" },
    intl: { timezone: base?.timezone || "UTC", currency: base?.currency || "USD" }
  }[resolvedMarket];

  // Country defaults only apply when they belong to the resolved market.
  const countryDefaults = base && base.market === resolvedMarket ? base : null;
  const resolvedTimezone = isValidTimezone(tz) ? tz : (countryDefaults?.timezone || marketDefaults.timezone);
  const resolvedCurrency = /^[A-Z]{3}$/.test(cur) ? cur : (countryDefaults?.currency || marketDefaults.currency);
  return {
    market: resolvedMarket,
    timezone: resolvedTimezone,
    currency: resolvedCurrency,
    country: code,
    lang: langForMarket(resolvedMarket, code)
  };
}
