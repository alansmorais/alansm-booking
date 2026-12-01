import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const controlsSrc = await readFile(new URL("../public/dashboard-controls.js", import.meta.url), "utf8");
const authSrc = await readFile(new URL("../public/auth.js", import.meta.url), "utf8");
const appSrc = await readFile(new URL("../public/app.js", import.meta.url), "utf8");

function createFakeElement(tag = "div", attrs = {}) {
  const listeners = new Map();
  const children = [];
  const classSet = new Set((attrs.className || "").split(/\s+/).filter(Boolean));
  const el = {
    tagName: tag.toUpperCase(),
    id: attrs.id || "",
    textContent: attrs.textContent || "",
    hidden: Boolean(attrs.hidden),
    disabled: false,
    dataset: { ...(attrs.dataset || {}) },
    attributes: new Map(),
    _innerHTML: "",
    get innerHTML() {
      return this._innerHTML;
    },
    set innerHTML(val) {
      this._innerHTML = String(val);
    },
    className: attrs.className || "",
    classList: {
      add: (...c) => c.forEach((x) => classSet.add(x)),
      remove: (...c) => c.forEach((x) => classSet.delete(x)),
      contains: (c) => classSet.has(c)
    },
    setAttribute(k, v) { this.attributes.set(k, String(v)); },
    getAttribute(k) { return this.attributes.get(k) ?? null; },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!listeners.has(type)) return;
      listeners.set(type, listeners.get(type).filter((x) => x !== fn));
    },
    dispatch(type, event = {}) {
      const evt = { target: this, preventDefault() {}, stopPropagation() {}, ...event };
      for (const fn of (listeners.get(type) || [])) fn(evt);
    },
    click() {
      this.dispatch("click", { target: this });
    },
    focus() { this._focused = true; },
    closest(sel) {
      if (sel === "#logoutButton" && this.id === "logoutButton") return this;
      return null;
    },
    querySelector(sel) {
      if (sel === "i" && this._dot) return this._dot;
      if (sel === "strong" && this._strong) return this._strong;
      if (sel === "small" && this._small) return this._small;
      if (sel === ".utility-close") return this._closeBtn || null;
      if (sel === "[data-logout]") return this._logoutBtn || null;
      if (sel === "#utilityLogoutError") return this._errBox || null;
      if (sel === ".utility-dialog-body") return this._dialogBody || null;
      if (sel === "[data-mark-all-read]") return this._markAllBtn || null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === "[data-close]") return this._closeBtns || [];
      if (sel === "[data-go-view]") return this._goViewBtns || [];
      if (sel === "[data-mark-read]") return this._markReadBtns || [];
      return [];
    },
    append(...nodes) { children.push(...nodes); },
    remove() { this._removed = true; },
    children
  };
  return el;
}

test("index.html wires notifications bell, top avatar, help card, sidebar profile and dashboard-controls script", () => {
  assert.match(html, /id="notificationsButton"/);
  assert.match(html, /id="notificationsDot"[^>]*hidden/);
  assert.match(html, /id="topAccountButton"/);
  assert.match(html, /id="helpButton"/);
  assert.match(html, /id="sidebarProfile"/);
  assert.match(html, /id="logoutButton"/);
  assert.ok(html.indexOf('src="./auth.js"') < html.indexOf('src="./dashboard-controls.js'));
});

