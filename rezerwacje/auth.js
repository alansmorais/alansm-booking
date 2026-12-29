(() => {
"use strict";
const gate = document.getElementById("authGate");
if (!gate) return;

const I18N = window.BookingI18n || {
  isPl: false,
  market: "br",
  defaultTimezone: "America/Sao_Paulo",
  defaultCurrency: "BRL",
  t: (pt) => pt,
  translateError: (m, f) => m || f
};
const t = (pt, pl, en) => I18N.t(pt, pl, en);

const tabsContainer = gate.querySelector("#authTabs");
const tabs = [...gate.querySelectorAll("[data-auth-tab]")];
const login = gate.querySelector("#authLoginForm");
const register = gate.querySelector("#authRegisterForm");
const title = gate.querySelector("#authTitle");
const subtitle = gate.querySelector("#authSubtitle");
const verifiedBanner = gate.querySelector("#authVerifiedBanner");
const verifiedEmail = gate.querySelector("#authVerifiedEmail");
const switchAccountButton = gate.querySelector("#authSwitchAccount");
const loginEmailInput = login.querySelector('[name="email"]');
const businessName = register.querySelector('[name="businessName"]');
const slug = register.querySelector('[name="slug"]');
const slugPreview = gate.querySelector("#slugPreview");
const notice = gate.querySelector("#authNoticeText");
const noticeHeading = gate.querySelector(".auth-notice strong");
const completeButton = gate.querySelector("#completeVerification");
const enterDemoButton = gate.querySelector("#enterDemo");
const registerSubmit = register.querySelector('[type="submit"]');
const loginSubmit = login.querySelector('[type="submit"]');
const logoutButton = document.getElementById("logoutButton");
const resendVerificationButton = document.createElement("button");
resendVerificationButton.type = "button";
resendVerificationButton.id = "authResendVerification";
resendVerificationButton.className = "auth-switch-btn";
resendVerificationButton.hidden = true;
resendVerificationButton.style.marginTop = "8px";
resendVerificationButton.style.width = "100%";
resendVerificationButton.textContent = t("Reenviar e-mail de confirmação", "Wyślij ponownie e-mail potwierdzający", "Resend confirmation email");
if (completeButton?.parentNode) completeButton.parentNode.appendChild(resendVerificationButton);
const useAnotherEmailButton = document.createElement("button");
useAnotherEmailButton.type = "button";
useAnotherEmailButton.id = "authUseAnotherEmail";
useAnotherEmailButton.className = "auth-switch-btn";
useAnotherEmailButton.hidden = true;
useAnotherEmailButton.style.marginTop = "8px";
useAnotherEmailButton.style.width = "100%";
useAnotherEmailButton.textContent = t("Usar outro e-mail", "Użyj innego adresu e-mail", "Use a different email");
if (completeButton?.parentNode) completeButton.parentNode.appendChild(useAnotherEmailButton);
let resendCooldownTimer = null;

const PENDING_TENANT_KEY = "alansm_booking_pending_tenant";
let slugEdited = false;
let auth = window.BookingAuth.createDemoAdapter();
let workspace = null;
let onboarding = null;
let currentUser = null;
let firebaseReady = false;
let signingOut = false;
let authFlowBusy = false;
let autoCheckLastAt = 0;

const firebaseEnvironmentLabel = () =>
  window.BookingFirebaseRuntime?.mode === "firebase-emulator" ? "Firebase Emulator" : "Bookei";
const verificationInstructions = () =>
  window.BookingFirebaseRuntime?.mode === "firebase-emulator"
    ? t("Abra o link de verificação nos registos do emulador local.", "Otwórz link weryfikacyjny w logach emulatora.", "Open the verification link in the local emulator logs.")
    : t("Abra o link de confirmação enviado para o seu e-mail (confira também a pasta de spam).", "Otwórz link potwierdzający wysłany na Twój e-mail (sprawdź też folder spam).", "Open the confirmation link sent to your email (check your spam folder too).");

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function verificationContinueSettings() {
  try {
    const url = new URL(window.location.href);
    if (!/^https?:$/.test(url.protocol)) return undefined;
    url.searchParams.delete("register");
    url.searchParams.set("verified", "1");
    return { url: url.origin + url.pathname + "?" + url.searchParams.toString() };
  } catch {
    return undefined;
  }
}

function friendlyAuthError(error, fallback) {
  const code = String(error?.code || "");
  const message = String(error?.message || "");
  if (code === "auth/email-already-in-use" || /email-already-in-use/i.test(message)) {
    return t(
      "Este e-mail já tem uma conta criada. Entre com a sua palavra-passe para continuar.",
      "Ten adres e-mail ma już założone konto. Zaloguj się swoim hasłem, aby kontynuować.",
      "An account with this email already exists. Sign in with your password to continue."
    );
  }
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found" || /invalid-credential|wrong-password|user-not-found/i.test(message)) {
    return t(
      "E-mail ou palavra-passe incorretos. Verifique os dados e tente novamente.",
      "Nieprawidłowy adres e-mail lub hasło. Sprawdź dane i spróbuj ponownie.",
      "Incorrect email or password. Please check your details and try again."
    );
  }
  if (code === "auth/too-many-requests" || /too-many-requests/i.test(message)) {
    return t(
      "Muitas tentativas seguidas. Aguarde alguns instantes antes de tentar novamente.",
      "Zbyt wiele prób z rzędu. Odczekaj chwilę przed kolejną próbą.",
      "Too many attempts. Please wait a moment and try again."
    );
  }
  if (code === "auth/weak-password" || /weak-password/i.test(message)) {
    return t(
      "A palavra-passe precisa ter pelo menos 8 caracteres.",
      "Hasło musi składać się z co najmniej 8 znaków.",
      "Password must be at least 8 characters long."
    );
  }
  return I18N.translateError(message, fallback);
}

const BRAZIL_TZ_RE = /^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Belem|Manaus|Cuiaba|Campo_Grande|Porto_Velho|Rio_Branco|Boa_Vista|Araguaina|Maceio|Noronha|Santarem|Eirunepe)$/;
const isNonBrazilTz = (tz) => Boolean(tz) && !BRAZIL_TZ_RE.test(tz);

