import test from "node:test";
import assert from "node:assert/strict";
import { updateTenantSlug, updateTenantBranding } from "../src/onboarding.js";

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
        branding: { name: "Admin Bookei", location: "Gaj, Poland", phone: "+5512982084602", primaryColor: "#4568e8", accentColor: "#159b72", layout: "classic" }
      },
      env
    );
    assert.equal(res.ok, true);
    assert.equal(res.branding.name, "Admin Bookei");
    assert.ok(commitBody && commitBody.writes.length === 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});