test("auth.js exports shared Firebase signOut handler without deleting company data", () => {
  assert.match(authSrc, /window\.BookingAuthUI\s*=\s*Object\.freeze\(\{initialize,signOut:performSignOut/);
  assert.match(authSrc, /await auth\.signOut\(\)/);
  assert.match(authSrc, /disconnectFirebaseWorkspace/);
  assert.doesNotMatch(authSrc, /deleteDoc|deleteTenant/i);
});

test("app.js populates authenticated user name, real email, initials and real pending notifications", () => {
  assert.match(appSrc, /function syncAccountUI\(/);
  assert.match(appSrc, /email:session\.user\?\.email\|\|""/);
  assert.match(appSrc, /setAccountContext/);
  assert.match(appSrc, /setNotifications\?\.\(pendingNotifications\)/);
  assert.match(appSrc, /items\.filter\(a=>a\.status==="pending"\)/);
});

test("dashboard-controls.js includes all 6 required help guide topics and valid dashboard views", () => {
  const requiredViews = ["services", "professionals", "settings", "appointments", "clients", "public-page", "team"];
  for (const view of requiredViews) {
    assert.match(controlsSrc, new RegExp(`data-go-view="${view}"`), `Help guide must link to existing view "${view}"`);
  }
  assert.match(controlsSrc, /Configurar serviços, preços e durações/);
  assert.match(controlsSrc, /Registar profissionais/);
  assert.match(controlsSrc, /Configurar horários e disponibilidade/);
  assert.match(controlsSrc, /Gerir agendamentos e clientes/);
  assert.match(controlsSrc, /Configurar e partilhar a página de reservas/);
  assert.match(controlsSrc, /Convidar membros da equipa e gerir permissões/);
});

test("dashboard-controls runtime manages notifications empty/unread state, account logout loading/error, and Escape close", async () => {
  const dot = createFakeElement("i", { id: "notificationsDot", hidden: true });
  const notifBtn = createFakeElement("button", { id: "notificationsButton" });
  notifBtn._dot = dot;
  const topAccountBtn = createFakeElement("button", { id: "topAccountButton" });
  const helpBtn = createFakeElement("button", { id: "helpButton" });
  const sidebar = createFakeElement("aside", { id: "sidebar", className: "sidebar open" });
  const profile = createFakeElement("div", { id: "sidebarProfile", className: "profile" });
  profile._strong = createFakeElement("strong", { textContent: "Alan Morais" });
  profile._small = createFakeElement("small", { textContent: "alan@example.com" });
  const navViews = new Map();
  for (const v of ["services", "professionals", "settings", "appointments", "clients", "public-page", "team", "calendar"]) {
    navViews.set(v, createFakeElement("button", { dataset: { view: v } }));
  }

  let currentBackdrop = null;
  const docListeners = new Map();
  let signOutCalls = 0;
  let shouldFailSignOut = false;

  const sandbox = {
    window: {
      BookingAuthUI: {
        getCurrentUser: () => ({ displayName: "Alan Morais", email: "alan@example.com" }),
        async signOut() {
          signOutCalls++;
          if (shouldFailSignOut) throw new Error("Falha simulada");
          return { signedOut: true };
        }
      }
    },
    document: {
      activeElement: null,
      body: {
        append(node) {
          currentBackdrop = node;
          node._closeBtn = createFakeElement("button");
          node._logoutBtn = createFakeElement("button", { textContent: "Terminar sessão" });
          node._errBox = createFakeElement("p", { id: "utilityLogoutError", hidden: true });
          node._dialogBody = createFakeElement("div");
          node._closeBtns = [];
          node._goViewBtns = [];
          node._markReadBtns = [];
        }
      },
      contains: () => true,
      createElement(tag) { return createFakeElement(tag); },
      getElementById(id) {
        if (id === "sidebar") return sidebar;
        if (id === "notificationsDot") return dot;
        if (id === "notificationsButton") return notifBtn;
        if (id === "topAccountButton") return topAccountBtn;
        if (id === "helpButton") return helpBtn;
        if (id === "sidebarProfile") return profile;
        return null;
      },
      querySelector(sel) {
        if (sel === "#notificationsButton") return notifBtn;
        if (sel === "#notificationsDot") return dot;
        if (sel === "#topAccountButton") return topAccountBtn;
        if (sel === "#helpButton") return helpBtn;
        if (sel === "#sidebarProfile" || sel === ".profile") return profile;
        if (sel === ".profile strong") return profile._strong;
        if (sel === ".profile small") return profile._small;
        if (sel === ".utility-backdrop") return currentBackdrop;
        const m = sel.match(/^\.nav-item\[data-view="([^"]+)"\]$/);
        if (m) return navViews.get(m[1]) || null;
        return null;
      },
      addEventListener(type, fn) {
        if (!docListeners.has(type)) docListeners.set(type, []);
        docListeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        if (!docListeners.has(type)) return;
        docListeners.set(type, docListeners.get(type).filter((x) => x !== fn));
      }
    }
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(controlsSrc, sandbox);

  const controls = sandbox.window.BookingDashboardControls;
  assert.ok(controls, "BookingDashboardControls must be exposed");

  // 1. Empty notifications keeps dot hidden and renders honest empty state
  assert.equal(dot.hidden, true);
  notifBtn.click();
  assert.ok(currentBackdrop, "Notifications dialog should open");
  assert.match(currentBackdrop.innerHTML, /Não existem notificações novas/);
  assert.equal(sidebar.classList.contains("open"), false, "Opening dialog closes mobile sidebar");

  // 2. Real notifications show dot and list item
  controls.setNotifications([{ id: "n1", title: "Agendamento pendente", message: "Maria · Corte", view: "appointments", read: false }]);
  assert.equal(dot.hidden, false);
  notifBtn.click();
  assert.match(currentBackdrop.innerHTML, /Agendamento pendente/);
  assert.match(currentBackdrop.innerHTML, /Não lida/);

  // 3. Escape key closes dialog
  for (const fn of (docListeners.get("keydown") || [])) fn({ key: "Escape", preventDefault() {} });
  assert.equal(currentBackdrop._removed, true);

  // 4. Account menu displays real user name, email and handles logout failure gracefully
  controls.setAccountContext({ name: "Alan Morais", email: "alan@example.com", initials: "AM", workspaceName: "Barbearia Central", workspaceRole: "Proprietário", authenticated: true });
  topAccountBtn.click();
  assert.match(currentBackdrop.innerHTML, /Alan Morais/);
  assert.match(currentBackdrop.innerHTML, /alan@example\.com/);
  assert.match(currentBackdrop.innerHTML, /Terminar sessão/);

  shouldFailSignOut = true;
  currentBackdrop._logoutBtn.click();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(signOutCalls, 1);
  assert.equal(currentBackdrop._logoutBtn.disabled, false);
  assert.equal(currentBackdrop._errBox.hidden, false);
  assert.match(currentBackdrop._errBox.textContent, /Falha simulada/);

  // 5. Successful logout calls shared signOut and closes dialog
  shouldFailSignOut = false;
  currentBackdrop._logoutBtn.click();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(signOutCalls, 2);
  assert.equal(currentBackdrop._removed, true);

  // 6. Reset clears notifications and hides dot
  controls.reset();
  assert.equal(dot.hidden, true);
});