function savePendingTenant(email, details) {
  try {
    if (!details?.businessName || !details?.slug) return;
    const tz = details.timezone || I18N.defaultTimezone || "America/Sao_Paulo";
    const deferRegion = details.market === "" && details.currency === "" && isNonBrazilTz(tz);
    window.localStorage?.setItem(
      PENDING_TENANT_KEY,
      JSON.stringify({
        email: normalizeEmail(email),
        businessName: details.businessName,
        slug: details.slug,
        market: deferRegion ? "" : (details.market !== undefined ? details.market : (I18N.market || "br")),
        timezone: tz,
        currency: deferRegion ? "" : (details.currency !== undefined ? details.currency : (I18N.defaultCurrency || "BRL"))
      })
    );
  } catch {}
}

function loadPendingTenant(email) {
  try {
    const raw = window.localStorage?.getItem(PENDING_TENANT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const targetEmail = normalizeEmail(email);
      if (parsed && parsed.businessName && parsed.slug && (!targetEmail || !parsed.email || normalizeEmail(parsed.email) === targetEmail)) {
        return parsed;
      }
    }
  } catch {}
  try {
    return auth?.getPendingCompany?.() || null;
  } catch {
    return null;
  }
}

function clearPendingTenant() {
  try {
    window.localStorage?.removeItem(PENDING_TENANT_KEY);
  } catch {}
}

async function clearAllPendingCompanyState() {
  clearPendingTenant();
  try {
    await auth?.clearPendingCompany?.();
  } catch {}
}

function clearRegisterQueryParam() {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    if (url.searchParams.has("register")) {
      url.searchParams.delete("register");
      changed = true;
    }
    if (url.searchParams.has("verified")) {
      url.searchParams.delete("verified");
      changed = true;
    }
    if (changed) {
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }
  } catch {}
}

function prefillCompanyFields(saved) {
  if (!saved) return;
  if (!businessName.value.trim() && saved.businessName) {
    businessName.value = saved.businessName;
  }
  if (!slug.value.trim() && saved.slug) {
    slug.value = saved.slug;
    slugEdited = true;
  }
  updateSlug();
}

function notify(message) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 4200);
}

function setNotice(message) {
  if (notice) notice.textContent = message;
}

function resetVerificationView() {
  if (enterDemoButton) enterDemoButton.hidden = false;
  if (resendVerificationButton) resendVerificationButton.hidden = true;
  if (useAnotherEmailButton) useAnotherEmailButton.hidden = true;
  if (noticeHeading) noticeHeading.textContent = t("Estado", "Status", "Status");
}

