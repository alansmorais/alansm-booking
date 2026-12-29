(() => {
  "use strict";

  if (window.__bookingDashboardControlsBound) return;
  window.__bookingDashboardControlsBound = true;

  const $ = (selector) => document.querySelector(selector);
  const t = (pt, pl, en) => (window.BookingI18n?.t ? window.BookingI18n.t(pt, pl, en) : (window.BookingI18n?.isPl ? pl : pt));
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));

  let accountContext = {
    name: "",
    email: "",
    initials: "",
    workspaceName: "",
    workspaceRole: "",
    tenantId: "",
    canManageWorkspace: false,
    canChangeName: true,
    nameChangeNextAllowedAt: null,
    nameChangeDaysRemaining: 0,
    isPlatformAdmin: false,
    onRenameWorkspace: null,
    authenticated: false
  };
  let notifications = [];
  const readNotificationIds = new Set();
  let activeCleanup = null;

  function closeActiveDialog() {
    if (typeof activeCleanup === "function") {
      const fn = activeCleanup;
      activeCleanup = null;
      fn();
    } else {
      document.querySelector(".utility-backdrop")?.remove();
    }
  }

  function closeMobileSidebar() {
    document.getElementById("sidebar")?.classList.remove("open");
  }

  function unreadNotificationsCount() {
    return notifications.filter((item) => item && !item.read && !readNotificationIds.has(item.id)).length;
  }

  function updateNotificationIndicator() {
    const button = $("#notificationsButton");
    const dot = $("#notificationsDot") || button?.querySelector("i");
    const unread = unreadNotificationsCount();
    if (dot) dot.hidden = unread === 0;
    if (button) {
      button.setAttribute(
        "aria-label",
        unread > 0 ? `Abrir notificações (${unread} não lidas)` : "Abrir notificações"
      );
    }
  }

  function getAccountInfo() {
    const profileStrong = $(".profile strong")?.textContent?.trim() || "";
    const profileSmall = $(".profile small")?.textContent?.trim() || "";
    const authUser = window.BookingAuthUI?.getCurrentUser?.() || null;
    const name = accountContext.name || authUser?.displayName || profileStrong || "Utilizador";
    const email = accountContext.email || authUser?.email || profileSmall || "Conta de demonstração";
    const source = (name || email || "AS").trim();
    const parts = source.split(/[\s._-]+/).filter(Boolean);
    const initials = accountContext.initials ||
      (parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : source.slice(0, 2).toUpperCase());
    const workspaceName = accountContext.workspaceName || $("#workspaceName")?.textContent?.trim() || "";
    const workspaceRole = accountContext.workspaceRole || $("#workspaceRole")?.textContent?.trim() || "";
    return {
      name,
      email,
      initials,
      workspaceName,
      workspaceRole,
      tenantId: accountContext.tenantId || "",
      canManageWorkspace: Boolean(accountContext.canManageWorkspace),
      canChangeName: accountContext.canChangeName !== false,
      nameChangeNextAllowedAt: accountContext.nameChangeNextAllowedAt || null,
      nameChangeDaysRemaining: Number(accountContext.nameChangeDaysRemaining || 0),
      isPlatformAdmin: Boolean(accountContext.isPlatformAdmin),
      onRenameWorkspace: typeof accountContext.onRenameWorkspace === "function" ? accountContext.onRenameWorkspace : null,
      authenticated: Boolean(accountContext.authenticated || authUser)
    };
  }

  function openDialog({ title, subtitle, body, actions = "", trigger = null, onMount = null }) {
    closeActiveDialog();
    closeMobileSidebar();

    const previousFocus = trigger || document.activeElement;
    const backdrop = document.createElement("div");
    backdrop.className = "utility-backdrop";
    backdrop.innerHTML = `
      <section class="utility-dialog" role="dialog" aria-modal="true" aria-labelledby="utilityTitle">
        <header class="utility-dialog-header">
          <div>
            <h2 id="utilityTitle">${esc(title)}</h2>
            <p>${esc(subtitle)}</p>
          </div>
          <button type="button" class="utility-close" aria-label="Fechar janela">×</button>
        </header>
        <div class="utility-dialog-body">${body}</div>
        ${actions ? `<footer class="utility-dialog-actions">${actions}</footer>` : ""}
      </section>`;
    document.body.append(backdrop);

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeActiveDialog();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    activeCleanup = () => {
      document.removeEventListener("keydown", onKeyDown);
      backdrop.remove();
      if (previousFocus && typeof previousFocus.focus === "function" && document.contains(previousFocus)) {
        previousFocus.focus();
      }
    };

    backdrop.querySelector(".utility-close")?.addEventListener("click", closeActiveDialog);
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeActiveDialog();
    });
    backdrop.querySelectorAll("[data-close]").forEach((button) => {
      button.addEventListener("click", closeActiveDialog);
    });
    backdrop.querySelectorAll("[data-go-view]").forEach((button) => {
      button.addEventListener("click", () => {
        const view = button.dataset.goView;
        const target = document.querySelector(`.nav-item[data-view="${view}"]`);
        closeActiveDialog();
        closeMobileSidebar();
        target?.click();
      });
    });

    if (typeof onMount === "function") onMount(backdrop);
    backdrop.querySelector(".utility-close")?.focus();
    return backdrop;
  }

  function renderNotificationsBody() {
    if (!notifications.length) {
      return `
        <div class="utility-empty" data-notifications-empty>
          <span aria-hidden="true">✓</span>
          <strong>${t("Está tudo em dia", "Wszystko na bieżąco")}</strong>
          <p>${t("Não existem notificações novas para este espaço de trabalho.", "Brak nowych powiadomień dla tej firmy.")}</p>
          <button type="button" class="utility-link-btn" data-go-view="appointments">${t("Ver agendamentos →", "Zobacz rezerwacje →")}</button>
        </div>`;
    }
    const unread = unreadNotificationsCount();
    const listHtml = notifications.map((item) => {
      const isRead = Boolean(item.read || readNotificationIds.has(item.id));
      return `
        <article class="utility-notif-item ${isRead ? "is-read" : "is-unread"}" data-notification-id="${esc(item.id)}">
          <div class="utility-notif-head">
            <span class="utility-notif-dot" aria-hidden="true"></span>
            <strong>${esc(item.title)}</strong>
            <span class="utility-notif-status">${isRead ? t("Lida", "Przeczytane") : t("Não lida", "Nowe")}</span>
          </div>
          <p>${esc(item.message)}</p>
          <div class="utility-notif-actions">
            ${item.view ? `<button type="button" class="utility-link-btn" data-go-view="${esc(item.view)}">${t("Abrir", "Otwórz")} ${esc(item.viewLabel || t("secção", "sekcję"))} →</button>` : ""}
            ${!isRead ? `<button type="button" class="utility-link-btn" data-mark-read="${esc(item.id)}">${t("Marcar como lida", "Oznacz jako przeczytane")}</button>` : ""}
          </div>
        </article>`;
    }).join("");
    return `
      ${unread > 0 ? `<div class="utility-notif-toolbar"><span>${unread} ${unread === 1 ? t("notificação não lida", "nieprzeczytane powiadomienie") : t("notificações não lidas", "nieprzeczytanych powiadomień")}</span><button type="button" class="utility-link-btn" data-mark-all-read>${t("Marcar todas como lidas", "Oznacz wszystkie jako przeczytane")}</button></div>` : ""}
      <div class="utility-notif-list">${listHtml}</div>`;
  }

  function openNotifications(trigger = $("#notificationsButton")) {
    return openDialog({
      title: t("Notificações", "Powiadomienia", "Notifications"),
      subtitle: t("Avisos reais relacionados com a atividade desta empresa.", "Aktualne powiadomienia dotyczące Twojej firmy.", "Live updates for your clinic workspace."),
      body: renderNotificationsBody(),
      actions: `<button type="button" class="utility-secondary" data-close>${t("Fechar", "Zamknij", "Close")}</button>`,
      trigger,
      onMount: (backdrop) => {
        const bindReadHandlers = () => {
          backdrop.querySelectorAll("[data-mark-read]").forEach((btn) => {
            btn.addEventListener("click", () => {
              readNotificationIds.add(btn.dataset.markRead);
              updateNotificationIndicator();
              backdrop.querySelector(".utility-dialog-body").innerHTML = renderNotificationsBody();
              backdrop.querySelectorAll("[data-go-view]").forEach((navBtn) => {
                navBtn.addEventListener("click", () => {
                  const target = document.querySelector(`.nav-item[data-view="${navBtn.dataset.goView}"]`);
                  closeActiveDialog();
                  target?.click();
                });
              });
              bindReadHandlers();
            });
          });
          backdrop.querySelector("[data-mark-all-read]")?.addEventListener("click", () => {
            notifications.forEach((item) => { if (item?.id) readNotificationIds.add(item.id); });
            updateNotificationIndicator();
            backdrop.querySelector(".utility-dialog-body").innerHTML = renderNotificationsBody();
            backdrop.querySelectorAll("[data-go-view]").forEach((navBtn) => {
              navBtn.addEventListener("click", () => {
                const target = document.querySelector(`.nav-item[data-view="${navBtn.dataset.goView}"]`);
                closeActiveDialog();
                target?.click();
              });
            });
            bindReadHandlers();
          });
        };
        bindReadHandlers();
      }
    });
  }

  function openHelp(trigger = $("#helpButton")) {
    return openDialog({
      title: t("Guia rápido do Bookei", "Szybki poradnik Bookei", "Bookei Quick Setup Guide"),
      subtitle: t("Siga estes passos para configurar e gerir a agenda da sua empresa.", "Wykonaj te kroki, aby skonfigurować i zarządzać grafikiem swojej firmy.", "Follow these steps to configure your clinic calendar and booking page."),
      body: `
        <div class="utility-guide-list">
          <article>
            <span>01</span>
            <div>
              <strong>${t("Configurar serviços, preços e durações", "Skonfiguruj usługi, ceny i czas trwania", "Add services, durations & pricing")}</strong>
              <p>${t("Cadastre cada serviço com o tempo de duração e o valor corretos para que os horários disponíveis sejam calculados automaticamente.", "Dodaj każdą usługę z odpowiednim czasem trwania i ceną, aby system automatycznie wyliczał wolne terminy.", "Configure each appointment type with accurate duration and fee so available slots calculate automatically.")}</p>
              <div class="utility-guide-links">
                <button type="button" class="utility-link-btn" data-go-view="services">${t("Abrir Serviços →", "Otwórz Usługi →", "Open Services →")}</button>
              </div>
            </div>
          </article>
          <article>
            <span>02</span>
            <div>
              <strong>${t("Registar profissionais", "Dodaj specjalistów", "Add practitioners")}</strong>
              <p>${t("Adicione os profissionais da sua equipa para organizar a agenda individual e permitir reservas na página pública.", "Dodaj członków zespołu, aby prowadzić indywidualne grafiki i umożliwić rezerwacje na stronie publicznej.", "Add each practitioner so they have their own schedule and appear on your booking page.")}</p>
              <div class="utility-guide-links">
                <button type="button" class="utility-link-btn" data-go-view="professionals">${t("Abrir Profissionais →", "Otwórz Specjaliści →", "Open Practitioners →")}</button>
              </div>
            </div>
          </article>
          <article>
            <span>03</span>
            <div>
              <strong>${t("Configurar horários e disponibilidade", "Ustaw godziny pracy i dostępność", "Set hours, reminders & intake form")}</strong>
              <p>${t("Defina o horário de funcionamento da empresa, pausas, feriados, folgas e bloqueios pontuais na agenda.", "Określ godziny otwarcia firmy, przerwy, święta, urlopy i jednorazowe blokady w kalendarzu.", "Configure clinic hours, breaks, reminders, cancellation cutoffs, and your pre-visit intake & consent form.")}</p>
              <div class="utility-guide-links">
                <button type="button" class="utility-link-btn" data-go-view="settings">${t("Abrir Configurações →", "Otwórz Ustawienia →", "Open Settings →")}</button>
              </div>
            </div>
          </article>
          <article>
            <span>04</span>
            <div>
              <strong>${t("Gerir agendamentos e clientes", "Zarządzaj rezerwacjami i klientami", "Manage appointments & clients")}</strong>
              <p>${t("Acompanhe reservas na agenda semanal, atualize o estado dos atendimentos e consulte a base de clientes da empresa.", "Śledź wizyty w grafiku tygodniowym, aktualizuj ich status oraz przeglądaj bazę swoich klientów.", "Review bookings, intake answers, consent timestamps, and private session notes from one place.")}</p>
              <div class="utility-guide-links">
                <button type="button" class="utility-link-btn" data-go-view="appointments">${t("Abrir Agendamentos →", "Otwórz Rezerwacje →", "Open Appointments →")}</button>
                <button type="button" class="utility-link-btn" data-go-view="clients">${t("Abrir Clientes →", "Otwórz Klienci →", "Open Clients →")}</button>
                <button type="button" class="utility-link-btn" data-go-view="calendar">${t("Agenda semanal →", "Grafik tygodniowy →", "Weekly calendar →")}</button>
              </div>
            </div>
          </article>
          <article>
            <span>05</span>
            <div>
              <strong>${t("Configurar e partilhar a página de reservas", "Skonfiguruj i udostępnij stronę rezerwacji", "Customize & share your booking page")}</strong>
              <p>${t("Personalize a identidade visual, ajuste o endereço público e partilhe o link para os seus clientes reservarem online.", "Dostosuj logo, kolory i własny adres strony, a następnie udostępnij link klientom do rezerwacji online.", "Add your logo, colors, and share your link on Google Maps, Instagram, and your website.")}</p>
              <div class="utility-guide-links">
                <button type="button" class="utility-link-btn" data-go-view="public-page">${t("Abrir Página de reservas →", "Otwórz Strona rezerwacji →", "Open Booking page →")}</button>
              </div>
            </div>
          </article>
          <article>
            <span>06</span>
            <div>
              <strong>${t("Convidar membros da equipa e gerir permissões", "Zaproś zespół i zarządzaj uprawnieniami", "Invite your team & manage roles")}</strong>
              <p>${t("Envie convites por e-mail e controle o perfil de acesso de cada colaborador no espaço de trabalho.", "Wysyłaj zaproszenia e-mail i kontroluj poziom dostępu każdego pracownika w panelu.", "Invite practitioners or admins with role-based workspace permissions.")}</p>
              <div class="utility-guide-links">
                <button type="button" class="utility-link-btn" data-go-view="team">${t("Abrir Equipe e acessos →", "Otwórz Zespół i dostępy →", "Open Team & access →")}</button>
              </div>
            </div>
          </article>
        </div>`,
      actions: `<button type="button" class="utility-secondary" data-close>${t("Fechar guia", "Zamknij poradnik", "Close guide")}</button>`,
      trigger
    });
  }

  function formatCooldownDate(iso) {
    if (!iso) return "";
    try {
      const locale = window.BookingI18n?.locale || "pt-BR";
      return new Date(iso).toLocaleDateString(locale);
    } catch {
      return String(iso).slice(0, 10);
    }
  }

  function openAccount(trigger = $("#topAccountButton"), options = {}) {
    const info = getAccountInfo();
    const canRenameUi = Boolean(info.authenticated && info.canManageWorkspace && info.onRenameWorkspace);
    const nextDateLabel = formatCooldownDate(info.nameChangeNextAllowedAt);
    const daysLeft = Math.max(1, Number(info.nameChangeDaysRemaining || 0));
    const cooldownText = !info.canChangeName
      ? t(
          `Alteração permitida a cada 15 dias. Próxima alteração em ${nextDateLabel} (faltam ${daysLeft} ${daysLeft === 1 ? "dia" : "dias"}).`,
          `Zmiana możliwa raz na 15 dni. Następna zmiana: ${nextDateLabel} (za ${daysLeft} ${daysLeft === 1 ? "dzień" : "dni"}).`,
          `Workspace name can be changed once every 15 days. Next change on ${nextDateLabel} (${daysLeft} ${daysLeft === 1 ? "day" : "days"} left).`
        )
      : info.isPlatformAdmin
        ? t(
            "Clientes podem alterar o nome uma vez a cada 15 dias (como admin, você pode alterar quando quiser).",
            "Klienci mogą zmieniać nazwę raz na 15 dni (jako admin możesz zmienić w dowolnym momencie).",
            "Customers can rename once every 15 days (as platform admin, you can change anytime)."
          )
        : t(
            "Após salvar, você poderá alterar o nome da empresa novamente depois de 15 dias.",
            "Po zapisaniu kolejna zmiana nazwy firmy będzie możliwa po 15 dniach.",
            "After saving, you can change your workspace name again after 15 days."
          );
    const workspaceMeta = info.workspaceName
      ? `<div class="utility-account-workspace">
           <div class="utility-account-workspace-row">
             <span>${t("Espaço atual", "Aktywna firma", "Current workspace")}</span>
             <div class="utility-account-workspace-val">
               <strong data-account-workspace>${esc(info.workspaceName)}${info.workspaceRole ? ` · ${esc(info.workspaceRole)}` : ""}</strong>
               ${canRenameUi ? `<button type="button" class="utility-rename-btn" id="toggleWorkspaceRenameBtn">${t("Alterar nome", "Zmień nazwę", "Rename")}</button>` : ""}
             </div>
           </div>
           ${canRenameUi ? `
             <form class="utility-rename-box" id="accountRenameWorkspaceForm" ${options?.focusRename ? "" : "hidden"}>
               <label for="accountWorkspaceNameInput">${t("Nome do espaço de trabalho", "Nazwa firmy w panelu", "Workspace name")}</label>
               <div class="utility-rename-form">
                 <input id="accountWorkspaceNameInput" name="name" type="text" minlength="2" maxlength="80" value="${esc(info.workspaceName)}" ${info.canChangeName ? "" : "disabled"} required>
                 <button type="submit" class="primary-btn" ${info.canChangeName ? "" : "disabled"}>${t("Salvar", "Zapisz", "Save")}</button>
                 <button type="button" class="utility-secondary" id="cancelWorkspaceRenameBtn">${t("Cancelar", "Anuluj", "Cancel")}</button>
               </div>
               <small class="utility-rename-hint${info.canChangeName ? "" : " is-locked"}">${esc(cooldownText)}</small>
               <p class="utility-error" id="utilityRenameError" role="alert" hidden></p>
             </form>` : ""}
         </div>`
      : "";
    return openDialog({
      title: t("A sua conta", "Twoje konto", "Your account"),
      subtitle: t("Dados da sessão autenticada e atalhos do espaço de trabalho.", "Dane zalogowanej sesji i szybkie skróty panelu.", "Session details and workspace shortcuts."),
      body: `
        <div class="utility-account">
          <div class="utility-account-avatar">${esc(info.initials)}</div>
          <div class="utility-account-meta">
            <strong data-account-name>${esc(info.name)}</strong>
            <small data-account-email>${esc(info.email)}</small>
          </div>
        </div>
        ${workspaceMeta}
        <div class="utility-account-links">
          <button type="button" class="utility-secondary" data-go-view="settings">${t("⚙ Configurações da agenda", "⚙ Ustawienia grafiku", "⚙ Schedule & intake settings")}</button>
          <button type="button" class="utility-secondary" data-go-view="team">${t("♙ Equipe e acessos", "♙ Zespół i dostępy", "♙ Team & access")}</button>
        </div>
        <p class="utility-account-note">${t("Ao terminar a sessão, sairá apenas deste dispositivo. Os dados da empresa, serviços, profissionais e agendamentos permanecem intactos.", "Wylogowanie dotyczy tylko tego urządzenia. Dane firmy, usługi, specjaliści i rezerwacje pozostają bezpieczne.", "Signing out only ends your session on this device. All clinic data remains safe.")}</p>
        <p class="utility-error" id="utilityLogoutError" role="alert" hidden></p>`,
      actions: `<button type="button" class="utility-secondary" data-close>${t("Fechar", "Zamknij", "Close")}</button><button type="button" class="utility-danger" data-logout>${t("Terminar sessão", "Wyloguj się", "Sign out")}</button>`,
      trigger,
      onMount: (backdrop) => {
        const toggleRenameBtn = backdrop.querySelector("#toggleWorkspaceRenameBtn");
        const renameForm = backdrop.querySelector("#accountRenameWorkspaceForm");
        const cancelRenameBtn = backdrop.querySelector("#cancelWorkspaceRenameBtn");
        const renameInput = backdrop.querySelector("#accountWorkspaceNameInput");
        const renameError = backdrop.querySelector("#utilityRenameError");
        const workspaceLabelEl = backdrop.querySelector("[data-account-workspace]");
        if (options?.focusRename && renameInput && !renameInput.disabled) {
          setTimeout(() => { renameInput.focus(); renameInput.select(); }, 20);
        }
        toggleRenameBtn?.addEventListener("click", () => {
          if (!renameForm) return;
          renameForm.hidden = !renameForm.hidden;
          if (!renameForm.hidden && renameInput && !renameInput.disabled) {
            renameInput.focus();
            renameInput.select();
          }
        });
        cancelRenameBtn?.addEventListener("click", () => {
          if (!renameForm) return;
          renameForm.hidden = true;
          if (renameInput) renameInput.value = getAccountInfo().workspaceName;
          if (renameError) { renameError.hidden = true; renameError.textContent = ""; }
        });
        renameForm?.addEventListener("submit", async (event) => {
          event.preventDefault();
          const newName = String(renameInput?.value || "").trim().replace(/\s+/g, " ");
          const submitBtn = renameForm.querySelector('[type="submit"]');
          if (renameError) { renameError.hidden = true; renameError.textContent = ""; }
          if (newName.length < 2) {
            if (renameError) {
              renameError.textContent = t("Informe um nome válido com pelo menos 2 caracteres.", "Podaj nazwę firmy (minimum 2 znaki).", "Enter a valid name (at least 2 characters).");
              renameError.hidden = false;
            }
            return;
          }
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = t("Salvando...", "Zapisywanie...", "Saving...");
          }
          try {
            const current = getAccountInfo();
            if (!current.onRenameWorkspace) throw new Error(t("Ação indisponível.", "Akcja niedostępna.", "Action unavailable."));
            const res = await current.onRenameWorkspace(newName);
            const updated = getAccountInfo();
            if (workspaceLabelEl) {
              workspaceLabelEl.textContent = `${updated.workspaceName}${updated.workspaceRole ? ` · ${updated.workspaceRole}` : ""}`;
            }
            if (renameInput) renameInput.value = updated.workspaceName;
            if (res && res.canChangeName === false) {
              closeActiveDialog();
              openAccount(trigger, { focusRename: false });
              return;
            }
            renameForm.hidden = true;
          } catch (error) {
            if (renameError) {
              renameError.textContent = error?.message || t("Não foi possível alterar o nome.", "Nie udało się zmienić nazwy.", "Could not rename workspace.");
              renameError.hidden = false;
            }
          } finally {
            if (submitBtn && document.contains(submitBtn)) {
              submitBtn.disabled = !getAccountInfo().canChangeName;
              submitBtn.textContent = t("Salvar", "Zapisz", "Save");
            }
          }
        });
        const logoutBtn = backdrop.querySelector("[data-logout]");
        const errorBox = backdrop.querySelector("#utilityLogoutError");
        logoutBtn?.addEventListener("click", async () => {
          logoutBtn.disabled = true;
          logoutBtn.textContent = t("A terminar sessão...", "Wylogowywanie...");
          if (errorBox) {
            errorBox.hidden = true;
            errorBox.textContent = "";
          }
          try {
            if (typeof window.BookingAuthUI?.signOut === "function") {
              await window.BookingAuthUI.signOut();
            } else {
              throw new Error(t("Serviço de autenticação indisponível.", "Usługa logowania jest chwilowo niedostępna."));
            }
            closeActiveDialog();
          } catch (error) {
            logoutBtn.disabled = false;
            logoutBtn.textContent = t("Terminar sessão", "Wyloguj się");
            if (errorBox) {
              errorBox.textContent = error?.message || t("Não foi possível terminar a sessão. Tente novamente.", "Nie udało się wylogować. Spróbuj ponownie.");
              errorBox.hidden = false;
            }
          }
        });
      }
    });
  }

  $("#helpButton")?.addEventListener("click", () => openHelp($("#helpButton")));
  $("#notificationsButton")?.addEventListener("click", () => openNotifications($("#notificationsButton")));
  $("#topAccountButton")?.addEventListener("click", () => openAccount($("#topAccountButton")));

  const sidebarProfile = $("#sidebarProfile") || $(".profile");
  if (sidebarProfile) {
    sidebarProfile.setAttribute("role", "button");
    sidebarProfile.setAttribute("tabindex", "0");
    sidebarProfile.setAttribute("aria-label", "Abrir menu da conta");
    sidebarProfile.setAttribute("aria-haspopup", "dialog");
    sidebarProfile.addEventListener("click", (event) => {
      if (event.target.closest("#logoutButton")) return;
      openAccount(sidebarProfile);
    });
    sidebarProfile.addEventListener("keydown", (event) => {
      if ((event.key === "Enter" || event.key === " ") && !event.target.closest("#logoutButton")) {
        event.preventDefault();
        openAccount(sidebarProfile);
      }
    });
  }

  updateNotificationIndicator();

  window.BookingDashboardControls = Object.freeze({
    openNotifications,
    openAccount,
    openHelp,
    closeActiveDialog,
    setAccountContext(next = {}) {
      accountContext = {
        ...accountContext,
        ...next
      };
    },
    setNotifications(items = []) {
      notifications = Array.isArray(items) ? items.filter((item) => item && item.id && item.title) : [];
      updateNotificationIndicator();
    },
    reset() {
      closeActiveDialog();
      accountContext = {
        name: "",
        email: "",
        initials: "",
        workspaceName: "",
        workspaceRole: "",
        tenantId: "",
        canManageWorkspace: false,
        canChangeName: true,
        nameChangeNextAllowedAt: null,
        nameChangeDaysRemaining: 0,
        isPlatformAdmin: false,
        onRenameWorkspace: null,
        authenticated: false
      };
      notifications = [];
      readNotificationIds.clear();
      updateNotificationIndicator();
    }
  });
})();
