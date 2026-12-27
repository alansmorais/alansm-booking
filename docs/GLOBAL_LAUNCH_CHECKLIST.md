# Bookei Global Launch Checklist

All global-readiness changes are implemented on branch `feat/global-readiness` in `alansmorais/alansm-booking`. Every new notification/link/payment integration fails safe (no-op) until its secrets are configured.

## 1. Configure Cloudflare Worker secrets (production)

Run from `worker/`:

```bash
# Customer confirmation, cancellation, waitlist & reminder emails (Resend)
npx wrangler secret put RESEND_API_KEY --env production
npx wrangler secret put EMAIL_FROM --env production          # e.g. Bookei <noreply@bookei.app.br>

# Signs stateless self-service cancel links (/manage.html?t=...&a=...&k=...)
# Generate a random 32+ byte secret (e.g. openssl rand -hex 32)
npx wrangler secret put MANAGE_LINK_SECRET --env production

# Optional: enable Stripe recurring BLIK for PLN subscriptions
# Enable Stripe `blik_payments` + `blik_recurring_payments` capabilities FIRST.
npx wrangler secret put STRIPE_PLN_BLIK --env production     # value: 1

# Optional: WhatsApp Cloud API automated reminders (Meta)
npx wrangler secret put WHATSAPP_TOKEN --env production
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID --env production
npx wrangler secret put WHATSAPP_TEMPLATE_REMINDER --env production
```

Verify `GET /health` on production after deploying to confirm `emailConfigured`, `whatsappConfigured`, `manageLinksConfigured`, and `stripeConfigured`.

## 2. Deploy Firestore indexes

Run from the repository root:

```bash
firebase deploy --only firestore:indexes
```

This creates the two new composite indexes required for:
- `appointments` (`COLLECTION_GROUP`: `status ASC`, `startAt ASC`) — scheduled reminders (`runReminders`)
- `waitlist` (`COLLECTION`: `date ASC`, `status ASC`) — slot-freed waitlist alerts (`notifyWaitlistFreed`)

## 3. Deploy the Cloudflare Worker

Run from `worker/`:

```bash
npx wrangler deploy --env production
```

`worker/wrangler.toml` includes a `*/30 * * * *` Cron Trigger in both preview and production to run scheduled appointment reminders every 30 minutes.

## 4. Sync the frontend to live domains

Sync `public/` (including the new `manage.html`, updated `i18n.js`, `auth.js`, `onboarding-flow.js`, `firebase-workspace-adapter.js`, and `app.js`) to `alansmorais/alans.morais` at:
- `/bookei/`
- `/rezerwacje/`

Note: `MANAGE_BASE_URL` defaults to `https://alansmsolutions.com/bookei/manage.html` (or `/rezerwacje/manage.html` for Polish tenants). Override it with `wrangler secret put MANAGE_BASE_URL --env production` if you move the app to its own domain (e.g. `https://app.bookei.app.br/manage.html`).

## 5. Pre-launch checks

- **Firestore data residency:** Check the Firestore database location for project `gen-lang-client-0623364466` in the Firebase Console before selling heavily to EU/UK clinics.
- **Stripe BLIK:** Confirm both `blik_payments` and `blik_recurring_payments` are active in your Stripe Dashboard before setting `STRIPE_PLN_BLIK=1` (off-session BLIK cap is 2,000 PLN).
- **Email domain:** Verify your sending domain (SPF/DKIM) in Resend before setting `EMAIL_FROM`.
- **WhatsApp template:** Create a 4-parameter body template in Meta Business Manager (`client`, `business`, `when`, `manageUrl`) in `en`, `pt_BR`, `pl`, `es`, and `nb` before enabling WhatsApp secrets.
- **Marketing site:** Add a dedicated `/en/pricing` page on `alansmorais/alans.morais` (`bookei-landing` branch) matching the 3 tiers (`Solo`, `Studio`, `Clinic`) and 9 supported Stripe currencies (`USD`, `EUR`, `GBP`, `AUD`, `CAD`, `AED`, `NOK`, `PLN`, `BRL`).

## 6. Next milestone (not in this branch)

- **Stripe Connect deposits & no-show fees:** Requires completing Stripe Connect platform onboarding (Express/Standard accounts) and configuring `application_fee_amount = 0` to keep the 0% commission promise.
- **Generalized custom Pix billing:** Replace hardcoded per-customer billing modules (`espaco-angelica-billing.js`, `salao-michelly-billing.js`) with a tenant-level recurring Pix config.
- **Single frontend source:** Publish `public/` directly from `alansm-booking` via CI instead of maintaining duplicate copies across branches.