function showPendingVerificationView(email, { restored = false } = {}) {
  const safeEmail = String(email || currentUser?.email || "").trim();
  if (tabsContainer) tabsContainer.hidden = true;
  if (verifiedBanner) verifiedBanner.hidden = true;
  login.hidden = true;
  register.hidden = true;
  if (enterDemoButton) enterDemoButton.hidden = true;
  if (completeButton) completeButton.hidden = false;
  if (resendVerificationButton) {
    resendVerificationButton.hidden = false;
    if (!resendCooldownTimer) {
      resendVerificationButton.disabled = false;
      resendVerificationButton.textContent = t("Reenviar e-mail de confirmação", "Wyślij ponownie e-mail potwierdzający", "Resend confirmation email");
    }
  }
  if (useAnotherEmailButton) {
    useAnotherEmailButton.hidden = false;
    useAnotherEmailButton.textContent = t("Usar outro e-mail", "Użyj innego adresu e-mail", "Use a different email");
  }
  title.textContent = restored
    ? t("Confirme o seu e-mail", "Potwierdź swój adres e-mail", "Confirm your email")
    : t("Conta criada com sucesso!", "Konto zostało utworzone!", "Account created!");
  if (subtitle) {
    subtitle.textContent = t(
      "Falta apenas confirmar o seu e-mail para ativar a sua conta e abrir o painel.",
      "Potwierdź swój adres e-mail, aby aktywować konto i otworzyć panel.",
      "Just confirm your email to activate your account and open your workspace."
    );
  }
  if (noticeHeading) {
    noticeHeading.textContent = t("Verifique a sua caixa de entrada", "Sprawdź swoją skrzynkę e-mail", "Check your inbox");
  }
  const emailPart = safeEmail ? ` (${safeEmail})` : "";
  setNotice(t(
    `Enviamos um link de confirmação para o seu e-mail${emailPart}. Clique no link (confira também o spam) — assim que confirmar, o seu painel abre automaticamente.`,
    `Wysłaliśmy link potwierdzający na Twój adres e-mail${emailPart}. Kliknij link (sprawdź też spam) — po potwierdzeniu panel otworzy się automatycznie.`,
    `We sent a confirmation link to your email${emailPart}. Click the link (check spam too) — your workspace will open automatically as soon as you confirm.`
  ));
}

function selectTab(tab) {
  resetVerificationView();
  const isRegister = tab === "register";
  const hasVerifiedUser = currentUser?.emailVerified === true;
  const isCompanyCompletion = isRegister && hasVerifiedUser;

  if (tabsContainer) tabsContainer.hidden = isCompanyCompletion;
  if (verifiedBanner) verifiedBanner.hidden = !isCompanyCompletion;
  if (verifiedEmail) verifiedEmail.textContent = currentUser?.email || "";

  tabs.forEach((button) => {
    const active = button.dataset.authTab === tab;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });

  login.hidden = isRegister;
  register.hidden = !isRegister;
  title.textContent = isCompanyCompletion
    ? t("Conclua o espaço da sua empresa", "Dokończ konfigurację swojej firmy", "Finish setting up your clinic")
    : isRegister
      ? t("Crie o espaço da sua empresa", "Utwórz przestrzeń dla swojej firmy", "Create your clinic workspace")
      : t("Bem-vindo ao Bookei", "Witaj w Bookei", "Welcome to Bookei");
  if (subtitle) {
    subtitle.textContent = isCompanyCompletion
      ? t(
          "A sua conta já está confirmada. Informe os dados da empresa uma única vez para aceder ao painel.",
          "Twoje konto jest już potwierdzone. Podaj dane firmy jeden raz, aby otworzyć panel.",
          "Your email is verified. Enter your clinic details once to open your workspace."
        )
      : t(
          "Entre na sua conta ou prepare o espaço de trabalho da sua empresa.",
          "Zaloguj się na swoje konto lub przygotuj przestrzeń roboczą dla swojej firmy.",
          "Sign in to your account or set up your clinic workspace."
        );
  }
  registerSubmit.textContent = isCompanyCompletion
    ? t("Criar espaço da empresa e entrar no painel", "Utwórz przestrzeń firmy i otwórz panel", "Create workspace & open dashboard")
    : t("Criar conta e enviar confirmação", "Załóż konto i wyślij potwierdzenie", "Create account & send confirmation");
  register.querySelectorAll('[name="displayName"],[name="email"],[name="password"]').forEach((field) => {
    field.disabled = hasVerifiedUser;
    field.required = !hasVerifiedUser;
    const label = field.closest("label");
    if (label) {
      label.hidden = hasVerifiedUser;
      label.style.display = hasVerifiedUser ? "none" : "";
    }
  });
}

