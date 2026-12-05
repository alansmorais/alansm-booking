(() => {
"use strict";
const gate = document.getElementById("authGate");
if (!gate) return;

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
const completeButton = gate.querySelector("#completeVerification");
const registerSubmit = register.querySelector('[type="submit"]');
const loginSubmit = login.querySelector('[type="submit"]');
const logoutButton = document.getElementById("logoutButton");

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
  window.BookingFirebaseRuntime?.mode === "firebase-emulator" ? "Firebase Emulator" : "Firebase";
const verificationInstructions = () =>
  window.BookingFirebaseRuntime?.mode === "firebase-emulator"
    ? "Abra o link de verificação nos registos do Firebase Emulator."
    : "Abra o link de verificação enviado para o seu e-mail.";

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
    return "Este e-mail já tem uma conta criada. Entre com a sua palavra-passe para continuar.";
  }
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found" || /invalid-credential|wrong-password|user-not-found/i.test(message)) {
    return "E-mail ou palavra-passe incorretos. Verifique os dados e tente novamente.";
  }
  if (code === "auth/too-many-requests" || /too-many-requests/i.test(message)) {
    return "Muitas tentativas seguidas. Aguarde alguns instantes antes de tentar novamente.";
  }
  if (code === "auth/weak-password" || /weak-password/i.test(message)) {
    return "A palavra-passe precisa ter pelo menos 8 caracteres.";
  }
  return message || fallback;
}

