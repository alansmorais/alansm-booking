(() => {
  "use strict";

  if (window.__bookingDashboardControlsBound) return;
  window.__bookingDashboardControlsBound = true;

  const $ = (selector) => document.querySelector(selector);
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
          <strong>Está tudo em dia</strong>
          <p>Não existem notificações novas para este espaço de trabalho.</p>
          <button type="button" class="utility-link-btn" data-go-view="appointments">Ver agendamentos →</button>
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
            <span class="utility-notif-status">${isRead ? "Lida" : "Não lida"}</span>
          </div>
          <p>${esc(item.message)}</p>
          <div class="utility-notif-actions">
            ${item.view ? `<button type="button" class="utility-link-btn" data-go-view="${esc(item.view)}">Abrir ${esc(item.viewLabel || "secção")} →</button>` : ""}
            ${!isRead ? `<button type="button" class="utility-link-btn" data-mark-read="${esc(item.id)}">Marcar como lida</button>` : ""}
          </div>
        </article>`;
    }).join("");
    return `
      ${unread > 0 ? `<div class="utility-notif-toolbar"><span>${unread} ${unread === 1 ? "notificação não lida" : "notificações não lidas"}</span><button type="button" class="utility-link-btn" data-mark-all-read>Marcar todas como lidas</button></div>` : ""}
      <div class="utility-notif-list">${listHtml}</div>`;
  }

  function openNotifications(trigger = $("#notificationsButton")) {
    return openDialog({
      title: "Notificações",
      subtitle: "Avisos reais relacionados com a atividade desta empresa.",
      body: renderNotificationsBody(),
      actions: '<button type="button" class="utility-secondary" data-close>Fechar</button>',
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
      title: "Guia rápido do AlanSM Booking",
      subtitle: "Siga estes passos para configurar e gerir a agenda da sua empresa.",
      body: `
        <div class="utility-guide-list">
          <article>
            <span>01</span>
            <div>
              <strong>Configurar serviços, preços e durações</strong>
              <p>Cadastre cada serviço com o tempo de duração e o valor corretos para que os horários disponíveis sejam calculados automaticamente.</p>
              <div class="utility-guide-links">
                <button type="button" class="utility-link-btn" data-go-view="services">Abrir Serviços →</button>
              </div>
            </div>
          </article>
          <article>
            <span>02</span>
            <div>
              <strong>Registar profissionais</strong>
              <p>Adicione os profissionais da sua equipa para organizar a agenda individual e permitir reservas na página pública.</p>
              <div class="utility-guide-links">
                <button type="button" class="utility-link-btn" data-go-view="professionals">Abrir Profissionais →</button>
              </div>
            </div>
          </article>
          <article>
            <span>03</span>
            <div>
              <strong>Configurar horários e disponibilidade</strong>
              <p>Defina o horário de funcionamento da empresa, pausas, feriados, folgas e bloqueios pontuais na agenda.</p>
              <div class="utility-guide-links">
                <button type="button" class="utility-link-btn" data-go-view="settings">Abrir Configurações →</button>
              </div>
            </div>
          </article>
          <article>
            <span>04</span>
            <div>
              <strong>Gerir agendamentos e clientes</strong>
              <p>Acompanhe reservas na agenda semanal, atualize o estado dos atendimentos e consulte a base de clientes da empresa.</p>
              <div class="utility-guide-links">
                <button type="button" class="utility-link-btn" data-go-view="appointments">Abrir Agendamentos →</button>
                <button type="button" class="utility-link-btn" data-go-view="clients">Abrir Clientes →</button>
                <button type="button" class="utility-link-btn" data-go-view="calendar">Agenda semanal →</button>
              </div>
            </div>
          </article>
          <article>
            <span>05</span>
            <div>
              <strong>Configurar e partilhar a página de reservas</strong>
              <p>Personalize a identidade visual, ajuste o endereço público e partilhe o link para os seus clientes reservarem online.</p>
              <div class="utility-guide-links">
                <button type="button" class="utility-link-btn" data-go-view="public-page">Abrir Página de reservas →</button>
              </div>
            </div>
          </article>
          <article>
            <span>06</span>
            <div>
              <strong>Convidar membros da equipa e gerir permissões</strong>
              <p>Envie convites por e-mail e controle o perfil de acesso de cada colaborador no espaço de trabalho.</p>
              <div class="utility-guide-links">
                <button type="button" class="utility-link-btn" data-go-view="team">Abrir Equipe e acessos →</button>
              </div>
            </div>
          </article>
        </div>`,
      actions: '<button type="button" class="utility-secondary" data-close>Fechar guia</button>',
      trigger
    });
  }

  function openAccount(trigger = $("#topAccountButton")) {
    const info = getAccountInfo();
    const workspaceMeta = info.workspaceName
      ? `<div class="utility-account-workspace"><span>Espaço atual</span><strong>${esc(info.workspaceName)}${info.workspaceRole ? ` · ${esc(info.workspaceRole)}` : ""}</strong></div>`
      : "";
    return openDialog({
      title: "A sua conta",
      subtitle: "Dados da sessão autenticada e atalhos do espaço de trabalho.",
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
          <button type="button" class="utility-secondary" data-go-view="settings">⚙ Configurações da agenda</button>
          <button type="button" class="utility-secondary" data-go-view="team">♙ Equipe e acessos</button>
        </div>
        <p class="utility-account-note">Ao terminar a sessão, sairá apenas deste dispositivo. Os dados da empresa, serviços, profissionais e agendamentos permanecem intactos.</p>
        <p class="utility-error" id="utilityLogoutError" role="alert" hidden></p>`,
      actions: '<button type="button" class="utility-secondary" data-close>Fechar</button><button type="button" class="utility-danger" data-logout>Terminar sessão</button>',
      trigger,
      onMount: (backdrop) => {
        const logoutBtn = backdrop.querySelector("[data-logout]");
        const errorBox = backdrop.querySelector("#utilityLogoutError");
        logoutBtn?.addEventListener("click", async () => {
          logoutBtn.disabled = true;
          logoutBtn.textContent = "A terminar sessão...";
          if (errorBox) {
            errorBox.hidden = true;
            errorBox.textContent = "";
          }
          try {
            if (typeof window.BookingAuthUI?.signOut === "function") {
              await window.BookingAuthUI.signOut();
            } else {
              throw new Error("Serviço de autenticação indisponível.");
            }
            closeActiveDialog();
          } catch (error) {
            logoutBtn.disabled = false;
            logoutBtn.textContent = "Terminar sessão";
            if (errorBox) {
              errorBox.textContent = error?.message || "Não foi possível terminar a sessão. Tente novamente.";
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
        authenticated: false
      };
      notifications = [];
      readNotificationIds.clear();
      updateNotificationIndicator();
    }
  });
})();