function values(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function businessDetails() {
  const browserTz = I18N.detectBrowserTimezone?.() || "";
  if (I18N.isPl) {
    return {
      businessName: businessName.value.trim(),
      slug: window.BookingOnboarding.normalizeSlug(slug.value),
      market: "pl",
      timezone: browserTz || "Europe/Warsaw",
      currency: "PLN"
    };
  }
  if (I18N.isEn) {
    return {
      businessName: businessName.value.trim(),
      slug: window.BookingOnboarding.normalizeSlug(slug.value),
      market: "intl",
      timezone: browserTz || "UTC",
      currency: ""
    };
  }
  if (isNonBrazilTz(browserTz)) {
    return {
      businessName: businessName.value.trim(),
      slug: window.BookingOnboarding.normalizeSlug(slug.value),
      market: "",
      timezone: browserTz,
      currency: ""
    };
  }
  return {
    businessName: businessName.value.trim(),
    slug: window.BookingOnboarding.normalizeSlug(slug.value),
    market: I18N.market || "br",
    timezone: browserTz || I18N.defaultTimezone || "America/Sao_Paulo",
    currency: I18N.defaultCurrency || "BRL"
  };
}

function updateSlug() {
  const value = window.BookingOnboarding.normalizeSlug(slug.value);
  slugPreview.textContent = value
    ? t("Link previsto: /", "Planowany link: /", "Booking link: /") + value
    : t("O endereço será usado no link público da sua empresa.", "Ten adres będzie używany w publicznym linku rezerwacji Twojej firmy.", "Used for your public online booking link.");
}

async function enterVerifiedWorkspace(source) {
  const session = await workspace.getSession();
  if (session.tenants.length) {
    await clearAllPendingCompanyState();
    clearRegisterQueryParam();
    resetVerificationView();
    if (completeButton) completeButton.hidden = true;
    await window.BookingApp?.connectFirebaseWorkspace(workspace, session);
    setNotice(
      source === "restore"
        ? t("Sessão recuperada e painel conectado aos dados da empresa.", "Sesja została przywrócona, a panel połączony z danymi firmy.", "Session restored and workspace connected.")
        : t("Login confirmado. Os dados da empresa foram carregados.", "Zalogowano pomyślnie. Dane firmy zostały pobrane.", "Signed in and workspace loaded.")
    );
    if (source !== "restore") {
      notify(t("Autenticação e espaço de trabalho conectados.", "Zalogowano i połączono z panelem firmy.", "Signed in to your workspace."));
    }
    return { connected: true };
  }

  const saved = loadPendingTenant(currentUser?.email);
  if (saved) {
    setNotice(t("E-mail confirmado! A criar automaticamente o espaço da sua empresa...", "E-mail potwierdzony! Automatyczne tworzenie przestrzeni Twojej firmy...", "Email confirmed! Setting up your workspace..."));
    try {
      const savedTz = saved.timezone || I18N.defaultTimezone;
      const savedDefer = saved.market === "" && saved.currency === "" && isNonBrazilTz(savedTz);
      await workspace.createTenant({
        name: saved.businessName,
        slug: saved.slug,
        market: savedDefer ? "" : (saved.market !== undefined ? saved.market : (I18N.market || "br")),
        timezone: savedTz,
        currency: savedDefer ? "" : (saved.currency !== undefined ? saved.currency : I18N.defaultCurrency)
      });
      await clearAllPendingCompanyState();
      clearRegisterQueryParam();
      resetVerificationView();
      if (completeButton) completeButton.hidden = true;
      const updatedSession = await workspace.getSession();
      await window.BookingApp?.connectFirebaseWorkspace(workspace, updatedSession);
      setNotice(t("E-mail confirmado, empresa criada e painel conectado.", "E-mail potwierdzony, firma utworzona i połączona z panelem.", "Email confirmed and workspace ready."));
      notify(t("Empresa criada e painel conectado.", "Firma została utworzona i połączona z panelem.", "Workspace created and ready."));
      return { connected: true, autoCreated: true };
    } catch (error) {
      prefillCompanyFields(saved);
      selectTab("register");
      if (completeButton) completeButton.hidden = true;
      const detail = error?.message || t("Não foi possível criar a empresa automaticamente.", "Nie udało się automatycznie utworzyć firmy.", "Could not create your workspace automatically.");
      setNotice(t(`A sua conta está confirmada, mas é necessário ajustar os dados da empresa: ${detail}`, `Twoje konto jest potwierdzone, ale należy poprawić dane firmy: ${detail}`, `Your email is verified, please adjust your clinic details: ${detail}`));
      notify(detail);
      return { connected: false };
    }
  }

  selectTab("register");
  if (completeButton) completeButton.hidden = true;
  setNotice(
    source === "restore"
      ? t("Conta confirmada. Falta apenas informar o nome e o endereço público da sua empresa para abrir o painel.", "Konto potwierdzone. Wystarczy podać nazwę i adres publiczny firmy, aby otworzyć panel.", "Email verified. Enter your clinic name and booking link to open your workspace.")
      : t("Login confirmado. Falta apenas criar o espaço da sua empresa para aceder ao painel.", "Zalogowano pomyślnie. Utwórz teraz przestrzeń swojej firmy, aby otworzyć panel.", "Signed in. Create your clinic workspace to open your dashboard.")
  );
  return { connected: false };
}

async function tryAutoCompleteOnReturn() {
  if (!firebaseReady || !workspace || authFlowBusy || signingOut) return;
  if (!currentUser || currentUser.emailVerified === true || gate.hidden) return;
  const now = Date.now();
  if (now - autoCheckLastAt < 2500) return;
  autoCheckLastAt = now;
  authFlowBusy = true;
  try {
    const refreshed = await auth.reloadCurrentUser();
    if (refreshed) currentUser = refreshed;
    if (currentUser?.emailVerified === true) {
      await enterVerifiedWorkspace("verification");
    }
  } catch {
    // Ignore transient focus check failures; user can still click manual confirmation button.
  } finally {
    authFlowBusy = false;
  }
}

window.addEventListener("focus", () => {
  tryAutoCompleteOnReturn();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    tryAutoCompleteOnReturn();
  }
});

