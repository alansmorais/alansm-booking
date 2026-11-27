# AlanSM Booking — REC-3: Commercial Launch Checklist & Actionable Acceptance Criteria

**Document Version:** 1.0 (REC-3 Audit Deliverable)  
**Target Project:** `gen-lang-client-0623364466`  
**Location:** `C:\Users\alanp\.gemini\antigravity\scratch\alansm-booking\reports\REC-3-LAUNCH-CHECKLIST.md`  

This document defines actionable checklist items, implementation requirements, and strict acceptance criteria for all **P0 (Launch Blockers)** and **P1 (MVP Requirements)** identified in the REC-3 Comprehensive Audit.

---

## 1. P0 Findings — Critical Launch Blockers

### [ ] P0-01: Firebase Project Upgrade to Blaze Plan & Budget Limits
* **Finding ID:** P0-01
* **Severity:** FATAL LAUNCH BLOCKER
* **Description:** Cloud Functions v2 and external network calls (Asaas API) are blocked under the Spark (Free) plan.
* **Actionable Steps:**
  1. Project owner accesses [Google Cloud Billing Console](https://console.cloud.google.com/billing) and links a valid payment method.
  2. In the [Firebase Console](https://console.firebase.google.com/project/gen-lang-client-0623364466/usage/details), upgrade from Spark to Blaze (Pay-as-you-go).
  3. In Google Cloud Billing, create a **Budget Alert**:
     - Budget amount: R$ 30,00 / month.
     - Thresholds: Alert at 50% (R$ 15,00), 80% (R$ 24,00), and 100% (R$ 30,00).
     - Recipient: `kontakt@alansmsolutions.com` and owner email.
* **Acceptance Criteria:**
  - [ ] Running `firebase deploy --only functions --dry-run` or inspecting project tier confirms Blaze active.
  - [ ] Budget alert notifications confirmed active in GCP Billing console.

---

### [ ] P0-02: Fix `agendar.html` Firebase SDK Script Loading
* **Finding ID:** P0-02
* **Severity:** CRITICAL FUNCTIONAL BLOCKER
* **Description:** [`agendar.html`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/agendar.html) does not import Firebase Web SDK scripts or [`firebase-storage-adapter.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/js/adapters/firebase-storage-adapter.js). When in Firebase mode, customer bookings silently fall back to `local_mock` and are lost.
* **Actionable Steps:**
  1. Open [`agendar.html`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/agendar.html) before line 271.
  2. Insert the Firebase v10.12.0 compat CDN script tags:
     ```html
     <script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js"></script>
     <script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-auth-compat.js"></script>
     <script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore-compat.js"></script>
     <script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-functions-compat.js"></script>
     <script src="js/firebase-config.js"></script>
     <script src="js/adapters/firebase-storage-adapter.js"></script>
     ```
  3. Ensure the script loading order maintains: config -> core -> adapters -> services -> page script.
* **Acceptance Criteria:**
  - [ ] In browser console on `agendar.html`, `window.firebase` is defined and `window.FirebaseStorageAdapter` is a function.
  - [ ] When `activeStorageProvider: 'firebase'`, `SaasStorage.getInstance()` returns an instance of `FirebaseStorageAdapter` without warning logs.

---

### [ ] P0-03: Implement `handleAsaasWebhook` Cloud Function
* **Finding ID:** P0-03
* **Severity:** CRITICAL BUSINESS & SECURITY BLOCKER
* **Description:** Firestore rules forbid clients from updating `subscriptionStatus`. Without a backend webhook handler, paid customers remain in expired status.
* **Actionable Steps:**
  1. In [`functions/index.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/functions/index.js), export an HTTP Cloud Function:
     ```javascript
     const { onRequest } = require("firebase-functions/v2/https");
     exports.handleAsaasWebhook = onRequest({ region: "southamerica-east1", cors: false }, async (req, res) => { ... });
     ```
  2. Implement signature/token validation checking the incoming `asaas-access-token` header against a secure environment secret (`ASAAS_WEBHOOK_SECRET`).
  3. Handle events:
     - `PAYMENT_RECEIVED` / `PAYMENT_CONFIRMED`:
       - Extract `externalReference` (which must be `tenantId`).
       - Use Firebase Admin SDK: `db.collection('tenants').doc(tenantId).update({ subscriptionStatus: 'active', updatedAt: FieldValue.serverTimestamp() })`.
     - `PAYMENT_OVERDUE` / `SUBSCRIPTION_CANCELED`:
       - Update `subscriptionStatus: 'past_due'` or `'canceled'`.
  4. Ensure idempotent processing (ignore duplicate webhook deliveries for already processed event IDs).
  5. Return HTTP 200 OK to Asaas.
* **Acceptance Criteria:**
  - [ ] Webhook rejects requests with missing or invalid authentication tokens with HTTP 401.
  - [ ] A simulated `PAYMENT_CONFIRMED` payload updates the tenant's `subscriptionStatus` to `'active'` in Firestore via Admin SDK.

---

### [ ] P0-04: Explicitly Align Region to `southamerica-east1`
* **Finding ID:** P0-04
* **Severity:** CRITICAL ARCHITECTURAL DEFECT
* **Description:** Cloud Functions default to `us-central1`. If Firestore is in São Paulo (`southamerica-east1`), region divergence causes `404 NOT_FOUND` errors.
* **Actionable Steps:**
  1. In [`functions/index.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/functions/index.js), declare global options at the top:
     ```javascript
     const { setGlobalOptions } = require("firebase-functions/v2");
     setGlobalOptions({ region: "southamerica-east1" });
     ```
  2. In [`js/firebase-config.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/js/firebase-config.js), add `region: "southamerica-east1"`.
  3. In [`js/adapters/firebase-storage-adapter.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/js/adapters/firebase-storage-adapter.js), update all callable instantiations:
     ```javascript
     const region = (this.config && this.config.region) || "southamerica-east1";
     const func = window.firebase.app().functions(region).httpsCallable(functionName);
     ```
* **Acceptance Criteria:**
  - [ ] Deployed function URLs show format `https://southamerica-east1-gen-lang-client-0623364466.cloudfunctions.net/...`
  - [ ] Frontend callable invocations successfully resolve to the `southamerica-east1` endpoint without 404 errors.

---

## 2. P1 Findings — Required for Safe Commercial MVP

### [ ] P1-01: Harden Firestore Rules for Direct Appointment Writes
* **Finding ID:** P1-01
* **Severity:** HIGH SECURITY RISK
* **Description:** [`firestore.rules`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/firestore.rules) allows clients to create appointments with status `'pendente'` without validating whether the salon's subscription or trial is valid.
* **Actionable Steps:**
  1. In [`firestore.rules`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/firestore.rules), create helper function:
     ```javascript
     function isTenantSubscriptionValid(tenantId) {
       let tenant = get(/databases/$(database)/documents/tenants/$(tenantId)).data;
       return tenant.subscriptionStatus == 'active' ||
              (tenant.subscriptionStatus == 'trialing' && 
               (tenant.trialEndsAt is timestamp ? request.time < tenant.trialEndsAt : true));
     }
     ```
  2. Update match `/tenants/{tenantId}/appointments/{appointmentId}` create rule:
     ```javascript
     allow create: if isValidAppointment(request.resource.data, tenantId) && 
                      isTenantSubscriptionValid(tenantId) && (
                        isTenantStaff(tenantId) ||
                        request.resource.data.status == 'pendente'
                      );
     ```
* **Acceptance Criteria:**
  - [ ] Direct Firestore write to an expired salon's `/appointments` subcollection is rejected with `PERMISSION_DENIED`.
  - [ ] Valid active/trialing salon accepts legitimate pending appointments.

---

### [ ] P1-02: Master Admin Dashboard (`admin.html`) Cloud Compatibility
* **Finding ID:** P1-02
* **Severity:** HIGH OPERATIONAL RISK
* **Description:** `admin.html` cannot list all tenants or extend trials in Firestore real due to missing Custom Claims and client-side update restrictions.
* **Actionable Steps:**
  1. In [`functions/index.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/functions/index.js), create two dedicated callables:
     - `adminListAllTenants`: Verifies `request.auth.token.admin === true` and queries all documents in `/tenants`.
     - `adminUpdateTenantSubscription`: Verifies `request.auth.token.admin === true` and updates `subscriptionStatus`, `planId`, or `trialEndsAt` via Admin SDK.
  2. Create a one-time script in `functions/scripts/set-admin-claim.js` to set `{ admin: true }` on the platform administrator's UID.
  3. Update [`admin.html`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/admin.html) to call `adminListAllTenants` and `adminUpdateTenantSubscription`.
* **Acceptance Criteria:**
  - [ ] Non-admin user calling `adminListAllTenants` receives `HttpsError("permission-denied")`.
  - [ ] Authenticated administrator with `{ admin: true }` claim loads full platform metrics and can extend trials.

---

### [ ] P1-03: Customer Self-Service Cancellation & Rescheduling
* **Finding ID:** P1-03
* **Severity:** HIGH USER EXPERIENCE GAP
* **Description:** Customers have no self-service link to cancel or reschedule appointments online.
* **Actionable Steps:**
  1. In `bookAppointmentAtomic`, generate a random 32-character `cancellationCode` / token stored in the appointment document.
  2. In [`functions/index.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/functions/index.js), export callable `cancelAppointment`:
     - Parameters: `{ tenantId, appointmentId, cancellationCode, reason }`.
     - Validates token match, checks appointment is not already completed, and updates status to `'cancelado'` with audit timestamp.
  3. Include a cancellation/rescheduling link in the WhatsApp dispatch message:
     `https://booking.alansmsolutions.com.br/agendar.html?s=slug&cancel=appointmentId&token=cancellationCode`.
* **Acceptance Criteria:**
  - [ ] Customer with valid token can cancel appointment online.
  - [ ] Canceled slot immediately becomes available for other customers in `getAvailableSlotsSecure`.
  - [ ] Invalid or mismatched token is rejected.

---

### [ ] P1-04: Bot Protection & Rate Limiting on Public Booking
* **Finding ID:** P1-04
* **Severity:** HIGH ABUSE & SPAM RISK
* **Description:** `bookAppointmentAtomic` and `getAvailableSlotsSecure` are callable without rate limits or bot checks.
* **Actionable Steps:**
  1. Add a hidden honeypot input field (`website_hp`) to the booking form in [`agendar.html`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/agendar.html). If filled, client rejects instantly.
  2. In [`functions/index.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/functions/index.js), implement rate limiting per IP or client phone:
     - Allow maximum 5 appointment creation attempts per phone number per hour.
  3. (Optional / Recommended) Enable Firebase App Check with reCAPTCHA Enterprise on the Web App.
* **Acceptance Criteria:**
  - [ ] Submitting the booking form with honeypot field filled aborts immediately without creating a record.
  - [ ] Attempting more than 5 bookings in one hour from the same client phone returns `resource-exhausted`.

---

### [ ] P1-05: Enforce Explicit `America/Sao_Paulo` (UTC-3) Time Zone
* **Finding ID:** P1-05
* **Severity:** MEDIUM SCHEDULING CONSISTENCY RISK
* **Description:** Scheduling mathematics rely on browser local time and ISO string splitting, which can shift dates on devices set to UTC or during daylight savings anomalies.
* **Actionable Steps:**
  1. In [`js/core/scheduler.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/js/core/scheduler.js) and [`functions/index.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/functions/index.js), standardize date generation using `Intl.DateTimeFormat` with `timeZone: 'America/Sao_Paulo'`:
     ```javascript
     function getSaoPauloToday() {
       return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
     }
     ```
  2. Ensure date comparisons strictly use "YYYY-MM-DD" calendar dates formatted under São Paulo time.
* **Acceptance Criteria:**
  - [ ] A client browser configured in UTC+2 (Europe) or UTC-5 (USA) querying booking slots receives slots aligned to São Paulo business operating hours.

---

## 3. Launch Go/No-Go Decision Gate

| Requirement | Required For | Verification Method | Status |
|---|:---:|---|:---:|
| **All 4 P0 Blockers Resolved** | **Internal Beta & Pilot** | Code review + dry-run deploy | [ ] PENDING |
| **All 5 P1 Blockers Resolved** | **Commercial Launch** | Automated integration tests | [ ] PENDING |
| **End-to-End Pilot with 2 Salons** | **Commercial Launch** | 10 real test appointments + 1 real Pix payment | [ ] PENDING |
| **Legal Documentation (LGPD)** | **Public Launch** | `termos.html` and `privacidade.html` live | [ ] PENDING |

**RECOMMENDATION:** Maintain `activeStorageProvider: 'local_mock'` until P0-01 through P0-04 are resolved. Do not invite paying businesses until P1-01 through P1-05 are validated.
