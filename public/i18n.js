(() => {
  "use strict";

  function detectPolish() {
    try {
      const params = new URLSearchParams(window.location?.search || "");
      const qp = String(params.get("lang") || "").trim().toLowerCase();
      if (qp === "pl") return true;
      if (qp === "pt" || qp === "pt-br" || qp === "br") return false;
      const htmlLang = String(document?.documentElement?.lang || "").trim().toLowerCase();
      if (htmlLang.startsWith("pl")) return true;
      const pathname = String(window.location?.pathname || "").toLowerCase();
      if (pathname.includes("/rezerwacje")) return true;
    } catch {}
    return false;
  }

  function detectEnglish() {
    try {
      const params = new URLSearchParams(window.location?.search || "");
      const qp = String(params.get("lang") || "").trim().toLowerCase();
      if (qp === "en") return true;
      if (qp === "pl" || qp === "pt" || qp === "pt-br" || qp === "br") return false;
      const htmlLang = String(document?.documentElement?.lang || "").trim().toLowerCase();
      if (htmlLang.startsWith("en")) return true;
    } catch {}
    return false;
  }

  function detectBrowserTimezone() {
    try {
      return String(Intl.DateTimeFormat().resolvedOptions().timeZone || "").trim();
    } catch {
      return "";
    }
  }

  const isPl = detectPolish();
  const isEn = !isPl && detectEnglish();
  const browserTimezone = detectBrowserTimezone();
  const lang = isPl ? "pl" : isEn ? "en" : "pt-BR";
  const locale = isPl ? "pl-PL" : isEn ? "en-GB" : "pt-BR";
  const market = isPl ? "pl" : isEn ? "intl" : "br";
  const defaultTimezone = isPl ? "Europe/Warsaw" : isEn ? (browserTimezone || "UTC") : "America/Sao_Paulo";
  const defaultCurrency = isPl ? "PLN" : isEn ? "USD" : "BRL";

  const ERROR_MAP_PL = [
    [/este endereço já está em utilização/i, "Ten adres publiczny jest już zajęty. Wybierz inny."],
    [/informe um nome de empresa válido/i, "Podaj prawidłową nazwę firmy (min. 2 znaki)."],
    [/escolha um endereço curto e disponível/i, "Wybierz krótki, dostępny adres publiczny (min. 3 znaki)."],
    [/confirme o seu e-mail antes de criar uma empresa/i, "Potwierdź swój adres e-mail przed utworzeniem firmy."],
    [/faça login para continuar/i, "Zaloguj się, aby kontynuować."],
    [/empresa não encontrada/i, "Nie znaleziono firmy."],
    [/empresa não disponível/i, "Strona rezerwacji tej firmy jest obecnie niedostępna."],
    [/serviço não disponível/i, "Wybrana usługa jest niedostępna."],
    [/profissional não disponível/i, "Wybrany specjalista jest niedostępny."],
    [/nenhum profissional disponível/i, "Brak dostępnych specjalistów."],
    [/horário fora do funcionamento ou durante intervalo/i, "Wybrana godzina jest poza godzinami otwarcia lub w czasie przerwy."],
    [/este horário está bloqueado/i, "Ten termin jest zablokowany."],
    [/já possui um agendamento neste horário/i, "Ten specjalista ma już rezerwację w wybranym terminie."],
    [/limite diário de agendamentos atingido/i, "Osiągnięto dzienny limit rezerwacji dla tego numeru telefonu."],
    [/a empresa ou profissional está fechado nesta data/i, "Firma lub specjalista nie przyjmuje w tym dniu."],
    [/escolha um horário futuro válido/i, "Wybierz przyszły termin w odstępach 5-minutowych."],
    [/dados de agendamento incompletos ou inválidos/i, "Uzupełnij wszystkie wymagane dane rezerwacji."],
    [/informe o nome do titular/i, "Podaj imię i nazwisko nadawcy przelewu."],
    [/apenas o proprietário ou administrador/i, "Tylko właściciel lub administrator firmy może wykonać tę operację."],
    [/acesso restrito ao administrador da plataforma/i, "Dostęp wyłącznie dla administratora platformy."]
  ];

  function translateError(message, fallback) {
    const raw = String(message || "").trim();
    if (!isPl) return raw || fallback || "Ocorreu um erro.";
    if (!raw) return fallback || "Wystąpił nieoczekiwany błąd.";
    for (const [pattern, replacement] of ERROR_MAP_PL) {
      if (pattern.test(raw)) return replacement;
    }
    return raw;
  }

  function t(ptText, plText, enText) {
    if (isEn) return enText !== undefined ? enText : ptText;
    return isPl ? (plText !== undefined ? plText : ptText) : ptText;
  }

  function fmtDate(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString(locale);
  }

  function fmtDateTime(ms) {
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(locale, { dateStyle: "short", timeStyle: "short" });
  }

  function fmtMoney(minor, currency) {
    if (!Number.isSafeInteger(minor)) return "—";
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency || defaultCurrency
    }).format(minor / 100);
  }

  window.BookingI18n = Object.freeze({
    isPl,
    isEn,
    lang,
    locale,
    market,
    defaultTimezone,
    defaultCurrency,
    detectBrowserTimezone,
    t,
    translateError,
    fmtDate,
    fmtDateTime,
    fmtMoney
  });
})();
