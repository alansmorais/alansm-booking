const PROJECT_ID = "gen-lang-client-0623364466";
const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
const DB_ROOT = `https://firestore.googleapis.com/v1/${DOC_ROOT}`;
const TOKEN_ROOT = "https://identitytoolkit.googleapis.com/v1/accounts:lookup";

import { createFirestoreRest } from "./firestore-rest.js";
import { professionalLimit } from "./plans.js";
import { isValidTimezone, resolveTenantRegion } from "./markets.js";
import { evaluateTenantAccess, inferTenantMarket, isPlatformAdmin } from "./billing.js";
import { dispatchAdminAlert } from "./notifications.js";

const text = (value, max) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
const slugify = (value) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const RESERVED = new Set(["admin","administrator","api","app","assets","auth","booking","dashboard","help","login","logout","public","register","root","settings","support","www"]);
const NAME_CHANGE_COOLDOWN_DAYS = 15;
const NAME_CHANGE_COOLDOWN_MS = NAME_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
function getNameChangeState(tenant, nowMs = Date.now()) {
  const raw = typeof tenant?.nameChangedAt === "string" ? tenant.nameChangedAt : "";
  const changedMs = raw ? Date.parse(raw) : NaN;
  if (!Number.isFinite(changedMs)) {
    return { nameChangedAt: null, nameChangeNextAllowedAt: null, canChange: true, daysRemaining: 0 };
  }
  const nextAllowedMs = changedMs + NAME_CHANGE_COOLDOWN_MS;
  const canChange = nowMs >= nextAllowedMs;
  const daysRemaining = canChange ? 0 : Math.max(1, Math.ceil((nextAllowedMs - nowMs) / 86400000));
  return {
    nameChangedAt: new Date(changedMs).toISOString(),
    nameChangeNextAllowedAt: new Date(nextAllowedMs).toISOString(),
    canChange,
    daysRemaining
  };
}
const enc = (value) => {
  if (value === null) return { nullValue: null };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number" && Number.isInteger(value)) return { integerValue: String(value) };
  if (typeof value === "number") return { doubleValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k,v]) => [k,enc(v)])) } };
};
const dec = (v) => {
  if (!v) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(dec);
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k,x]) => [k,dec(x)]));
  return null;
};
const decodeDoc = (doc) => Object.fromEntries(Object.entries(doc.fields || {}).map(([k,v]) => [k,dec(v)]));
async function firestore(env, path, init = {}) {
  const token = await env.getGoogleAccessToken();
  const endpoint = path.startsWith(":") ? `${DB_ROOT}${path}` : `${DB_ROOT}/${path}`;
  const response = await fetch(endpoint, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...(init.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const e = new Error(data.error?.message || "Falha no Firestore.");
    e.status = response.status;
    e.firestoreStatus = data.error?.status;
    throw e;
  }
  return data;
}
async function lookupFirebaseUser(claims, env) {
  if (!env.FIREBASE_WEB_API_KEY) throw new Error("Configuração de autenticação indisponível.");
  const response = await fetch(`${TOKEN_ROOT}?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY)}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ idToken: claims.__idToken })
  });
  const data = await response.json().catch(() => ({}));
  const user = data.users?.[0];
  if (!response.ok || !user || user.localId !== claims.sub) throw new Error("Não foi possível confirmar a conta. Entre novamente.");
  if (user.disabled === true) {
    const e = new Error("Esta conta está desativada."); e.code = "permission-denied"; throw e;
  }
  return user;
}
function fail(code, message, status = 400) {
  const e = new Error(message); e.code = code; e.status = status; return e;
}
function docWrite(name, fields, exists) {
  const write = { update: { name, fields: Object.fromEntries(Object.entries(fields).map(([k,v]) => [k,enc(v)])) } };
  if (exists !== undefined) write.currentDocument = { exists };
  return write;
}
function serverTimeWrite(name, fields, timestampFields, exists) {
  const write = docWrite(name, fields, exists);
  write.updateTransforms = timestampFields.map(fieldPath => ({ fieldPath, setToServerValue: "REQUEST_TIME" }));
  return write;
}
export async function createTenant(claims, input, env, ctx) {
  const name = text(input?.name, 80);
  const slug = slugify(text(input?.slug, 80));
  const explicitMarket = text(input?.market, 10).toLowerCase();
  if (text(input?.timezone, 80) && !isValidTimezone(text(input?.timezone, 80))) throw fail("invalid-argument", "Fuso horário inválido.");
  if (text(input?.currency, 10) && !/^[A-Z]{3}$/.test(text(input?.currency, 10).toUpperCase())) throw fail("invalid-argument", "Moeda inválida.");
  const region = resolveTenantRegion({ country: input?.country, market: explicitMarket, timezone: text(input?.timezone, 80), currency: text(input?.currency, 10) });
  const market = region.market;
  const timezone = region.timezone;
  const currency = region.currency;
  if (name.length < 2) throw fail("invalid-argument", "Informe um nome de empresa válido.");
  if (slug.length < 3 || RESERVED.has(slug)) throw fail("invalid-argument", "Escolha um endereço curto e disponível.");
  try { new Intl.DateTimeFormat("en-US", { timeZone: timezone }); } catch { throw fail("invalid-argument", "Fuso horário inválido."); }
  if (!/^[A-Z]{3}$/.test(currency)) throw fail("invalid-argument", "Moeda inválida.");
  const user = await lookupFirebaseUser(claims, env);
  if (user.emailVerified !== true) throw fail("failed-precondition", "Confirme o seu e-mail antes de criar uma empresa.", 412);
  const tenantId = crypto.randomUUID().replace(/-/g, "");
  const uid = claims.sub;
  const tenantName = `${DOC_ROOT}/tenants/${tenantId}`;
  const slugName = `${DOC_ROOT}/tenantSlugs/${slug}`;
  const memberName = `${tenantName}/members/${uid}`;
  const trialStartedAt = new Date();
  const trialEndsAt = new Date(trialStartedAt.getTime() + 7 * 24 * 60 * 60 * 1000);
  const nowFields = {
    tenantId, name, slug, market, status: "active", planId: "trial",
    subscriptionStatus: "trialing", trialDays: 7,
    trialStartedAt: trialStartedAt.toISOString(), trialEndsAt: trialEndsAt.toISOString(),
    timezone, currency, country: region.country, lang: region.lang
  };
  const memberFields = { uid, tenantId, email: user.email || "", displayName: text(user.displayName || "", 80), role: "owner", status: "active" };
  try {
    await firestore(env, ":commit", {
      method: "POST",
      body: JSON.stringify({ writes: [
        serverTimeWrite(tenantName, nowFields, ["createdAt","updatedAt"], false),
        serverTimeWrite(slugName, { tenantId }, ["createdAt"], false),
        serverTimeWrite(memberName, memberFields, ["createdAt"], false)
      ] })
    });
  } catch (e) {
    if (e.firestoreStatus === "ALREADY_EXISTS" || e.status === 409 || e.status === 400 && /already exists|ALREADY_EXISTS/i.test(e.message)) {
      throw fail("already-exists", "Este endereço já está em utilização.", 409);
    }
    throw e;
  }
  dispatchAdminAlert(env, ctx, {
    kind: "tenant_created",
    market,
    userName: text(user.displayName || claims.name || user.email || "", 100),
    userEmail: text(user.email || claims.email || "", 254),
    businessName: name,
    slug,
    trialEndsAt: trialEndsAt.toISOString()
  });
  return { ok: true, tenant: { tenantId, name, slug, market, timezone, currency, role: "owner" } };
}
export async function getSession(claims, env) {
  const user = await lookupFirebaseUser(claims, env);
  const platformAdmin = isPlatformAdmin({ ...claims, email: user.email || claims.email, email_verified: user.emailVerified === true }, env);
  const query = {
    structuredQuery: {
      from: [{ collectionId: "members", allDescendants: true }],
      where: { compositeFilter: { op: "AND", filters: [
        { fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: enc(claims.sub) } },
        { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: enc("active") } }
      ] } },
      limit: 50
    }
  };
  const rows = await firestore(env, ":runQuery", { method: "POST", body: JSON.stringify(query) });
  const memberships = (Array.isArray(rows) ? rows : []).map(x => x.document).filter(Boolean).map(doc => ({ path: doc.name, data: decodeDoc(doc) }));
  const tenants = await Promise.all(memberships.map(async (member) => {
    const tenantId = text(member.data.tenantId, 128);
    if (!tenantId) return null;
    try {
      const doc = await firestore(env, `tenants/${encodeURIComponent(tenantId)}`);
      const t = decodeDoc(doc);
      if (t.status !== "active") return null;
      const access = evaluateTenantAccess(t);
      const nameChange = getNameChangeState(t);
      const trialEndsAt = typeof t.trialEndsAt === "string" ? t.trialEndsAt : null;
      const trialRemainingMs = trialEndsAt ? Date.parse(trialEndsAt) - Date.now() : null;
      return {
        tenantId, name: text(t.name,80), slug: text(t.slug,40),
        market: inferTenantMarket(t),
        timezone: text(t.timezone,80), currency: text(t.currency,3),
        country: text(t.country,2), lang: text(t.lang,8),
        professionalLimit: professionalLimit(t),
        role: text(member.data.role,20), planId: text(t.planId,40),
        subscriptionStatus: access.status,
        accessAllowed: access.allowed,
        accessReason: access.reason,
        subscriptionEndsAt: access.subscriptionEndsAt,
        paymentStatus: access.paymentStatus,
        paymentReportedAt: access.paymentReportedAt,
        trialDays: Number.isInteger(t.trialDays) ? t.trialDays : null,
        trialStartedAt: typeof t.trialStartedAt === "string" ? t.trialStartedAt : null,
        trialEndsAt,
        trialDaysRemaining: trialRemainingMs === null ? null : Math.max(0, Math.ceil(trialRemainingMs / 86400000)),
        daysRemaining: access.daysRemaining,
        nameChangedAt: nameChange.nameChangedAt,
        nameChangeNextAllowedAt: nameChange.nameChangeNextAllowedAt,
        nameChangeDaysRemaining: nameChange.daysRemaining,
        canChangeName: platformAdmin || nameChange.canChange,
        branding: t.publicBranding && typeof t.publicBranding === "object" ? t.publicBranding : {}
      };
    } catch (e) { if (e.status === 404) return null; throw e; }
  }));
  return {
    ok: true,
    isPlatformAdmin: platformAdmin,
    user: { uid: claims.sub, email: user.email || null, displayName: user.displayName || null, emailVerified: user.emailVerified === true },
    tenants: tenants.filter(Boolean)
  };
}


export async function updateTenantSlug(claims, input, env) {
  const tenantId = text(input?.tenantId, 128);
  const slug = slugify(text(input?.slug, 80));
  if (!tenantId || tenantId.includes("/") || slug.length < 3 ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw fail("invalid-argument", "Escolha um endereço válido com pelo menos 3 caracteres.");
  }
  if (RESERVED.has(slug)) {
    throw fail("invalid-argument", `O endereço "${slug}" é reservado pelo sistema. Escolha outro nome (ex.: ${slug}-studio ou seu-negocio).`);
  }
  const user = await lookupFirebaseUser(claims, env);
  if (user.emailVerified !== true) throw fail("failed-precondition", "Confirme o seu e-mail antes de alterar o endereço.", 412);
  const tx = await createFirestoreRest({ getAccessToken: env.getGoogleAccessToken }).begin();
  try {
    const [tenantSnap, memberSnap] = await Promise.all([
      tx.get("tenants/" + tenantId),
      tx.get("tenants/" + tenantId + "/members/" + claims.sub)
    ]);
    const tenant = tenantSnap.fields || {};
    const member = memberSnap.fields || {};
    if (!tenantSnap.exists || tenant.status !== "active" || !memberSnap.exists ||
        member.status !== "active" || !["owner", "admin"].includes(member.role)) {
      throw fail("permission-denied", "Apenas o proprietário ou administrador pode alterar o endereço.", 403);
    }
    const oldSlug = text(tenant.slug, 40);
    if (oldSlug === slug) { await tx.rollback(); return { ok: true, tenantId, slug, unchanged: true }; }
    const newSlugSnap = await tx.get("tenantSlugs/" + slug);
    if (newSlugSnap.exists && text(newSlugSnap.fields?.tenantId, 128) !== tenantId) {
      throw fail("already-exists", "Este endereço já está em utilização. Escolha outro.", 409);
    }
    if (!newSlugSnap.exists) tx.create("tenantSlugs/" + slug, { tenantId, createdBy: claims.sub });
    tx.transform("tenants/" + tenantId, { slug, updatedBy: claims.sub }, ["updatedAt"], { merge: true });
    // Keep the old slug document as an alias so previously shared links keep working.
    tx.transform("tenants/" + tenantId + "/auditLog/" + crypto.randomUUID().replace(/-/g, ""), {
      tenantId, actorUid: claims.sub, action: "tenant.public_slug_updated",
      resourceType: "tenant", resourceId: tenantId, oldSlug, newSlug: slug
    }, ["createdAt"]);
    await tx.commit();
    return { ok: true, tenantId, slug, previousSlug: oldSlug };
  } catch (error) {
    await tx.rollback();
    if (error.firestoreStatus === "ALREADY_EXISTS" || error.status === 409) {
      throw fail("already-exists", "Este endereço já está em utilização. Escolha outro.", 409);
    }
    throw error;
  }
}


export async function updateTenantBranding(claims, input, env) {
  const tenantId = text(input?.tenantId, 128);
  const source = input?.branding && typeof input.branding === "object" ? input.branding : {};
  const name = text(source.name, 80);
  const bio = text(source.bio, 120);
  const description = text(source.description, 400);
  const location = text(source.location, 160);
  const phone = text(source.phone, 40);
  const logoDataUrl = typeof source.logoDataUrl === "string" && source.logoDataUrl.length <= 240000 ? source.logoDataUrl : "";
  const primaryColor = text(source.primaryColor, 7) || "#6366f1";
  const accentColor = text(source.accentColor, 7) || "#14b8a6";
  const bgMode = ["default", "color", "image"].includes(source.bgMode) ? source.bgMode : "default";
  const bgColor = text(source.bgColor, 7) || "#0d2230";
  const bgImageDataUrl = typeof source.bgImageDataUrl === "string" ? source.bgImageDataUrl : "";
  const rawGallery = Array.isArray(source.galleryImages) ? source.galleryImages : [];
  const galleryImages = rawGallery.filter((item) => typeof item === "string" && item.length > 0).slice(0, 6);
  const instagram = text(source.instagram, 160);
  const facebook = text(source.facebook, 160);
  const layout = ["classic", "editorial", "minimal"].includes(source.layout) ? source.layout : "classic";
  const defaultBookingFlow = source.defaultBookingFlow === "date" ? "date" : "pro";
  const whatsappConfirmEnabled = source.whatsappConfirmEnabled !== false;
  const depositEnabled = source.depositEnabled === true;
  const rawDepositPct = Number(source.depositPercent);
  const depositPercent = depositEnabled
    ? (Number.isInteger(rawDepositPct) ? rawDepositPct : Math.round(rawDepositPct))
    : 0;
  const depositPixKey = text(source.depositPixKey, 120);
  const depositNote = text(source.depositNote, 240);
  const imgDataRe = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
  if (!tenantId || tenantId.includes("/") || (source.logoDataUrl && !imgDataRe.test(logoDataUrl)) ||
      !/^#[0-9a-fA-F]{6}$/.test(primaryColor) || !/^#[0-9a-fA-F]{6}$/.test(accentColor) || !/^#[0-9a-fA-F]{6}$/.test(bgColor)) {
    throw fail("invalid-argument", "Confira o logotipo e as cores escolhidas.");
  }
  if (bgImageDataUrl && (!imgDataRe.test(bgImageDataUrl) || bgImageDataUrl.length > 240000)) {
    throw fail("invalid-argument", "A imagem de fundo deve ser PNG, JPG ou WebP (máx. 180 KB após otimização).");
  }
  let galleryTotalBytes = 0;
  for (const img of galleryImages) {
    if (!imgDataRe.test(img) || img.length > 180000) {
      throw fail("invalid-argument", "Cada foto da galeria deve ser PNG, JPG ou WebP (máx. 135 KB após otimização).");
    }
    galleryTotalBytes += img.length;
  }
  if (galleryTotalBytes > 680000) {
    throw fail("invalid-argument", "A galeria ultrapassou o limite total de tamanho. Remova uma foto ou use imagens menores.");
  }
  if (depositEnabled && (!Number.isInteger(depositPercent) || depositPercent < 5 || depositPercent > 100)) {
    throw fail("invalid-argument", "O percentual do sinal para confirmação deve ser entre 5% e 100%.");
  }
  if (source.logoDataUrl && logoDataUrl.length > 240000) throw fail("invalid-argument", "O logotipo deve ter no máximo 180 KB.");
  const user = await lookupFirebaseUser(claims, env);
  if (user.emailVerified !== true) throw fail("failed-precondition", "Confirme o seu e-mail antes de personalizar a página.", 412);
  const tx = await createFirestoreRest({ getAccessToken: env.getGoogleAccessToken }).begin();
  try {
    const [tenantSnap, memberSnap] = await Promise.all([
      tx.get("tenants/" + tenantId),
      tx.get("tenants/" + tenantId + "/members/" + claims.sub)
    ]);
    const tenant = tenantSnap.fields || {};
    const member = memberSnap.fields || {};
    if (!tenantSnap.exists || tenant.status !== "active" || !memberSnap.exists ||
        member.status !== "active" || !["owner", "admin"].includes(member.role)) {
      throw fail("permission-denied", "Apenas o proprietário ou administrador pode personalizar a página.", 403);
    }
    const branding = {
      name, bio, description, location, phone, logoDataUrl,
      primaryColor, accentColor, bgMode, bgColor, bgImageDataUrl,
      galleryImages, instagram, facebook, layout,
      defaultBookingFlow, whatsappConfirmEnabled,
      depositEnabled, depositPercent, depositPixKey, depositNote
    };
    tx.transform("tenants/" + tenantId, { publicBranding: branding, updatedBy: claims.sub }, ["updatedAt"], { merge: true });
    tx.transform("tenants/" + tenantId + "/auditLog/" + crypto.randomUUID().replace(/-/g, ""), {
      tenantId, actorUid: claims.sub, action: "tenant.public_branding_updated",
      resourceType: "tenant", resourceId: tenantId, layout, bgMode, galleryCount: galleryImages.length, hasLogo: Boolean(logoDataUrl), depositEnabled, depositPercent
    }, ["createdAt"]);
    await tx.commit();
    return { ok: true, branding };
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

export async function updateTenantName(claims, input, env) {
  const tenantId = text(input?.tenantId, 128);
  const name = text(input?.name, 80);
  if (!tenantId || tenantId.includes("/") || name.length < 2) {
    throw fail("invalid-argument", "Informe um nome de empresa válido com pelo menos 2 caracteres.");
  }
  const user = await lookupFirebaseUser(claims, env);
  if (user.emailVerified !== true) {
    throw fail("failed-precondition", "Confirme o seu e-mail antes de alterar o nome da empresa.", 412);
  }
  const adminBypass = isPlatformAdmin({ ...claims, email: user.email || claims.email, email_verified: user.emailVerified === true }, env);
  const tx = await createFirestoreRest({ getAccessToken: env.getGoogleAccessToken }).begin();
  try {
    const [tenantSnap, memberSnap] = await Promise.all([
      tx.get("tenants/" + tenantId),
      tx.get("tenants/" + tenantId + "/members/" + claims.sub)
    ]);
    const tenant = tenantSnap.fields || {};
    const member = memberSnap.fields || {};
    if (!tenantSnap.exists || tenant.status !== "active" || !memberSnap.exists ||
        member.status !== "active" || !["owner", "admin"].includes(member.role)) {
      throw fail("permission-denied", "Apenas o proprietário ou administrador pode alterar o nome da empresa.", 403);
    }
    const oldName = text(tenant.name, 80);
    const nowMs = Date.now();
    const cooldown = getNameChangeState(tenant, nowMs);
    if (oldName === name) {
      await tx.rollback();
      return {
        ok: true,
        tenantId,
        name,
        unchanged: true,
        nameChangedAt: cooldown.nameChangedAt,
        nameChangeNextAllowedAt: cooldown.nameChangeNextAllowedAt,
        nameChangeDaysRemaining: cooldown.daysRemaining,
        canChangeName: adminBypass || cooldown.canChange
      };
    }
    if (!adminBypass && !cooldown.canChange) {
      let nextDate = cooldown.nameChangeNextAllowedAt.slice(0, 10).split("-").reverse().join("/");
      try {
        nextDate = new Date(cooldown.nameChangeNextAllowedAt).toLocaleDateString("pt-BR", { timeZone: text(tenant.timezone, 80) || "UTC" });
      } catch {}
      const dayWord = cooldown.daysRemaining === 1 ? "dia" : "dias";
      throw fail(
        "failed-precondition",
        `O nome da empresa só pode ser alterado a cada ${NAME_CHANGE_COOLDOWN_DAYS} dias. Próxima alteração disponível em ${nextDate} (faltam ${cooldown.daysRemaining} ${dayWord}).`,
        429
      );
    }
    const nowIso = new Date(nowMs).toISOString();
    const nextAllowedIso = new Date(nowMs + NAME_CHANGE_COOLDOWN_MS).toISOString();
    tx.transform("tenants/" + tenantId, { name, nameChangedAt: nowIso, updatedBy: claims.sub }, ["updatedAt"], { merge: true });
    tx.transform("tenants/" + tenantId + "/auditLog/" + crypto.randomUUID().replace(/-/g, ""), {
      tenantId,
      actorUid: claims.sub,
      action: "tenant.name_updated",
      resourceType: "tenant",
      resourceId: tenantId,
      oldName,
      newName: name,
      adminBypass
    }, ["createdAt"]);
    await tx.commit();
    return {
      ok: true,
      tenantId,
      name,
      previousName: oldName,
      nameChangedAt: nowIso,
      nameChangeNextAllowedAt: nextAllowedIso,
      nameChangeDaysRemaining: NAME_CHANGE_COOLDOWN_DAYS,
      canChangeName: adminBypass
    };
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}