slug.addEventListener("input", () => {
  slugEdited = true;
  updateSlug();
});
businessName.addEventListener("input", () => {
  if (!slugEdited) slug.value = window.BookingOnboarding.normalizeSlug(businessName.value);
  updateSlug();
});
tabs.forEach((button) => button.addEventListener("click", () => selectTab(button.dataset.authTab)));

async function performSignOut() {
  if (signingOut) return { signedOut: false, inProgress: true };
  signingOut = true;
  if (logoutButton) {
    logoutButton.disabled = true;
    logoutButton.textContent = t("A sair...", "Wylogowywanie...");
  }
  try {
    await auth.signOut();
    currentUser = null;
    clearRegisterQueryParam();
    document.getElementById("sidebar")?.classList.remove("open");
    document.body.classList.remove("demo-entered");
    window.BookingApp?.disconnectFirebaseWorkspace?.();
    window.BookingDashboardControls?.reset?.();
    login.reset();
    register.reset();
    slugEdited = false;
    updateSlug();
    if (completeButton) completeButton.hidden = true;
    selectTab("login");
    gate.hidden = false;
    setNotice(t("Sessão terminada com sucesso. Entre novamente para aceder ao painel.", "Wylogowano pomyślnie. Zaloguj się ponownie, aby otworzyć panel.", "Signed out. Sign in again to open your workspace."));
    notify(t("Sessão terminada com sucesso.", "Wylogowano pomyślnie.", "Signed out."));
    return { signedOut: true };
  } catch (error) {
    const message = error?.message || t("Não foi possível terminar a sessão.", "Nie udało się wylogować.");
    setNotice(message);
    notify(message);
    console.error("Falha ao terminar sessão:", error);
    throw error;
  } finally {
    signingOut = false;
    if (logoutButton) {
      logoutButton.disabled = false;
      logoutButton.textContent = t("Sair", "Wyloguj");
    }
  }
}

logoutButton?.addEventListener("click", async (event) => {
  event.stopPropagation();
  try {
    await performSignOut();
  } catch {}
});

switchAccountButton?.addEventListener("click", async () => {
  try {
    await performSignOut();
  } catch {}
});

