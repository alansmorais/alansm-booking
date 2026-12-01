(() => {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const esc = (value) => String(value || "").replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  const showToast = (message) => {
    const toast = $("#toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    window.setTimeout(() => toast.classList.remove("show"), 3200);
  };
  const openDialog = (title, subtitle, body, actions = "") => {
    document.querySelector(".utility-backdrop")?.remove();
    const backdrop = document.createElement("div");
    backdrop.className = "utility-backdrop";
    backdrop.innerHTML = `
      <section class="utility-dialog" role="dialog" aria-modal="true" aria-labelledby="utilityTitle">
        <header class="utility-dialog-header"><div><h2 id="utilityTitle">${esc(title)}</h2><p>${esc(subtitle)}</p></div><button type="button" class="utility-close" aria-label="Fechar">×</button></header>
        <div class="utility-dialog-body">${body}</div>
        ${actions ? `<footer class="utility-dialog-actions">${actions}</footer>` : ""}
      </section>`;
    document.body.append(backdrop);
    const close = () => backdrop.remove();
    backdrop.querySelector(".utility-close").addEventListener("click", close);
    backdrop.addEventListener("click", (event) => { if (event.target === backdrop) close(); });
    backdrop.addEventListener("keydown", (event) => { if (event.key === "Escape") close(); });
    backdrop.querySelectorAll("[data-go-view]").forEach((button) => button.addEventListener("click", () => {
      const target = document.querySelector(`.nav-item[data-view="${button.dataset.goView}"]`);
      close();
      target?.click();
    }));
    backdrop.querySelector("[data-close]")?.addEventListener("click", close);
    backdrop.querySelector("[data-logout]")?.addEventListener("click", () => {
      close();
      $("#logoutButton")?.click();
    });
    backdrop.querySelector("button")?.focus();
    return backdrop;
  };

  const helpButton = $("#helpButton");
  helpButton?.addEventListener("click", () => {
    openDialog("Guia rápido do AlanSM Booking", "Comece por estas tarefas para configurar e utilizar a agenda da sua empresa.", `
      <div class="utility-guide-list">
        <article><span>01</span><div><strong>Configure os serviços</strong><p>Adicione cada serviço, preço e duração para que os horários sejam calculados corretamente.</p><button type="button" data-go-view="services">Abrir Serviços →</button></div></article>
        <article><span>02</span><div><strong>Adicione profissionais</strong><p>Cadastre os profissionais e configure quem pode atender cada serviço.</p><button type="button" data-go-view="professionals">Abrir Profissionais →</button></div></article>
        <article><span>03</span><div><strong>Organize a agenda</strong><p>Consulte a semana, acompanhe os agendamentos e mantenha os horários atualizados.</p><button type="button" data-go-view="calendar">Abrir Agenda semanal →</button></div></article>
        <article><span>04</span><div><strong>Partilhe a página de reservas</strong><p>Personalize o endereço público da empresa e partilhe o link com os seus clientes.</p><button type="button" data-go-view="public-page">Abrir Página de reservas →</button></div></article>
        <article><span>05</span><div><strong>Convide a sua equipa</strong><p>Adicione membros e defina os respetivos acessos ao espaço de trabalho.</p><button type="button" data-go-view="team">Abrir Equipe e acessos →</button></div></article>
      </div>`);
  });

  $("#notificationsButton")?.addEventListener("click", () => {
    openDialog("Notificações", "Avisos relacionados com a atividade desta empresa.", `
      <div class="utility-empty"><span>✓</span><strong>Está tudo em dia</strong><p>Não existem notificações novas para este espaço de trabalho.</p><button type="button" data-go-view="appointments">Ver agendamentos</button></div>`);
  });

  const openAccount = () => {
    const name = $(".profile strong")?.textContent?.trim() || "Utilizador";
    const email = $(".profile small")?.textContent?.trim() || "Conta autenticada";
    openDialog("A sua conta", "Sessão e espaço de trabalho atuais.", `
      <div class="utility-account"><div class="utility-account-avatar">${esc((name.slice(0, 2) || "AS").toUpperCase())}</div><div><strong>${esc(name)}</strong><small>${esc(email)}</small></div></div>
      <p class="utility-account-note">Para sair desta conta neste dispositivo, utilize o botão abaixo. Os dados e agendamentos da empresa não serão apagados.</p>`,
      '<button type="button" class="utility-secondary" data-close>Fechar</button><button type="button" class="utility-danger" data-logout>Terminar sessão</button>');
  };
  $("#topAccountButton")?.addEventListener("click", openAccount);
  $(".profile")?.addEventListener("click", (event) => {
    if (event.target.closest("#logoutButton")) return;
    openAccount();
  });
  $(".profile")?.setAttribute("role", "button");
  $(".profile")?.setAttribute("tabindex", "0");
  $(".profile")?.setAttribute("aria-label", "Abrir opções da conta");
  $(".profile")?.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && !event.target.closest("#logoutButton")) {
      event.preventDefault();
      openAccount();
    }
  });
})();