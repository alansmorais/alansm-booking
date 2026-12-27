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

  let isPl = detectPolish();
  let isEn = !isPl && detectEnglish();
  const browserTimezone = detectBrowserTimezone();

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

  const ERROR_MAP_EN = [
    [/este endereço já está em utilização/i, "This booking link is already taken. Please choose another."],
    [/informe um nome de empresa válido/i, "Please enter a valid clinic or business name (at least 2 characters)."],
    [/escolha um endereço curto e disponível/i, "Choose a short, available booking link (at least 3 characters)."],
    [/confirme o seu e-mail antes de criar uma empresa/i, "Please confirm your email address before creating your workspace."],
    [/faça login para continuar/i, "Please sign in to continue."],
    [/empresa não encontrada/i, "Business not found."],
    [/empresa não disponível/i, "This booking page is currently unavailable."],
    [/serviço não disponível/i, "The selected service is unavailable."],
    [/profissional não disponível/i, "The selected practitioner is unavailable."],
    [/nenhum profissional disponível/i, "No practitioners are currently available."],
    [/horário fora do funcionamento ou durante intervalo/i, "That time is outside opening hours or during a break."],
    [/este horário está bloqueado/i, "That time slot is blocked."],
    [/já possui um agendamento neste horário/i, "This practitioner already has a booking at that time."],
    [/limite diário de agendamentos atingido/i, "Daily booking limit reached for this phone number."],
    [/a empresa ou profissional está fechado nesta data/i, "The clinic or practitioner is closed on that date."],
    [/escolha um horário futuro válido/i, "Please pick a valid future time in 5-minute increments."],
    [/dados de agendamento incompletos ou inválidos/i, "Please complete all required booking details."],
    [/apenas o proprietário ou administrador/i, "Only the owner or an admin can perform this action."],
    [/acesso restrito ao administrador da plataforma/i, "Access restricted to platform administrators."],
    [/fuso horário inválido/i, "Invalid timezone."],
    [/moeda inválida/i, "Invalid currency."]
  ];

  function translateError(message, fallback) {
    const raw = String(message || "").trim();
    if (isEn) {
      if (!raw) return fallback || "Something went wrong. Please try again.";
      for (const [pattern, replacement] of ERROR_MAP_EN) {
        if (pattern.test(raw)) return replacement;
      }
      return raw;
    }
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

  function getLocale() {
    return isPl ? "pl-PL" : isEn ? "en-GB" : "pt-BR";
  }

  function getDefaultCurrency() {
    return isPl ? "PLN" : isEn ? "USD" : "BRL";
  }

  function fmtDate(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString(getLocale());
  }

  function fmtDateTime(ms) {
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(getLocale(), { dateStyle: "short", timeStyle: "short" });
  }

  function fmtMoney(minor, currency) {
    if (!Number.isSafeInteger(minor)) return "—";
    return new Intl.NumberFormat(getLocale(), {
      style: "currency",
      currency: currency || getDefaultCurrency()
    }).format(minor / 100);
  }

  function setText(sel, value) {
    const el = document?.querySelector?.(sel);
    if (el) el.textContent = value;
  }

  function setLabelText(formSel, inputName, labelText, placeholder) {
    const input = document?.querySelector?.(`${formSel} [name="${inputName}"]`);
    if (!input) return;
    if (placeholder !== undefined) input.setAttribute("placeholder", placeholder);
    const label = input.closest("label");
    if (label && label.firstChild && label.firstChild.nodeType === 3) {
      label.firstChild.nodeValue = labelText;
    }
  }

  function applyDomLanguage() {
    if (!isEn || typeof document === "undefined" || !document.querySelector) return;
    try {
      document.documentElement.lang = "en";
      document.title = "Bookei — Online Booking for Clinics & Teams";
      setText("#authTitle", "Sign in to your clinic workspace");
      setText("#authSubtitle", "7-day free trial · 0% booking commission · built for clinics & teams.");
      setText(".auth-kicker", "ONLINE BOOKING · 7-DAY FREE TRIAL");
      setText("#authVerifiedBanner strong", "Email verified");
      setText("#authSwitchAccount", "Switch account");
      setText('#authTabs [data-auth-tab="login"]', "Sign in");
      setText('#authTabs [data-auth-tab="register"]', "Create account");
      setLabelText("#authLoginForm", "email", "Email", "you@clinic.com");
      setLabelText("#authLoginForm", "password", "Password", "Your password");
      setText('#authLoginForm [type="submit"]', "Sign in to my account");
      setLabelText("#authRegisterForm", "displayName", "Your name", "Full name");
      setLabelText("#authRegisterForm", "email", "Email", "you@clinic.com");
      setLabelText("#authRegisterForm", "password", "Password", "At least 8 characters");
      setLabelText("#authRegisterForm", "businessName", "Clinic / business name", "e.g. Central Physio Clinic");
      setLabelText("#authRegisterForm", "slug", "Public booking URL", "central-physio");
      setText("#slugPreview", "Used for your public online booking link.");
      setText('#authRegisterForm [type="submit"]', "Create my clinic workspace");
      setText("#completeVerification", "I've verified my email");
      const enterDemo = document.querySelector("#enterDemo");
      if (enterDemo) enterDemo.innerHTML = 'Explore local demo <span>→</span>';
      const noticeStrong = document.querySelector(".auth-notice strong");
      if (noticeStrong) noticeStrong.textContent = "Status";

      const navLabels = document.querySelectorAll(".nav-label");
      if (navLabels[0]) navLabels[0].textContent = "MAIN MENU";
      if (navLabels[1]) navLabels[1].textContent = "MANAGEMENT";

      const navItems = {
        overview: ["▦", "Overview"],
        calendar: ["▦", "Weekly calendar"],
        appointments: ["▣", "Appointments"],
        professionals: ["♙", "Practitioners"],
        services: ["◇", "Services"],
        clients: ["♧", "Clients"],
        team: ["♙", "Team & access"],
        "public-page": ["↗", "Booking page"],
        settings: ["⚙", "Settings"],
        billing: ["◈", "Plan & Billing"],
        "platform-admin": ["★", "Subscriptions (Admin)"]
      };
      for (const [view, [icon, label]] of Object.entries(navItems)) {
        const btn = document.querySelector(`.nav-item[data-view="${view}"]`);
        if (!btn) continue;
        const badge = btn.querySelector("i");
        btn.innerHTML = `<span>${icon}</span> ${label}`;
        if (badge) { btn.append(" "); btn.append(badge); }
      }

      const helpCard = document.querySelector(".help-card");
      if (helpCard) {
        const strong = helpCard.querySelector("strong");
        const small = helpCard.querySelector("small");
        const btn = helpCard.querySelector("#helpButton");
        if (strong) strong.textContent = "Need help?";
        if (small) small.textContent = "Open the quick setup guide.";
        if (btn) btn.innerHTML = 'View guide <span>→</span>';
      }
      setText("#logoutButton", "Sign out");
      const demoPill = document.querySelector(".topbar .demo-pill");
      if (demoPill) demoPill.innerHTML = "<span></span> DEMO MODE";
      const footerSpans = document.querySelectorAll(".footer span");
      if (footerSpans[0]) footerSpans[0].innerHTML = "Bookei <b>·</b> Clinic &amp; Team Booking System";
      if (footerSpans[1]) footerSpans[1].textContent = "AlanSM Solutions · 7-day free trial";
    } catch {}
  }

  function setRuntimeLang(code) {
    const next = String(code || "").trim().toLowerCase();
    if (next === "pl") { isPl = true; isEn = false; }
    else if (next === "en" || next === "intl") { isPl = false; isEn = true; }
    else if (next === "pt" || next === "br") { isPl = false; isEn = false; }
    if (isEn) applyDomLanguage();
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", applyDomLanguage);
    } else {
      applyDomLanguage();
    }
  }

  window.BookingI18n = Object.freeze({
    get isPl() { return isPl; },
    get isEn() { return isEn; },
    get lang() { return isPl ? "pl" : isEn ? "en" : "pt-BR"; },
    get locale() { return getLocale(); },
    get market() { return isPl ? "pl" : isEn ? "intl" : "br"; },
    get defaultTimezone() { return isPl ? "Europe/Warsaw" : isEn ? (browserTimezone || "UTC") : "America/Sao_Paulo"; },
    get defaultCurrency() { return getDefaultCurrency(); },
    detectBrowserTimezone,
    setRuntimeLang,
    applyDomLanguage,
    t,
    translateError,
    fmtDate,
    fmtDateTime,
    fmtMoney
  });
})();