resendVerificationButton?.addEventListener("click", async () => {
  if (!firebaseReady || !currentUser || resendCooldownTimer) return;
  resendVerificationButton.disabled = true;
  resendVerificationButton.textContent = t("A reenviar...", "Wysyłanie...", "Sending...");
  try {
    await auth.sendEmailVerification(verificationContinueSettings());
    notify(t("Novo e-mail de confirmação enviado!", "Wysłano nowy e-mail potwierdzający!", "Confirmation email resent!"));
    let seconds = 30;
    resendVerificationButton.textContent = t(`Reenviar em ${seconds}s`, `Wyślij ponownie za ${seconds}s`, `Resend in ${seconds}s`);
    resendCooldownTimer = setInterval(() => {
      seconds -= 1;
      if (seconds <= 0) {
        clearInterval(resendCooldownTimer);
        resendCooldownTimer = null;
        resendVerificationButton.disabled = false;
        resendVerificationButton.textContent = t("Reenviar e-mail de confirmação", "Wyślij ponownie e-mail potwierdzający", "Resend confirmation email");
      } else {
        resendVerificationButton.textContent = t(`Reenviar em ${seconds}s`, `Wyślij ponownie za ${seconds}s`, `Resend in ${seconds}s`);
      }
    }, 1000);
  } catch (error) {
    resendVerificationButton.disabled = false;
    resendVerificationButton.textContent = t("Reenviar e-mail de confirmação", "Wyślij ponownie e-mail potwierdzający", "Resend confirmation email");
    notify(friendlyAuthError(error, t("Não foi possível reenviar o e-mail.", "Nie udało się ponownie wysłać wiadomości.", "Could not resend email.")));
  }
});

useAnotherEmailButton?.addEventListener("click", async () => {
  try {
    await performSignOut();
  } catch {}
});

completeButton?.addEventListener("click", async () => {
  if (!firebaseReady || !onboarding) {
    setNotice(t("A autenticação ainda está a iniciar. Atualize a página e tente novamente.", "System jeszcze się uruchamia. Odśwież stronę i spróbuj ponownie.", "Still starting up. Refresh the page and try again."));
    return;
  }
  authFlowBusy = true;
  completeButton.disabled = true;
  setNotice(t("A verificar a confirmação do e-mail...", "Sprawdzanie potwierdzenia e-mail...", "Checking your email confirmation..."));
  try {
    currentUser = await auth.reloadCurrentUser();
    if (!currentUser?.emailVerified) {
      const message = t(
        `Ainda não conseguimos confirmar o e-mail. ${verificationInstructions()} Depois tente novamente.`,
        `Nie udało się jeszcze potwierdzić adresu e-mail. ${verificationInstructions()} Następnie spróbuj ponownie.`,
        `We haven't seen your email confirmation yet. ${verificationInstructions()} Then try again.`
      );
      setNotice(message);
      notify(t("A confirmação ainda não foi reconhecida.", "Potwierdzenie nie zostało jeszcze wykryte.", "Confirmation not detected yet."));
      return;
    }

    const existing = await workspace.getSession();
    if (existing.tenants.length) {
      await clearAllPendingCompanyState();
      clearRegisterQueryParam();
      resetVerificationView();
      completeButton.hidden = true;
      await window.BookingApp?.connectFirebaseWorkspace(workspace, existing);
      setNotice(t("E-mail confirmado e painel conectado.", "E-mail potwierdzony i panel połączony.", "Email confirmed and workspace connected."));
      notify(t("Painel conectado com sucesso.", "Panel połączony pomyślnie.", "Workspace connected."));
      return;
    }

    const formDetails = businessDetails();
    const saved = loadPendingTenant(currentUser?.email);
    const effectiveDetails = formDetails.businessName ? formDetails : saved || formDetails;
    const result = await onboarding.completeAfterVerification(effectiveDetails);
    if (result.status === "complete") {
      currentUser = auth.getCurrentUser();
      await clearAllPendingCompanyState();
      clearRegisterQueryParam();
      resetVerificationView();
      completeButton.hidden = true;
      const session = await workspace.getSession();
      await window.BookingApp?.connectFirebaseWorkspace(workspace, session);
      setNotice(t("E-mail confirmado e espaço da empresa criado.", "E-mail potwierdzony i przestrzeń firmy utworzona.", "Email confirmed and workspace ready."));
      notify(t("Empresa criada com sucesso.", "Firma została utworzona pomyślnie.", "Workspace created."));
    } else {
      const message = t(
        `Ainda não conseguimos confirmar o e-mail. ${verificationInstructions()} Depois tente novamente.`,
        `Nie udało się jeszcze potwierdzić adresu e-mail. ${verificationInstructions()} Następnie spróbuj ponownie.`,
        `We haven't seen your email confirmation yet. ${verificationInstructions()} Then try again.`
      );
      setNotice(message);
      notify(t("A confirmação ainda não foi reconhecida.", "Potwierdzenie nie zostało jeszcze wykryte.", "Confirmation not detected yet."));
    }
  } catch (error) {
    const detail = error?.message || t("erro desconhecido", "nieznany błąd", "unknown error");
    setNotice(t(
      `O e-mail pode já estar confirmado, mas não foi possível abrir o painel. Detalhe: ${detail}`,
      `E-mail może być już potwierdzony, ale nie udało się otworzyć panelu. Szczegóły: ${detail}`,
      `Your email may already be verified, but we could not open your workspace. Detail: ${detail}`
    ));
    notify(t(`Não foi possível concluir: ${detail}`, `Nie udało się dokończyć: ${detail}`, `Could not finish: ${detail}`));
    console.error("Falha ao concluir o onboarding após verificação:", error);
  } finally {
    completeButton.disabled = false;
    authFlowBusy = false;
  }
});

