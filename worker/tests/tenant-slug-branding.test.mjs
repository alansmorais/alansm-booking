import test from "node:test";
import assert from "node:assert/strict";
import { updateTenantSlug, updateTenantBranding, updateTenantName } from "../src/onboarding.js";

function makeDoc(name, fieldsObj) {
  const fields = {};
  for (const [k, v] of Object.entries(fieldsObj)) {
    if (typeof v === "string") fields[k] = { stringValue: v };
    else if (typeof v === "boolean") fields[k] = { booleanValue: v };
  }
  return { name: `projects/gen-lang-client-0623364466/databases/(default)/documents/${name}`, fields };
}

test("onboarding: updateTenantSlug updates custom booking slug without double-decoding Firestore fields", async () => {
  const origFetch = globalThis.fetch;
  let commitBody = null;

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("identitytoolkit.googleapis.com")) {
      return new Response(JSON.stringify({ users: [{ localId: "uid-1", email: "owner@bookei.app", emailVerified: true }] }), { status: 200 });
    }
    if (u.includes(":beginTransaction")) {
      return new Response(JSON.stringify({ transaction: "tx-slug" }), { status: 200 });
    }
    if (u.includes(":rollback")) {
      return new Response("{}", { status: 200 });
    }
    if (u.includes(":batchGet")) {
      const reqBody = JSON.parse(init.body || "{}");
      const out = (reqBody.documents || []).map((docPath) => {
        if (docPath.endsWith("tenants/t-1")) {
          return { found: makeDoc("tenants/t-1", { status: "active", slug: "maryjna-gaj-poland" }) };
        }
        if (docPath.endsWith("members/uid-1")) {
          return { found: makeDoc("tenants/t-1/members/uid-1", { status: "active", role: "owner" }) };
        }
        return { missing: docPath };
      });
      return new Response(JSON.stringify(out), { status: 200 });
    }
    if (u.includes(":commit")) {
      commitBody = JSON.parse(init.body || "{}");
      return new Response(JSON.stringify({ writeResults: [{}, {}, {}] }), { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };

  try {
    const env = { FIREBASE_WEB_API_KEY: "test-key", getGoogleAccessToken: async () => "tok" };
    const res = await updateTenantSlug(
      { sub: "uid-1", __idToken: "id-tok" },
      { tenantId: "t-1", slug: "adminbookei" },
      env
    );
    assert.equal(res.ok, true);
    assert.equal(res.slug, "adminbookei");
    assert.equal(res.previousSlug, "maryjna-gaj-poland");
    assert.ok(commitBody && commitBody.writes.length === 3);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("onboarding: updateTenantBranding saves branding without double-decoding Firestore fields", async () => {
  const origFetch = globalThis.fetch;
  let commitBody = null;

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("identitytoolkit.googleapis.com")) {
      return new Response(JSON.stringify({ users: [{ localId: "uid-1", email: "owner@bookei.app", emailVerified: true }] }), { status: 200 });
    }
    if (u.includes(":beginTransaction")) return new Response(JSON.stringify({ transaction: "tx-brand" }), { status: 200 });
    if (u.includes(":rollback")) return new Response("{}", { status: 200 });
    if (u.includes(":batchGet")) {
      const reqBody = JSON.parse(init.body || "{}");
      const out = (reqBody.documents || []).map((docPath) => {
        if (docPath.endsWith("tenants/t-1")) return { found: makeDoc("tenants/t-1", { status: "active", slug: "adminbookei" }) };
        if (docPath.endsWith("members/uid-1")) return { found: makeDoc("tenants/t-1/members/uid-1", { status: "active", role: "owner" }) };
        return { missing: docPath };
      });
      return new Response(JSON.stringify(out), { status: 200 });
    }
    if (u.includes(":commit")) {
      commitBody = JSON.parse(init.body || "{}");
      return new Response(JSON.stringify({ writeResults: [{}, {}] }), { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };

  try {
    const env = { FIREBASE_WEB_API_KEY: "test-key", getGoogleAccessToken: async () => "tok" };
    const res = await updateTenantBranding(
      { sub: "uid-1", __idToken: "id-tok" },
      {
        tenantId: "t-1",
        branding: {
          name: "Admin Bookei",
          bio: "Estética e bem-estar",
          location: "Gaj, Poland",
          phone: "+5512982084602",
          primaryColor: "#6366f1",
          accentColor: "#14b8a6",
          bgMode: "color",
          bgColor: "#101d3b",
          bgImageDataUrl: "data:image/png;base64,iVBORw0KGgo=",
          galleryImages: ["data:image/png;base64,iVBORw0KGgo=", "data:image/jpeg;base64,/9j/4AAQSkZJRg=="],
          instagram: "@bookeioficial",
          facebook: "https://facebook.com/bookeioficial",
          layout: "classic",
          defaultBookingFlow: "date",
          whatsappConfirmEnabled: true,
          depositEnabled: true,
          depositPercent: 30,
          depositPixKey: "34776327880",
          depositNote: "Envie o comprovante no WhatsApp"
        }
      },
      env
    );
    assert.equal(res.ok, true);
    assert.equal(res.branding.name, "Admin Bookei");
    assert.equal(res.branding.bio, "Estética e bem-estar");
    assert.equal(res.branding.bgMode, "color");
    assert.equal(res.branding.bgColor, "#101d3b");
    assert.equal(res.branding.galleryImages.length, 2);
    assert.equal(res.branding.instagram, "@bookeioficial");
    assert.equal(res.branding.facebook, "https://facebook.com/bookeioficial");
    assert.equal(res.branding.defaultBookingFlow, "date");
    assert.equal(res.branding.depositEnabled, true);
    assert.equal(res.branding.depositPercent, 30);
    assert.equal(res.branding.depositPixKey, "34776327880");
    assert.ok(commitBody && commitBody.writes.length === 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("onboarding: updateTenantName renames workspace and enforces 15-day cooldown for regular customers", async () => {
  const origFetch = globalThis.fetch;
  let storedTenant = { status: "active", name: "TESTE Alan", timezone: "America/Sao_Paulo" };
  let commitCount = 0;

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("identitytoolkit.googleapis.com")) {
      return new Response(JSON.stringify({ users: [{ localId: "uid-customer", email: "customer@salon.com", emailVerified: true }] }), { status: 200 });
    }
    if (u.includes(":beginTransaction")) return new Response(JSON.stringify({ transaction: "tx-name" }), { status: 200 });
    if (u.includes(":rollback")) return new Response("{}", { status: 200 });
    if (u.includes(":batchGet")) {
      const reqBody = JSON.parse(init.body || "{}");
      const out = (reqBody.documents || []).map((docPath) => {
        if (docPath.endsWith("tenants/t-1")) return { found: makeDoc("tenants/t-1", storedTenant) };
        if (docPath.endsWith("members/uid-customer")) return { found: makeDoc("tenants/t-1/members/uid-customer", { status: "active", role: "owner" }) };
        return { missing: docPath };
      });
      return new Response(JSON.stringify(out), { status: 200 });
    }
    if (u.includes(":commit")) {
      commitCount++;
      const body = JSON.parse(init.body || "{}");
      const fields = body.writes?.[0]?.update?.fields || {};
      if (fields.name?.stringValue) storedTenant.name = fields.name.stringValue;
      if (fields.nameChangedAt?.stringValue) storedTenant.nameChangedAt = fields.nameChangedAt.stringValue;
      return new Response(JSON.stringify({ writeResults: [{}, {}] }), { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${u}`);
  };

  try {
    const env = { FIREBASE_WEB_API_KEY: "test-key", getGoogleAccessToken: async () => "tok" };
    // 1. First rename succeeds
    const res1 = await updateTenantName(
      { sub: "uid-customer", email: "customer@salon.com", email_verified: true, __idToken: "id-tok" },
      { tenantId: "t-1", name: "Studio Bella" },
      env
    );
    assert.equal(res1.ok, true);
    assert.equal(res1.name, "Studio Bella");
    assert.equal(res1.previousName, "TESTE Alan");
    assert.equal(res1.canChangeName, false);
    assert.equal(res1.nameChangeDaysRemaining, 15);
    assert.equal(commitCount, 1);

    // 2. Second rename immediately fails with 429 cooldown
    await assert.rejects(
      () => updateTenantName(
        { sub: "uid-customer", email: "customer@salon.com", email_verified: true, __idToken: "id-tok" },
        { tenantId: "t-1", name: "Studio Bella 2" },
        env
      ),
      (err) => err.status === 429 && /15 dias/.test(err.message)
    );

    // 3. After 15 days have elapsed, rename succeeds again
    storedTenant.nameChangedAt = new Date(Date.now() - 16 * 24 * 60 * 60 * 1000).toISOString();
    const res3 = await updateTenantName(
      { sub: "uid-customer", email: "customer@salon.com", email_verified: true, __idToken: "id-tok" },
      { tenantId: "t-1", name: "Studio Bella Prime" },
      env
    );
    assert.equal(res3.ok, true);
    assert.equal(res3.name, "Studio Bella Prime");
    assert.equal(commitCount, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("onboarding: updateTenantName allows platform admin to bypass 15-day cooldown", async () => {
  const origFetch = globalThis.fetch;
  const storedTenant = {
    status: "active",
    name: "TESTE Alan",
    nameChangedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    timezone: "America/Sao_Paulo"
  };

  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes("identitytoolkit.googleapis.com")) {
      return new Response(JSON.stringify({ users: [{ localId: "uid-admin", email: "alanpkmoraispl@gmail.com", emailVerified: true }] }), { status: 200 });
    }
    if (u.includes(":beginTransaction")) return new Response(JSON.stringify({ transaction: "tx-admin" }), { status: 200 });
    if (u.includes(":rollback")) return new Response("{}", { status: 200 });
    if (u.includes(":batchGet")) {
      const reqBody = JSON.parse(init.body || "{}");
      const out = (reqBody.documents || []).map((docPath) => {
        if (docPath.endsWith("tenants/t-1")) return { found: makeDoc("tenants/t-1", storedTenant) };
        if (docPath.endsWith("members/uid-admin")) return { found: makeDoc("tenants/t-1/members/uid-admin", { status: "active", role: "owner" }) };
        return { missing: docPath };
      });
      return new Response(JSON.stringify(out), { status: 200 });
    }
    if (u.includes(":commit")) return new Response(JSON.stringify({ writeResults: [{}, {}] }), { status: 200 });
    throw new Error(`Unexpected fetch: ${u}`);
  };

  try {
    const env = { FIREBASE_WEB_API_KEY: "test-key", getGoogleAccessToken: async () => "tok" };
    const res = await updateTenantName(
      { sub: "uid-admin", email: "alanpkmoraispl@gmail.com", email_verified: true, __idToken: "id-tok" },
      { tenantId: "t-1", name: "Admin Bookei" },
      env
    );
    assert.equal(res.ok, true);
    assert.equal(res.name, "Admin Bookei");
    assert.equal(res.canChangeName, true);
  } finally {
    globalThis.fetch = origFetch;
  }
});
