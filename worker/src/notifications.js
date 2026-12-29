const PROJECT_ID = "gen-lang-client-0623364466";
const DOC_ROOT = `projects/${PROJECT_ID}/databases/(default)/documents`;
const DB_ROOT = `https://firestore.googleapis.com/v1/${DOC_ROOT}`;
const TOKEN_ROOT = "https://identitytoolkit.googleapis.com/v1/accounts:lookup";
const DEFAULT_NOTIFY_EMAIL = "alanpkmorais@gmail.com";

const text = (value, max) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "");
const slugify = (value) =>
  String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

function formatDateBr(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export function buildAdminWebhookPayload(env, event = {}) {
  const targetEmail = text(env?.ADMIN_NOTIFY_EMAIL, 254) || DEFAULT_NOTIFY_EMAIL;
  const key = text(env?.ADMIN_NOTIFY_WEBHOOK_KEY, 160);
  const kind = text(event.kind, 40) || "event";
  const isPl = text(event.market, 10).toLowerCase() === "pl";
  const userName = text(event.userName, 100) || (isPl ? "Nowy użytkownik" : "Novo utilizador");
  const userEmail = text(event.userEmail, 254) || "sem-email";
  const businessName = text(event.businessName, 100);
  const slug = slugify(event.slug);
  const basePath = isPl ? "rezerwacje" : "bookei";
  const publicUrl = slug ? `https://alansmsolutions.com/${basePath}/?s=${slug}` : `https://alansmsolutions.com/${basePath}/`;
  const marketTag = isPl ? "[PL · BLIK]" : "[BR · Pix]";

  let origem = `AlanSM Booking ${marketTag}`;
  let packageName = isPl ? "AlanSM Booking PL · 7 dni za darmo" : "AlanSM Booking · 7 dias grátis";
  let estimatedPrice = isPl ? "20,00 PLN/mies. (10 pierwszych firm)" : "R$ 20,00/mês (Oferta 10 clientes)";
  let message = "";

  if (kind === "registration") {
    origem = `AlanSM Booking ${marketTag} — Novo Cadastro`;
    message = `Novo usuário cadastrado (${marketTag}, aguardando confirmação de e-mail). Nome: ${userName} | E-mail: ${userEmail}${businessName ? ` | Empresa pretendida: ${businessName}` : ""}${slug ? ` | Link previsto: ${publicUrl}` : ""}.`;
  } else if (kind === "tenant_created") {
    origem = `AlanSM Booking ${marketTag} — Nova Empresa Ativada (7 dias grátis)`;
    const trialEnd = formatDateBr(event.trialEndsAt);
    message = `Nova empresa criada e confirmada (${marketTag})! Empresa: ${businessName || "—"} | Responsável: ${userName} (${userEmail}) | Link público: ${publicUrl} | Teste grátis 7 dias até: ${trialEnd} | Painel Admin: https://alansmsolutions.com/${basePath}/`;
  } else if (kind === "pix_reported") {
    if (isPl) {
      origem = "AlanSM Booking [PL · BLIK] — AVISO DE BLIK RECEBIDO (Liberar +30d)";
      packageName = "Renovação BLIK · Oferta Lançamento 20 PLN";
      const txid = text(event.txid, 40);
      const note = text(event.note, 300);
      message = `Cliente polonês avisou que enviou o BLIK de 20,00 PLN! Empresa: ${businessName || "—"} (${publicUrl}) | Titular: ${userName} (${userEmail}) | Tytuł/TXID: ${txid || "—"}${note ? ` | Nota: ${note}` : ""} | Confira no telefone 786 847 620 e libere +30 dias em https://alansmsolutions.com/rezerwacje/ (Subskrypcje Admin) ou /bookei/.`;
    } else {
      const pixAmount = text(event.amountFormatted, 40) || "R$ 20,00";
      origem = `AlanSM Booking [BR · Pix] — AVISO DE PIX RECEBIDO (${pixAmount})`;
      packageName = `Renovação Pix · ${pixAmount}`;
      estimatedPrice = pixAmount;
      const txid = text(event.txid, 40);
      const note = text(event.note, 300);
      message = `Cliente avisou que realizou o Pix de ${pixAmount}! Empresa: ${businessName || "—"} (${publicUrl}) | Titular do Pix: ${userName} (${userEmail}) | TXID: ${txid || "—"}${note ? ` | Observação: ${note}` : ""} | Acesse https://alansmsolutions.com/bookei/ → Assinaturas (Admin) para conferir na chave 34776327880 e liberar.`;
    }
  } else if (kind === "asaas_pix_confirmed") {
    origem = "Bookei [BR · Asaas Pix] — PAGAMENTO CONFIRMADO AUTOMATICAMENTE (+30d)";
    packageName = `Assinatura Mensal Asaas (${text(event.planId, 40) || "solo"})`;
    estimatedPrice = text(event.amountFormatted, 40) || "R$ 20,00/mês";
    const txid = text(event.txid, 60);
    const validUntil = formatDateBr(event.subscriptionEndsAt);
    message = `Pagamento Pix confirmado automaticamente pelo Asaas! Empresa: ${businessName || "—"} (${publicUrl}) | Cliente: ${userName} (${userEmail}) | Valor: ${estimatedPrice} | Cobrança Asaas: ${txid || "—"} | Conta ativada/renovada automaticamente até: ${validUntil}.`;
  } else if (kind === "stripe_payment_confirmed") {
    origem = "Bookei [Stripe · Cartão] — PAGAMENTO CONFIRMADO AUTOMATICAMENTE (+30d)";
    packageName = `Assinatura Mensal Stripe (${text(event.planId, 40) || "solo"})`;
    estimatedPrice = text(event.amountFormatted, 40) || "$9.00/mo";
    const txid = text(event.txid, 80);
    const validUntil = formatDateBr(event.subscriptionEndsAt);
    message = `Assinatura confirmada automaticamente pelo Stripe! Empresa: ${businessName || "—"} (${publicUrl}) | Cliente: ${userName} (${userEmail}) | Valor: ${estimatedPrice} | Ref Stripe: ${txid || "—"} | Conta ativada/renovada automaticamente até: ${validUntil}.`;
  } else {
    message = text(event.message, 500) || "Novo evento no Bookei.";
  }

  return {
    action: "createLead",
    ...(key ? { key } : {}),
    target_email: targetEmail,
    nome: userName,
    empresa: businessName || "AlanSM Booking",
    email: userEmail,
    telefone: "",
    origem,
    notas: message,
    packageName,
    estimatedPrice,
    message,
    lang: isPl ? "pl" : "br"
  };
}

export async function sendAdminAlert(env, event) {
  const webhookUrl = text(env?.ADMIN_NOTIFY_WEBHOOK_URL, 500);
  if (!webhookUrl) {
    return { sent: false, reason: "not-configured" };
  }
  const payload = buildAdminWebhookPayload(env, event);
  try {
    const init = {
      method: "POST",
      headers: { "content-type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "follow"
    };
    if (typeof AbortSignal?.timeout === "function") {
      init.signal = AbortSignal.timeout(8000);
    }
    const response = await fetch(webhookUrl, init);
    return { sent: response.ok, status: response.status };
  } catch (error) {
    return { sent: false, reason: error?.message || "network-error" };
  }
}

export function dispatchAdminAlert(env, ctx, event) {
  const webhookUrl = text(env?.ADMIN_NOTIFY_WEBHOOK_URL, 500);
  if (!webhookUrl) return;
  const promise = sendAdminAlert(env, event).catch(() => ({ sent: false }));
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(promise);
  }
  return promise;
}

async function lookupFirebaseUser(claims, env) {
  if (!env.FIREBASE_WEB_API_KEY) throw Object.assign(new Error("Configuração de autenticação indisponível."), { code: "internal", status: 500 });
  const response = await fetch(`${TOKEN_ROOT}?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ idToken: claims.__idToken })
  });
  const data = await response.json().catch(() => ({}));
  const user = data.users?.[0];
  if (!response.ok || !user || user.localId !== claims.sub) {
    throw Object.assign(new Error("Não foi possível confirmar a conta."), { code: "unauthenticated", status: 401 });
  }
  if (user.disabled === true) {
    throw Object.assign(new Error("Esta conta está desativada."), { code: "permission-denied", status: 403 });
  }
  return user;
}

export async function notifyRegistration(claims, input, env, ctx) {
  const user = await lookupFirebaseUser(claims, env);
  const uid = claims.sub;
  const displayName = text(input?.displayName || user.displayName || claims.name || "", 100);
  const businessName = text(input?.businessName || "", 80);
  const slug = slugify(input?.slug || "");
  const market = text(input?.market, 10).toLowerCase() === "pl" ? "pl" : "br";
  const userEmail = text(user.email || claims.email || "", 254);

  // Deduplicate strictly once per UID in Firestore so this endpoint cannot be spammed
  const accessToken = await env.getGoogleAccessToken();
  const markerDocName = `${DOC_ROOT}/adminNotifications/reg_${uid}`;
  const commitRes = await fetch(`${DB_ROOT}:commit`, {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
    body: JSON.stringify({
      writes: [
        {
          currentDocument: { exists: false },
          update: {
            name: markerDocName,
            fields: {
              kind: { stringValue: "registration" },
              uid: { stringValue: uid },
              email: { stringValue: userEmail },
              displayName: { stringValue: displayName },
              businessName: { stringValue: businessName },
              slug: { stringValue: slug }
            }
          },
          updateTransforms: [{ fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" }]
        }
      ]
    })
  });

  if (!commitRes.ok) {
    const errPayload = await commitRes.json().catch(() => ({}));
    const statusStr = String(errPayload?.error?.status || "");
    const msgStr = String(errPayload?.error?.message || "");
    if (commitRes.status === 409 || statusStr === "ALREADY_EXISTS" || /already exists/i.test(msgStr)) {
      return { ok: true, alreadyNotified: true };
    }
    // Non-fatal: never break user signup UX
    return { ok: true, notified: false };
  }

  dispatchAdminAlert(env, ctx, {
    kind: "registration",
    market,
    userName: displayName || userEmail,
    userEmail,
    businessName,
    slug
  });

  return { ok: true, notified: true };
}
