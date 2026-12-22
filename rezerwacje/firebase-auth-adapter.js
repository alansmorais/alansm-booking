(() => {
  "use strict";

  const PENDING_COMPANY_ORIGIN = "https://alansmsolutions.com/bookei/";

  function encodePendingCompanyUrl(details = {}) {
    const businessName = String(details.businessName || details.name || "").trim().slice(0, 80);
    const slug = String(details.slug || "").trim().toLowerCase().slice(0, 40);
    if (businessName.length < 2 || slug.length < 3) return "";
    const timezone = String(details.timezone || "America/Sao_Paulo").trim().slice(0, 80);
    const currency = String(details.currency || "BRL").trim().toUpperCase().slice(0, 10);
    const url = new URL(PENDING_COMPANY_ORIGIN);
    url.searchParams.set("pendingName", businessName);
    url.searchParams.set("pendingSlug", slug);
    if (timezone) url.searchParams.set("pendingTz", timezone);
    if (currency) url.searchParams.set("pendingCur", currency);
    return url.toString();
  }

  function decodePendingCompanyUrl(rawUrl) {
    const value = String(rawUrl || "").trim();
    if (!value) return null;
    try {
      const url = new URL(value);
      const businessName = String(url.searchParams.get("pendingName") || "").trim().slice(0, 80);
      const slug = String(url.searchParams.get("pendingSlug") || "").trim().toLowerCase().slice(0, 40);
      if (businessName.length < 2 || slug.length < 3) return null;
      return {
        businessName,
        slug,
        timezone: String(url.searchParams.get("pendingTz") || "America/Sao_Paulo").trim().slice(0, 80),
        currency: String(url.searchParams.get("pendingCur") || "BRL").trim().toUpperCase().slice(0, 10)
      };
    } catch {
      return null;
    }
  }

  function createFirebaseAuthAdapter({ auth, createUserWithEmailAndPassword,
    signInWithEmailAndPassword, signOut, updateProfile, sendEmailVerification, reload }) {
    if (!auth || typeof createUserWithEmailAndPassword !== "function" ||
        typeof signInWithEmailAndPassword !== "function" ||
        typeof signOut !== "function" || typeof updateProfile !== "function" ||
        typeof sendEmailVerification !== "function" || typeof reload !== "function") {
      throw new TypeError("Firebase Auth SDK incompleto.");
    }

    function currentUser() {
      return auth.currentUser || null;
    }

    return Object.freeze({
      mode: "firebase",
      isConfigured: true,
      async register({ email, password, displayName, pendingCompany = null }) {
        const credential = await createUserWithEmailAndPassword(auth, email, password);
        if (credential.user) {
          const profile = {};
          if (displayName) profile.displayName = displayName;
          const pendingUrl = pendingCompany ? encodePendingCompanyUrl(pendingCompany) : "";
          if (pendingUrl) profile.photoURL = pendingUrl;
          if (Object.keys(profile).length) {
            await updateProfile(credential.user, profile);
          }
        }
        return credential.user;
      },
      async signIn({ email, password }) {
        const credential = await signInWithEmailAndPassword(auth, email, password);
        return credential.user;
      },
      async sendEmailVerification(actionCodeSettings) {
        const user = currentUser();
        if (!user) throw new Error("Faça login antes de confirmar o e-mail.");
        if (actionCodeSettings && typeof actionCodeSettings === "object" && actionCodeSettings.url) {
          try {
            return await sendEmailVerification(user, actionCodeSettings);
          } catch (error) {
            const code = String(error?.code || "");
            if (code === "auth/unauthorized-continue-uri" || code === "auth/invalid-continue-uri" || code === "auth/missing-continue-uri") {
              return sendEmailVerification(user);
            }
            throw error;
          }
        }
        return sendEmailVerification(user);
      },
      async reloadCurrentUser() {
        const user = currentUser();
        if (!user) return null;
        await reload(user);
        const refreshed = currentUser();
        if (refreshed?.emailVerified === true && typeof refreshed.getIdToken === "function") {
          await refreshed.getIdToken(true);
        }
        return refreshed;
      },
      async savePendingCompany(details) {
        const user = currentUser();
        if (!user) return false;
        const pendingUrl = encodePendingCompanyUrl(details);
        if (!pendingUrl) return false;
        await updateProfile(user, { photoURL: pendingUrl });
        return true;
      },
      getPendingCompany() {
        return decodePendingCompanyUrl(currentUser()?.photoURL);
      },
      async clearPendingCompany() {
        const user = currentUser();
        if (!user || !decodePendingCompanyUrl(user.photoURL)) return false;
        await updateProfile(user, { photoURL: "" });
        return true;
      },
      async signOut() {
        await signOut(auth);
        return { signedOut: true, mode: "firebase" };
      },
      getCurrentUser() {
        return currentUser();
      }
    });
  }

  window.BookingFirebaseAuth = Object.freeze({
    createFirebaseAuthAdapter,
    encodePendingCompanyUrl,
    decodePendingCompanyUrl
  });
})();
