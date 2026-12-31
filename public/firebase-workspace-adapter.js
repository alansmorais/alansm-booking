(() => {
  "use strict";

  function createFirebaseWorkspaceAdapter({ functions = null, httpsCallable = null, authAdapter, apiBaseUrl = "" } = {}) {
    const workerBase = String(apiBaseUrl || window.BOOKING_API_BASE_URL || "").trim().replace(/\/$/, "");
    const useWorker = Boolean(workerBase);
    if (!authAdapter || (authAdapter.mode !== "firebase" && !(useWorker && authAdapter.mode === "demo")) ||
        (!useWorker && (!functions || typeof httpsCallable !== "function"))) {
      throw new TypeError("Configure o Worker API e a autenticação Firebase.");
    }

    let selectedTenantId = null;

    async function invoke(name, payload = {}) {
      if (useWorker) {
        const publicOperations = new Set(["getPublicBookingPage", "getPublicAvailability", "createPublicAppointment", "getPublicAppointment", "cancelPublicAppointment", "joinWaitlist"]);
        const forceRefreshOperations = new Set(["createTenant", "acceptMemberInvitation"]);
        const headers = { "content-type": "application/json" };
        if (!publicOperations.has(name)) {
          const user = authAdapter.getCurrentUser();
          if (!user || typeof user.getIdToken !== "function") throw new Error("Faça login para continuar.");
          headers.Authorization = "Bearer " + await user.getIdToken(forceRefreshOperations.has(name));
        }
        const response = await fetch(workerBase + "/api/" + encodeURIComponent(name), {
          method: "POST", headers, body: JSON.stringify(payload)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const rawMessage = data?.error?.message || "Não foi possível concluir a operação.";
          const translated = window.BookingI18n?.translateError ? window.BookingI18n.translateError(rawMessage) : rawMessage;
          const error = new Error(translated);
          error.code = data?.error?.code || "internal"; error.status = response.status; throw error;
        }
        return data;
      }
      const call = httpsCallable(functions, name);
      const response = await call(payload);
      return response.data;
    }

    async function getSession() {
      const user = authAdapter.getCurrentUser();
      if (!user) throw new Error("Faça login para carregar as suas empresas.");
      const session = await invoke("getSession");
      const tenants = Array.isArray(session?.tenants) ? session.tenants : [];
      if (!tenants.some((tenant) => tenant.tenantId === selectedTenantId)) {
        selectedTenantId = tenants.length === 1 ? tenants[0].tenantId : null;
      }
      return { ...session, tenants };
    }

    async function selectTenant(tenantId) {
      const id = String(tenantId || "").trim();
      if (!id) throw new Error("Selecione uma empresa.");
      const session = await getSession();
      const tenant = session.tenants.find((item) => item.tenantId === id);
      if (!tenant) throw new Error("Não tem acesso a esta empresa.");
      selectedTenantId = id;
      return tenant;
    }

    async function requireSelectedTenant(tenantId) {
      const requestedId = String(tenantId || "").trim();
      const session = await getSession();
      if (requestedId && requestedId !== selectedTenantId) {
        if (selectedTenantId) {
          throw new Error("A empresa selecionada mudou. Atualize o espaço de trabalho.");
        }
        const allowed = session.tenants.some((item) => item.tenantId === requestedId);
        if (!allowed) throw new Error("Não tem acesso a esta empresa.");
        selectedTenantId = requestedId;
      }
      if (!selectedTenantId) throw new Error("Selecione uma empresa.");
      if (!session.tenants.some((item) => item.tenantId === selectedTenantId)) {
        selectedTenantId = null;
        throw new Error("Não tem acesso a esta empresa.");
      }
      return selectedTenantId;
    }

    return Object.freeze({
      mode: useWorker ? "worker" : "firebase",
      async getSession() {
        return getSession();
      },
      async selectTenant(tenantId) {
        return selectTenant(tenantId);
      },
      getSelectedTenantId() {
        return selectedTenantId;
      },
      async createTenant(input) {
        const user = authAdapter.getCurrentUser();
        if (!user) throw new Error("Faça login para criar uma empresa.");
        if (user.emailVerified !== true) {
          throw new Error("Confirme o seu e-mail antes de criar uma empresa.");
        }
        const result = await invoke("createTenant", input);
        const created = result?.tenant;
        if (created?.tenantId) {
          selectedTenantId = created.tenantId;
        }
        return result;
      },
      async acceptInvitation({ tenantId, token } = {}) {
        const id = String(tenantId || "").trim();
        const invitationToken = String(token || "").trim();
        if (!id || id.length > 128) throw new Error("Convite inválido.");
        if (invitationToken.length < 32 || invitationToken.length > 128) {
          throw new Error("Convite inválido.");
        }
        const user = authAdapter.getCurrentUser();
        if (!user) throw new Error("Faça login para aceitar o convite.");
        if (user.emailVerified !== true) {
          throw new Error("Confirme o seu e-mail antes de aceitar o convite.");
        }
        return invoke("acceptMemberInvitation", { tenantId: id, token: invitationToken });
      },
      async getMembers({ tenantId } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("getTenantMembers", { tenantId: id });
      },
      async inviteMember({ tenantId, email, role } = {}) {
        const id = await requireSelectedTenant(tenantId);
        const normalizedEmail = String(email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
          throw new Error("Informe um e-mail válido.");
        }
        if (!["admin", "staff"].includes(role)) throw new Error("Perfil de acesso inválido.");
        return invoke("createMemberInvitation", { tenantId: id, email: normalizedEmail, role });
      },
      async updateMember({ tenantId, memberUid, role, status } = {}) {
        const id = await requireSelectedTenant(tenantId);
        const uid = String(memberUid || "").trim();
        if (!uid) throw new Error("Membro inválido.");
        if (!["admin", "staff"].includes(role) || !["active", "suspended"].includes(status)) {
          throw new Error("Perfil ou estado de acesso inválido.");
        }
        return invoke("updateMemberAccess", { tenantId: id, memberUid: uid, role, status });
      },
      async getCatalog({ tenantId } = {}) {
        return invoke("getTenantCatalog", { tenantId: await requireSelectedTenant(tenantId) });
      },
      async getClients({ tenantId } = {}) {
        return invoke("getTenantClients", { tenantId: await requireSelectedTenant(tenantId) });
      },
      async saveClient({ tenantId, clientId = "", name, phone = "", email = "", notes = "", status = "active" } = {}) {
        const id = await requireSelectedTenant(tenantId);
        const normalizedName = String(name || "").trim();
        const normalizedPhone = String(phone || "").trim();
        const normalizedEmail = String(email || "").trim().toLowerCase();
        const normalizedNotes = String(notes || "").trim();
        if (!["active", "inactive"].includes(status)) throw new Error("Estado do cliente inválido.");
        if (status === "active" && normalizedName.length < 2) throw new Error("Informe o nome do cliente.");
        if (normalizedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new Error("Informe um e-mail válido.");
        if (normalizedPhone && !/^[+0-9() .-]{7,30}$/.test(normalizedPhone)) throw new Error("Informe um telefone válido.");
        return invoke("saveTenantClient", {
          tenantId: id, ...(clientId ? { clientId: String(clientId) } : {}),
          name: normalizedName, phone: normalizedPhone, email: normalizedEmail,
          notes: normalizedNotes, status
        });
      },
      async saveCatalogItem({ tenantId, kind, itemId = "", name, bio, durationMinutes, priceMinor, currency, color, status = "active" } = {}) {
        const id = await requireSelectedTenant(tenantId);
        if (!["service", "professional"].includes(kind)) throw new Error("Tipo de cadastro inválido.");
        if (!["active", "inactive"].includes(status)) throw new Error("Estado do cadastro inválido.");
        const normalizedName = String(name || "").trim();
        if (status === "active" && normalizedName.length < 2) throw new Error("Informe um nome válido.");
        const payload = { tenantId: id, kind, status, ...(itemId ? { itemId: String(itemId) } : {}) };
        if (normalizedName) payload.name = normalizedName;
        if (kind === "service" && status === "active") {
          if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 480 || durationMinutes % 5 !== 0 ||
              !Number.isSafeInteger(priceMinor) || priceMinor < 0 || !/^[A-Z]{3}$/.test(String(currency || ""))) {
            throw new Error("Duração, preço ou moeda do serviço inválidos.");
          }
          Object.assign(payload, { durationMinutes, priceMinor, currency: String(currency).toUpperCase() });
        }
        if (kind === "professional") {
          if (color !== undefined) {
            if (!/^#[0-9a-fA-F]{6}$/.test(String(color))) throw new Error("Cor inválida.");
            payload.color = String(color);
          }
          if (bio !== undefined) {
            payload.bio = String(bio || "").trim().slice(0, 120);
          }
        }
        return invoke("saveCatalogItem", payload);
      },
      async getAgenda({ tenantId, startAtMs, endAtMs, professionalId = "" } = {}) {
        const id = await requireSelectedTenant(tenantId);
        if (!Number.isSafeInteger(startAtMs) || !Number.isSafeInteger(endAtMs) ||
            endAtMs <= startAtMs) {
          throw new Error("Informe um intervalo válido para a agenda.");
        }
        return invoke("getAgendaAppointments", {
          tenantId: id, startAtMs, endAtMs, ...(professionalId ? { professionalId } : {})
        });
      },
      async getScheduleSettings({ tenantId } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("getScheduleSettings", { tenantId: id });
      },
      async saveScheduleSettings({ tenantId, scope = "company", professionalId = "", days } = {}) {
        const id = await requireSelectedTenant(tenantId);
        if (!["company", "professional"].includes(scope)) throw new Error("Âmbito de horários inválido.");
        if (scope === "professional" && !professionalId) throw new Error("Selecione o profissional.");
        if (!days || typeof days !== "object") throw new Error("Horários inválidos.");
        return invoke("saveScheduleSettings", {
          tenantId: id, scope, professionalId, days
        });
      },
      async saveScheduleException({ tenantId, kind, professionalId = "", startDate, endDate, reason } = {}) {
        const id = await requireSelectedTenant(tenantId);
        if (!["companyClosure", "professionalAbsence"].includes(kind)) throw new Error("Tipo de exceção inválido.");
        if (!startDate) throw new Error("Data de início obrigatória.");
        return invoke("saveScheduleException", {
          tenantId: id, kind, professionalId, startDate, endDate: endDate || startDate, reason: reason || ""
        });
      },
      async saveScheduleBlock({ tenantId, blockId = "", date, start, end, professionalId = "", reason = "", remove = false } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("saveScheduleBlock", {
          tenantId: id, blockId, date, start, end, professionalId, reason, remove
        });
      },
      async createAppointment({ tenantId, professionalId, serviceId, clientId, startAtMs, notes = "", idempotencyKey } = {}) {
        const id = await requireSelectedTenant(tenantId);
        if (!professionalId || !serviceId || !clientId || !startAtMs) {
          throw new Error("Preencha todos os campos do agendamento.");
        }
        const key = idempotencyKey || `appt-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        return invoke("createAppointment", {
          tenantId: id, professionalId, serviceId, clientId, startAtMs, notes, idempotencyKey: key
        });
      },
      async cancelAppointment({ tenantId, appointmentId, reason = "" } = {}) {
        const id = await requireSelectedTenant(tenantId);
        if (!appointmentId) throw new Error("Identificador do agendamento obrigatório.");
        return invoke("cancelAppointment", {
          tenantId: id, appointmentId, reason
        });
      },
      async updateAppointmentStatus({ tenantId, appointmentId, status } = {}) {
        const id = await requireSelectedTenant(tenantId);
        if (!appointmentId || !status) throw new Error("Agendamento e estado são obrigatórios.");
        return invoke("updateAppointmentStatus", {
          tenantId: id, appointmentId, status
        });
      },
      async updateTenantSlug({ tenantId, slug } = {}) {
        const id = await requireSelectedTenant(tenantId);
        const normalized = String(slug || "").trim().toLowerCase();
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized) || normalized.length < 3 || normalized.length > 40) {
          throw new Error("Use de 3 a 40 caracteres: letras minúsculas, números e hífens.");
        }
        return invoke("updateTenantSlug", { tenantId: id, slug: normalized });
      },
      async updateTenantBranding({ tenantId, branding } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("updateTenantBranding", { tenantId: id, branding });
      },
      async updateTenantName({ tenantId, name } = {}) {
        const id = await requireSelectedTenant(tenantId);
        const normalized = String(name || "").trim().replace(/\s+/g, " ");
        if (normalized.length < 2 || normalized.length > 80) {
          throw new Error("Informe um nome de empresa válido com 2 a 80 caracteres.");
        }
        return invoke("updateTenantName", { tenantId: id, name: normalized });
      },
      async getBillingStatus({ tenantId } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("getBillingStatus", { tenantId: id });
      },
      async notifyRegistration({ displayName = "", businessName = "", slug = "", market = "" } = {}) {
        return invoke("notifyRegistration", {
          displayName: String(displayName || "").trim(),
          businessName: String(businessName || "").trim(),
          slug: String(slug || "").trim(),
          market: String(market || window.BookingI18n?.market || "br").trim().toLowerCase()
        });
      },
      async sendVerificationEmail({ lang = "", market = "", name = "" } = {}) {
        return invoke("sendVerificationEmail", {
          lang: String(lang || "").trim().toLowerCase(),
          market: String(market || window.BookingI18n?.market || "br").trim().toLowerCase(),
          name: String(name || "").trim()
        });
      },
      async reportPixPayment({ tenantId, payerName, note = "" } = {}) {
        const id = await requireSelectedTenant(tenantId);
        const cleanPayer = String(payerName || "").trim();
        if (cleanPayer.length < 2) {
          throw new Error(window.BookingI18n?.isPl ? "Podaj imię i nazwisko nadawcy przelewu BLIK." : "Informe o nome do titular que fez o Pix.");
        }
        return invoke("reportPixPayment", { tenantId: id, payerName: cleanPayer, note: String(note || "").trim() });
      },
      async createAsaasPixSubscription({ tenantId, planId, cpfCnpj, payerName = "", mobilePhone = "" } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("createAsaasPixSubscription", {
          tenantId: id,
          planId: String(planId || "").trim(),
          cpfCnpj: String(cpfCnpj || "").replace(/\D+/g, ""),
          payerName: String(payerName || "").trim(),
          mobilePhone: String(mobilePhone || "").replace(/\D+/g, "")
        });
      },
      async createStripeCheckoutSession({ tenantId, currency = "BRL", tier = "solo", returnUrl = "" } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("createStripeCheckoutSession", {
          tenantId: id,
          currency: String(currency || "BRL").trim().toUpperCase(),
          tier: String(tier || "solo").trim().toLowerCase(),
          returnUrl: String(returnUrl || window.location.origin + window.location.pathname)
        });
      },
      async createStripePortalSession({ tenantId, returnUrl = "" } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("createStripePortalSession", {
          tenantId: id,
          returnUrl: String(returnUrl || window.location.origin + window.location.pathname)
        });
      },
      async adminListTenants() {
        return invoke("adminListTenants", {});
      },
      async adminUpdateSubscription({ tenantId, action, days = 30, planId = "founder-20", note = "" } = {}) {
        const id = String(tenantId || "").trim();
        if (!id) throw new Error("Empresa inválida.");
        return invoke("adminUpdateSubscription", { tenantId: id, action, days, planId, note });
      },
      async getPublicBookingPage({ slug } = {}) {
        if (!slug) throw new Error("Endereço da empresa obrigatório.");
        return invoke("getPublicBookingPage", { slug });
      },
      async getPublicAvailability({ slug, serviceId = "", professionalId = "", date } = {}) {
        if (!slug || !date) throw new Error("Dados da consulta incompletos.");
        return invoke("getPublicAvailability", { slug, ...(serviceId ? { serviceId } : {}), professionalId, date });
      },
      async createPublicAppointment({ slug, serviceId, professionalId = "", startAtMs, clientName, clientPhone, clientEmail = "", notes = "", intakeAnswers, consentAccepted, idempotencyKey } = {}) {
        if (!slug || !serviceId || !startAtMs || !clientName || !clientPhone) {
          throw new Error("Preencha todos os dados obrigatórios da reserva.");
        }
        const key = idempotencyKey || `pub-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        const payload = { slug, serviceId, professionalId, startAtMs, clientName, clientPhone, clientEmail, notes, idempotencyKey: key };
        if (Array.isArray(intakeAnswers)) payload.intakeAnswers = intakeAnswers;
        if (typeof consentAccepted === "boolean") payload.consentAccepted = consentAccepted;
        return invoke("createPublicAppointment", payload);
      },
      async getPublicAppointment({ tenantId, appointmentId, token } = {}) {
        if (!tenantId || !appointmentId || !token) throw new Error("Invalid booking link.");
        return invoke("getPublicAppointment", { tenantId, appointmentId, token });
      },
      async cancelPublicAppointment({ tenantId, appointmentId, token } = {}) {
        if (!tenantId || !appointmentId || !token) throw new Error("Invalid booking link.");
        return invoke("cancelPublicAppointment", { tenantId, appointmentId, token });
      },
      async joinWaitlist({ slug, serviceId, professionalId = "", date, clientName, clientEmail, clientPhone = "", lang = "" } = {}) {
        if (!slug || !serviceId || !date || !clientName || !clientEmail) {
          throw new Error("Fill in your name, email, and date to join the waitlist.");
        }
        return invoke("joinWaitlist", { slug, serviceId, professionalId, date, clientName, clientEmail, clientPhone, lang });
      },
      async getNotificationSettings({ tenantId } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("getNotificationSettings", { tenantId: id });
      },
      async saveNotificationSettings({ tenantId, remindersEnabled, reminderHoursBefore, cancellationCutoffHours, whatsappReminders, language } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("saveNotificationSettings", { tenantId: id, remindersEnabled, reminderHoursBefore, cancellationCutoffHours, whatsappReminders, language });
      },
      async getIntakeSettings({ tenantId } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("getIntakeSettings", { tenantId: id });
      },
      async saveIntakeSettings({ tenantId, enabled, consentRequired, consentText, questions } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("saveIntakeSettings", { tenantId: id, enabled, consentRequired, consentText, questions });
      },
      async saveAppointmentNotes({ tenantId, appointmentId, notes = "" } = {}) {
        const id = await requireSelectedTenant(tenantId);
        if (!appointmentId) throw new Error("Appointment ID is required.");
        return invoke("saveAppointmentNotes", { tenantId: id, appointmentId, notes });
      },
      async getTenantWaitlist({ tenantId } = {}) {
        const id = await requireSelectedTenant(tenantId);
        return invoke("getTenantWaitlist", { tenantId: id });
      }
    });
  }

  window.BookingFirebaseWorkspace = Object.freeze({ createFirebaseWorkspaceAdapter });
})();