function savePendingTenant(email, details) {
  try {
    if (!details?.businessName || !details?.slug) return;
    window.localStorage?.setItem(
      PENDING_TENANT_KEY,
      JSON.stringify({
        email: normalizeEmail(email),
        businessName: details.businessName,
        slug: details.slug,
        timezone: details.timezone || "America/Sao_Paulo",
        currency: details.currency || "BRL"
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

function selectTab(tab) {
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
    ? "Conclua o espaço da sua empresa"
    : isRegister
      ? "Crie o espaço da sua empresa"
      : "Bem-vindo ao AlanSM Booking";
  if (subtitle) {
    subtitle.textContent = isCompanyCompletion
      ? "A sua conta já está confirmada. Informe os dados da empresa uma única vez para aceder ao painel."
      : "Entre na sua conta ou prepare o espaço de trabalho da sua empresa.";
  }
  registerSubmit.textContent = isCompanyCompletion
    ? "Criar espaço da empresa e entrar no painel"
    : "Criar conta e enviar confirmação";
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
  return {
    businessName: businessName.value.trim(),
    slug: window.BookingOnboarding.normalizeSlug(slug.value),
    timezone: "America/Sao_Paulo",
    currency: "BRL"
  };
}

function updateSlug() {
  const value = window.BookingOnboarding.normalizeSlug(slug.value);
  slugPreview.textContent = value
    ? "Link previsto: /" + value
    : "O endereço será usado no link público da sua empresa.";
}

async function enterVerifiedWorkspace(source) {
  const session = await workspace.getSession();
  if (session.tenants.length) {
    await clearAllPendingCompanyState();
    clearRegisterQueryParam();
    if (completeButton) completeButton.hidden = true;
    await window.BookingApp?.connectFirebaseWorkspace(workspace, session);
    setNotice(
      source === "restore"
        ? "Sessão Firebase recuperada e painel conectado aos dados da empresa."
        : `Login confirmado. Os dados da empresa foram carregados do ${firebaseEnvironmentLabel()}.`
    );
    if (source !== "restore") {
      notify("Autenticação e espaço de trabalho conectados.");
    }
    return { connected: true };
  }

  const saved = loadPendingTenant(currentUser?.email);
  if (saved) {
    setNotice("E-mail confirmado! A criar automaticamente o espaço da sua empresa...");
    try {
      await workspace.createTenant({
        name: saved.businessName,
        slug: saved.slug,
        timezone: saved.timezone,
        currency: saved.currency
      });
      await clearAllPendingCompanyState();
      clearRegisterQueryParam();
      if (completeButton) completeButton.hidden = true;
      const updatedSession = await workspace.getSession();
      await window.BookingApp?.connectFirebaseWorkspace(workspace, updatedSession);
      setNotice(`E-mail confirmado, empresa criada e painel conectado ao ${firebaseEnvironmentLabel()}.`);
      notify("Empresa criada e painel conectado.");
      return { connected: true, autoCreated: true };
    } catch (error) {
      prefillCompanyFields(saved);
      selectTab("register");
      if (completeButton) completeButton.hidden = true;
      const detail = error?.message || "Não foi possível criar a empresa automaticamente.";
      setNotice(`A sua conta está confirmada, mas é necessário ajustar os dados da empresa: ${detail}`);
      notify(detail);
      return { connected: false };
    }
  }

  selectTab("register");
  if (completeButton) completeButton.hidden = true;
  setNotice(
    source === "restore"
      ? "Conta confirmada. Falta apenas informar o nome e o endereço público da sua empresa para abrir o painel."
      : "Login confirmado. Falta apenas criar o espaço da sua empresa para aceder ao painel."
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
    logoutButton.textContent = "A sair...";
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
    setNotice("Sessão terminada com sucesso. Entre novamente para aceder ao painel.");
    notify("Sessão terminada com sucesso.");
    return { signedOut: true };
  } catch (error) {
    const message = error?.message || "Não foi possível terminar a sessão.";
    setNotice(message);
    notify(message);
    console.error("Falha ao terminar sessão:", error);
    throw error;
  } finally {
    signingOut = false;
    if (logoutButton) {
      logoutButton.disabled = false;
      logoutButton.textContent = "Sair";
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

completeButton?.addEventListener("click", async () => {
  if (!firebaseReady || !onboarding) {
    setNotice("A autenticação ainda está a iniciar. Atualize a página e tente novamente.");
    return;
  }
  authFlowBusy = true;
  completeButton.disabled = true;
  setNotice("A verificar a confirmação do e-mail e a preparar o espaço da empresa...");
  try {
    currentUser = await auth.reloadCurrentUser();
    if (!currentUser?.emailVerified) {
      const message = `Ainda não conseguimos confirmar o e-mail. ${verificationInstructions()} Depois tente novamente.`;
      setNotice(message);
      notify("A confirmação ainda não foi reconhecida.");
      return;
    }

    const existing = await workspace.getSession();
    if (existing.tenants.length) {
      await clearAllPendingCompanyState();
      clearRegisterQueryParam();
      completeButton.hidden = true;
      await window.BookingApp?.connectFirebaseWorkspace(workspace, existing);
      setNotice(`E-mail confirmado e painel conectado ao ${firebaseEnvironmentLabel()}.`);
      notify("Painel conectado com sucesso.");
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
      completeButton.hidden = true;
      const session = await workspace.getSession();
      await window.BookingApp?.connectFirebaseWorkspace(workspace, session);
      setNotice(`E-mail confirmado, empresa criada e painel conectado ao ${firebaseEnvironmentLabel()}.`);
      notify("Empresa criada com sucesso.");
    } else {
      const message = `Ainda não conseguimos confirmar o e-mail. ${verificationInstructions()} Depois tente novamente.`;
      setNotice(message);
      notify("A confirmação ainda não foi reconhecida.");
    }
  } catch (error) {
    const detail = error?.message || "erro desconhecido";
    setNotice(`O e-mail pode já estar confirmado, mas não foi possível criar a empresa ou abrir o painel. Detalhe: ${detail}`);
    notify(`Não foi possível concluir: ${detail}`);
    console.error("Falha ao concluir o onboarding após verificação:", error);
  } finally {
    completeButton.disabled = false;
    authFlowBusy = false;
  }
});

gate.querySelector("#enterDemo")?.addEventListener("click", () => {
  gate.hidden = true;
  document.body.classList.add("demo-entered");
});

login.addEventListener("submit", async (event) => {
  event.preventDefault();
  authFlowBusy = true;
  if (loginSubmit) loginSubmit.disabled = true;
  try {
    if (!firebaseReady) {
      throw new Error("A ligação com o Firebase ainda não foi inicializada. Atualize a página e verifique a configuração.");
    }
    const data = values(login);
    await auth.signIn({ email: data.email.trim(), password: data.password });
    currentUser = await auth.reloadCurrentUser();
    if (!currentUser?.emailVerified) {
      await auth.sendEmailVerification(verificationContinueSettings());
      if (completeButton) completeButton.hidden = false;
      prefillCompanyFields(loadPendingTenant(currentUser?.email));
      setNotice(`A conta existe, mas o e-mail ainda não foi confirmado. ${verificationInstructions()} Assim que confirmar e voltar para esta aba, o painel abrirá automaticamente.`);
      notify("Confirmação de e-mail necessária.");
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
      throw new Error("A ligação com o Firebase ainda não foi inicializada. Atualize a página e verifique a configuração.");
    }
    const details = businessDetails();
    if (currentUser?.emailVerified) {
      savePendingTenant(currentUser.email, details);
      await workspace.createTenant({
        name: details.businessName,
        slug: details.slug,
        timezone: details.timezone,
        currency: details.currency
      });
      await clearAllPendingCompanyState();
      clearRegisterQueryParam();
      const session = await workspace.getSession();
      await window.BookingApp?.connectFirebaseWorkspace(workspace, session);
      setNotice(`Empresa criada e painel conectado ao ${firebaseEnvironmentLabel()}.`);
      notify("Espaço de empresa criado.");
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
        slug: details.slug
      }).catch(() => {});
      completeButton.hidden = false;
      setNotice(`Conta criada no ${firebaseEnvironmentLabel()}. ${verificationInstructions()} Assim que confirmar e voltar para esta aba (ou entrar em outro dispositivo), a empresa será criada automaticamente.`);
      notify("Conta criada. Confirme o e-mail para continuar.");
    } else {
      await clearAllPendingCompanyState();
      clearRegisterQueryParam();
      const session = await workspace.getSession();
      await window.BookingApp?.connectFirebaseWorkspace(workspace, session);
      setNotice(`E-mail confirmado, empresa criada e painel conectado ao ${firebaseEnvironmentLabel()}.`);
      notify("Conta e empresa criadas com sucesso.");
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
      sendEmailVerification: fb.authSdk.sendEmailVerification,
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
    setNotice(`Ligação estabelecida com o ${firebaseEnvironmentLabel()} do projeto ASMAutomatedServices.`);

    fb.authSdk.onAuthStateChanged(fb.auth, async (user) => {
      currentUser = user || null;
      if (!user || authFlowBusy || signingOut) return;
      try {
        currentUser = (await auth.reloadCurrentUser()) || user;
        if (currentUser.emailVerified) {
          await enterVerifiedWorkspace("restore");
        } else {
          prefillCompanyFields(loadPendingTenant(currentUser.email));
          if (completeButton) completeButton.hidden = false;
          setNotice(`Sessão recuperada, mas o e-mail ainda precisa de confirmação. ${verificationInstructions()} Assim que confirmar e voltar para esta aba, o painel abrirá automaticamente.`);
        }
      } catch (error) {
        setNotice(friendlyAuthError(error, "Não foi possível recuperar os espaços desta conta."));
      }
    });
  } catch (error) {
    setNotice("Não foi possível iniciar o Firebase: " + (error.message || "erro desconhecido"));
  }
}

window.BookingAuthUI = Object.freeze({initialize,signOut:performSignOut,getCurrentUser:()=>currentUser});
selectTab(new URLSearchParams(window.location.search).get("register") === "1" ? "register" : "login");
initialize();
})();