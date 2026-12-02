import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../public/firebase-auth-adapter.js", import.meta.url), "utf8");
const window = {};
vm.runInNewContext(source, { window, Object, String, URL, TypeError, Error });

test("Firebase auth adapter registers, verifies and refreshes the current user", async () => {
  const calls = [];
  const user = { emailVerified: false, displayName: "" };
  const auth = { currentUser: user };
  const adapter = window.BookingFirebaseAuth.createFirebaseAuthAdapter({
    auth,
    async createUserWithEmailAndPassword(instance, email, password) {
      calls.push(["register", instance === auth, email, password]);
      return { user };
    },
    async signInWithEmailAndPassword() { return { user }; },
    async signOut() { calls.push(["signOut"]); },
    async updateProfile(target, profile) { target.displayName = profile.displayName; },
    async sendEmailVerification(target) { calls.push(["verify", target === user]); },
    async reload(target) { calls.push(["reload", target === user]); target.emailVerified = true; }
  });
  assert.equal(adapter.mode, "firebase");
  await adapter.register({ email: "test@example.com", password: "test-password", displayName: "Test User" });
  await adapter.sendEmailVerification();
  const refreshed = await adapter.reloadCurrentUser();
  assert.equal(refreshed.emailVerified, true);
  assert.equal(refreshed.displayName, "Test User");
  assert.deepEqual(calls.map((item) => item[0]), ["register", "verify", "reload"]);
});

test("Firebase auth adapter rejects incomplete SDK dependencies", () => {
  assert.throws(() => window.BookingFirebaseAuth.createFirebaseAuthAdapter({ auth: {} }), /SDK incompleto/);
});

test("reloadCurrentUser force-refreshes the ID token once emailVerified becomes true", async () => {
  const tokenCalls = [];
  const user = {
    emailVerified: false,
    async getIdToken(forceRefresh) {
      tokenCalls.push(forceRefresh);
      return "fresh-verified-token";
    }
  };
  const auth = { currentUser: user };
  const adapter = window.BookingFirebaseAuth.createFirebaseAuthAdapter({
    auth,
    async createUserWithEmailAndPassword() { return { user }; },
    async signInWithEmailAndPassword() { return { user }; },
    async signOut() {},
    async updateProfile() {},
    async sendEmailVerification() {},
    async reload(target) { target.emailVerified = true; }
  });
  const refreshed = await adapter.reloadCurrentUser();
  assert.equal(refreshed.emailVerified, true);
  assert.deepEqual(tokenCalls, [true]);
});

test("pending company metadata persists via Firebase Auth profile across devices and clears after onboarding", async () => {
  const user = { emailVerified: false, displayName: "Maria", photoURL: "" };
  const auth = { currentUser: user };
  const adapter = window.BookingFirebaseAuth.createFirebaseAuthAdapter({
    auth,
    async createUserWithEmailAndPassword() { return { user }; },
    async signInWithEmailAndPassword() { return { user }; },
    async signOut() {},
    async updateProfile(target, profile) {
      if ("displayName" in profile) target.displayName = profile.displayName;
      if ("photoURL" in profile) target.photoURL = profile.photoURL;
    },
    async sendEmailVerification() {},
    async reload() {}
  });
  assert.equal(adapter.getPendingCompany(), null);
  const saved = await adapter.savePendingCompany({
    businessName: "Studio Bela",
    slug: "studio-bela",
    timezone: "America/Sao_Paulo",
    currency: "BRL"
  });
  assert.equal(saved, true);
  assert.deepEqual({ ...adapter.getPendingCompany() }, {
    businessName: "Studio Bela",
    slug: "studio-bela",
    timezone: "America/Sao_Paulo",
    currency: "BRL"
  });
  assert.equal(user.photoURL.includes("password"), false);
  const cleared = await adapter.clearPendingCompany();
  assert.equal(cleared, true);
  assert.equal(adapter.getPendingCompany(), null);
});

test("sendEmailVerification falls back cleanly if continueUrl domain is unauthorized", async () => {
  const calls = [];
  const user = { emailVerified: false };
  const auth = { currentUser: user };
  const adapter = window.BookingFirebaseAuth.createFirebaseAuthAdapter({
    auth,
    async createUserWithEmailAndPassword() { return { user }; },
    async signInWithEmailAndPassword() { return { user }; },
    async signOut() {},
    async updateProfile() {},
    async sendEmailVerification(_target, settings) {
      calls.push(settings || null);
      if (settings) {
        const err = new Error("Unauthorized continue URI");
        err.code = "auth/unauthorized-continue-uri";
        throw err;
      }
    },
    async reload() {}
  });
  await adapter.sendEmailVerification({ url: "https://example.test/?verified=1" });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://example.test/?verified=1");
  assert.equal(calls[1], null);
});