gate.querySelector("#enterDemo")?.addEventListener("click", () => {
  gate.hidden = true;
  document.body.classList.add("demo-entered");
  window.BookingApp?.enterDemoMode?.();
});

login.addEventListener("submit", async (event) => {
  event.preventDefault();
  authFlowBusy = true;
  if (loginSubmit) loginSubmit.disabled = true;
  try {
    if (!firebaseReady) {
      throw new Error(t("O sistema ainda está a iniciar. Atualize a página e tente novamente.", "System jeszcze się uruchamia. Odśwież stronę i spróbuj ponownie.", "Still starting up. Refresh the page and try again."));
    }
    const data = values(login);
    await auth.signIn({ email: data.email.trim(), password: data.password });
    currentUser = await auth.reloadCurrentUser();
    if (!currentUser?.emailVerified) {
      await auth.sendEmailVerification(verificationContinueSettings());
      prefillCompanyFields(loadPendingTenant(currentUser?.email));
      showPendingVerificationView(currentUser?.email, { restored: true });
      notify(t("Confirmação de e-mail necessária.", "Wymagane potwierdzenie adresu e-mail.", "Email confirmation required."));
      return;
    }
    await enterVerifiedWorkspace("login");
  } catch (error) {
    setNotice(friendlyAuthError(error, "Não foi possível entrar."));
  } finally {
    if (loginSubmit) loginSubmit.disabled = false;
    authFlowBusy = false;
  }
});

register.addEventListener("submit", async (event) => {
  event.preventDefault();
  authFlowBusy = true;
  registerSubmit.disabled = true;
  try {
    if (!firebaseReady || !workspace || !onboarding) {
      throw new Error(t("O sistema ainda está a iniciar. Atualize a página e tente novamente.", "System jeszcze się uruchamia. Odśwież stronę i spróbuj ponownie.", "Still starting up. Refresh the page and try again."));
    }
    const details = businessDetails();
    if (currentUser?.emailVerified) {
      savePendingTenant(currentUser.email, details);
      const detailsDefer = details.market === "" && details.currency === "" && isNonBrazilTz(details.timezone);
      await workspace.createTenant({
        name: details.businessName,
        slug: details.slug,
        market: detailsDefer ? "" : (details.market !== undefined ? details.market : (I18N.market || "br")),
        timezone: details.timezone,
        currency: detailsDefer ? "" : details.currency
      });
      await clearAllPendingCompanyState();
      clearRegisterQueryParam();
      resetVerificationView();
      const session = await workspace.getSession();
      await window.BookingApp?.connectFirebaseWorkspace(workspace, session);
      setNotice(t("Empresa criada e painel conectado.", "Firma utworzona i panel połączony.", "Workspace created and ready."));
      notify(t("Espaço de empresa criado.", "Przestrzeń firmy została utworzona.", "Workspace created."));
      return;
    }
    const data = values(register);
    const trimmedEmail = data.email.trim();
    savePendingTenant(trimmedEmail, details);
    const result = await onboarding.registerAndCreateWorkspace({
      ...details,
      email: trimmedEmail,
      password: data.password,
      displayName: data.displayName.trim()
    });
    if (result.status === "verification-required") {
      try {
        await auth.savePendingCompany?.(details);
      } catch {}
      currentUser = auth.getCurrentUser();
      workspace.notifyRegistration?.({
        displayName: data.displayName.trim(),
        businessName: details.businessName,
        slug: details.slug,
        market: details.market || I18N.market || "br"
      }).catch(() => {});
      showPendingVerificationView(trimmedEmail);
      notify(t("Conta criada! Confirme o seu e-mail para continuar.", "Konto utworzone! Potwierdź adres e-mail, aby kontynuować.", "Account created! Confirm your email to continue."));
    } else {
      await clearAllPendingCompanyState();
      clearRegisterQueryParam();
      resetVerificationView();
      const session = await workspace.getSession();
      await window.BookingApp?.connectFirebaseWorkspace(workspace, session);
      setNotice(t("E-mail confirmado e espaço da empresa criado.", "E-mail potwierdzony i przestrzeń firmy utworzona.", "Email confirmed and workspace ready."));
      notify(t("Conta e empresa criadas com sucesso.", "Konto i firma zostały utworzone pomyślnie.", "Account and workspace created."));
    }
  } catch (error) {
    const code = String(error?.code || "");
    const message = String(error?.message || "");
    if (code === "auth/email-already-in-use" || /email-already-in-use/i.test(message)) {
      const attemptedEmail = String(values(register).email || "").trim();
      if (loginEmailInput && attemptedEmail) loginEmailInput.value = attemptedEmail;
      selectTab("login");
    }
    setNotice(friendlyAuthError(error, "Não foi possível concluir o cadastro."));
  } finally {
    registerSubmit.disabled = false;
    authFlowBusy = false;
  }
});

