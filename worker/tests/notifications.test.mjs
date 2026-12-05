import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { buildAdminWebhookPayload, sendAdminAlert } from "../src/notifications.js";
import { setupMockBackend } from "./mock-backend.mjs";

const ORIGIN = "https://preview.alansm-booking-preview.pages.dev";

async function callApi(path, body, token, env, ctx) {
  return worker.fetch(new Request(`https://api.example/api/${path}`, {
    method: "POST",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      Origin: ORIGIN,
      "content-type": "application/json"
    },
    body: JSON.stringify(body || {})
  }), env, ctx);
}

test("notifications: buildAdminWebhookPayload formats registration, tenant_created, and pix_reported events", () => {
  const env = { ADMIN_NOTIFY_EMAIL: "alanpkmorais@gmail.com", ADMIN_NOTIFY_WEBHOOK_KEY: "secret-key" };

  const reg = buildAdminWebhookPayload(env, {
    kind: "registration",
    userName: "João Silva",
    userEmail: "joao@barbearia.com",
    businessName: "Barbearia Central",
    slug: "barbearia-central"
  });
  assert.equal(reg.action, "createLead");
  assert.equal(reg.key, "secret-key");
  assert.equal(reg.target_email, "alanpkmorais@gmail.com");
  assert.match(reg.origem, /Novo Cadastro/i);
  assert.match(reg.message, /barbearia-central/);

  const tenant = buildAdminWebhookPayload(env, {
    kind: "tenant_created",
    userName: "João Silva",
    userEmail: "joao@barbearia.com",
    businessName: "Barbearia Central",
    slug: "barbearia-central",
    trialEndsAt: "2026-12-12T12:00:00.000Z"
  });
  assert.match(tenant.origem, /Nova Empresa Ativada/i);
  assert.match(tenant.message, /alansmsolutions\.com\/bookei\/\?s=barbearia-central/);

  const pix = buildAdminWebhookPayload(env, {
    kind: "pix_reported",
    userName: "João Silva",
    userEmail: "joao@barbearia.com",
    businessName: "Barbearia Central",
    slug: "barbearia-central",
    txid: "ASMBARBEARIA01",
    note: "Pix enviado via Nubank"
  });
  assert.match(pix.origem, /AVISO DE PIX/i);
  assert.match(pix.message, /ASMBARBEARIA01/);
  assert.match(pix.message, /34776327880/);
});

test("notifications: sendAdminAlert skips silently when webhook URL is not configured", async () => {
  const result = await sendAdminAlert({}, { kind: "registration", userEmail: "a@b.com" });
  assert.equal(result.sent, false);
  assert.equal(result.reason, "not-configured");
});

test("notifications: notifyRegistration sends once per UID (deduplicated) and rejects unauthenticated calls", async () => {
  const backend = setupMockBackend();
  const webhookCalls = [];
  const env = {
    ...backend.env,
    ADMIN_NOTIFY_EMAIL: "alanpkmorais@gmail.com",
    ADMIN_NOTIFY_WEBHOOK_URL: "https://webhook.example/notify",
    ADMIN_NOTIFY_WEBHOOK_KEY: "test-secret"
  };

  const token = backend.createIdToken({ sub: "new-user-1", email: "novo@cliente.com", email_verified: false });
  backend.registerUser({ uid: "new-user-1", email: "novo@cliente.com", emailVerified: false, displayName: "Maria Costa" });

  const waitPromises = [];
  const ctx = { waitUntil: (p) => waitPromises.push(p) };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url) === "https://webhook.example/notify") {
      webhookCalls.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return backend.mockFetch(url, init);
  };

  try {
    // Unauthenticated call is rejected with 401
    const unauth = await callApi("notifyRegistration", { businessName: "Spam" }, null, env, ctx);
    assert.equal(unauth.status, 401);

    // First authenticated call sends webhook notification
    const first = await callApi("notifyRegistration", {
      displayName: "Maria Costa",
      businessName: "Studio Maria",
      slug: "studio-maria"
    }, token, env, ctx);
    assert.equal(first.status, 200);
    const firstBody = await first.json();
    assert.equal(firstBody.ok, true);
    assert.equal(firstBody.notified, true);
    await Promise.all(waitPromises);
    assert.equal(webhookCalls.length, 1);
    assert.equal(webhookCalls[0].target_email, "alanpkmorais@gmail.com");
    assert.equal(webhookCalls[0].email, "novo@cliente.com");
    assert.equal(webhookCalls[0].empresa, "Studio Maria");

    // Second call for same UID is deduplicated and does NOT send a duplicate email
    const second = await callApi("notifyRegistration", {
      displayName: "Maria Costa",
      businessName: "Studio Maria",
      slug: "studio-maria"
    }, token, env, ctx);
    assert.equal(second.status, 200);
    const secondBody = await second.json();
    assert.equal(secondBody.alreadyNotified, true);
    await Promise.all(waitPromises);
    assert.equal(webhookCalls.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("notifications: createTenant and reportPixPayment dispatch non-blocking webhook alerts", async () => {
  const backend = setupMockBackend();
  const webhookCalls = [];
  const env = {
    ...backend.env,
    ADMIN_NOTIFY_EMAIL: "alanpkmorais@gmail.com",
    ADMIN_NOTIFY_WEBHOOK_URL: "https://webhook.example/notify",
    ADMIN_NOTIFY_WEBHOOK_KEY: "test-secret"
  };

  const token = backend.createIdToken({ sub: "owner-notify", email: "dono@clinica.com", email_verified: true });
  backend.registerUser({ uid: "owner-notify", email: "dono@clinica.com", emailVerified: true, displayName: "Pedro Lima" });

  const waitPromises = [];
  const ctx = { waitUntil: (p) => waitPromises.push(p) };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url) === "https://webhook.example/notify") {
      webhookCalls.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return backend.mockFetch(url, init);
  };

  try {
    const created = await callApi("createTenant", {
      name: "Clínica Vida",
      slug: "clinica-vida",
      timezone: "America/Sao_Paulo",
      currency: "BRL"
    }, token, env, ctx);
    assert.equal(created.status, 200);
    const createdBody = await created.json();
    await Promise.all(waitPromises);
    assert.equal(webhookCalls.length, 1);
    assert.match(webhookCalls[0].origem, /Nova Empresa Ativada/i);
    assert.equal(webhookCalls[0].empresa, "Clínica Vida");

    const reported = await callApi("reportPixPayment", {
      tenantId: createdBody.tenant.tenantId,
      payerName: "Pedro Lima",
      note: "Pix às 09h"
    }, token, env, ctx);
    assert.equal(reported.status, 200);
    await Promise.all(waitPromises);
    assert.equal(webhookCalls.length, 2);
    assert.match(webhookCalls[1].origem, /AVISO DE PIX/i);
    assert.match(webhookCalls[1].message, /Pix às 09h/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