async function initialize() {
  const runtime = window.BookingFirebaseRuntime;
  if (!runtime?.enabled || !runtime.ready) {
    setNotice("Modo demonstração: cadastro e login reais estão desativados. Para testar a autenticação local, inicie os emuladores e abra esta página com ?firebaseEmulator=1 em localhost.");
    return;
  }
  try {
    const fb = await runtime.ready;
    auth = window.BookingFirebaseAuth.createFirebaseAuthAdapter({
      auth: fb.auth,
      createUserWithEmailAndPassword: fb.authSdk.createUserWithEmailAndPassword,
      signInWithEmailAndPassword: fb.authSdk.signInWithEmailAndPassword,
      signOut: fb.authSdk.signOut,
      updateProfile: fb.authSdk.updateProfile,
      sendEmailVerification: async (user, actionCodeSettings) => {
        if (workspace?.sendVerificationEmail && runtime.mode !== "firebase-emulator") {
          try {
            const res = await workspace.sendVerificationEmail({
              lang: I18N.isPl ? "pl" : (I18N.isEn ? "en" : "pt"),
              market: I18N.isPl ? "pl" : (I18N.isEn ? "intl" : "br"),
              name: user?.displayName || ""
            });
            if (res?.ok) return res;
          } catch (err) {
            console.warn("Branded verification email failed, falling back:", err?.message || err);
          }
        }
        return actionCodeSettings
          ? fb.authSdk.sendEmailVerification(user, actionCodeSettings)
          : fb.authSdk.sendEmailVerification(user);
      },
      reload: fb.authSdk.reload
    });
    workspace = window.BookingFirebaseWorkspace.createFirebaseWorkspaceAdapter({
      functions: fb.functions,
      httpsCallable: fb.functionsSdk.httpsCallable,
      authAdapter: auth,
      apiBaseUrl: window.BOOKING_API_BASE_URL || ""
    });
    onboarding = window.BookingOnboarding.createOnboardingFlow({ auth, workspace });
    firebaseReady = true;
    setNotice(t(
      "Pronto para entrar ou criar a sua conta.",
      "Gotowe. Możesz się zalogować lub założyć konto.",
      "Ready to sign in or create your account."
    ));

    fb.authSdk.onAuthStateChanged(fb.auth, async (user) => {
      currentUser = user || null;
      if (!user || authFlowBusy || signingOut) return;
      try {
        currentUser = (await auth.reloadCurrentUser()) || user;
        if (currentUser.emailVerified) {
          await enterVerifiedWorkspace("restore");
        } else {
          prefillCompanyFields(loadPendingTenant(currentUser.email));
          showPendingVerificationView(currentUser.email, { restored: true });
        }
      } catch (error) {
        setNotice(friendlyAuthError(error, t("Não foi possível recuperar os espaços desta conta.", "Nie udało się pobrać danych konta.", "Could not load your workspace.")));
      }
    });
  } catch (error) {
    setNotice(t("Não foi possível iniciar o acesso: ", "Nie udało się uruchomić logowania: ", "Could not start sign-in: ") + (error.message || t("erro desconhecido", "nieznany błąd", "unknown error")));
  }
}

window.BookingAuthUI = Object.freeze({initialize,signOut:performSignOut,getCurrentUser:()=>currentUser});
selectTab(new URLSearchParams(window.location.search).get("register") === "1" ? "register" : "login");
initialize();
})();