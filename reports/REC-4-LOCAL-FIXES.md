# AlanSM Booking — REC-4: Local Fixes & Milestone 1 Technical Report

**Document Version:** 1.0.0  
**Date:** October 22, 2026  
**Auditor / Engineer:** AlanSM Solutions Engineering  
**Scope:** Milestone 1 Local Remediation (`C:\Users\alanp\OneDrive\Desktop\alansmsolutions\saas`)  
**Status:** **100% IMPLEMENTED & LOCALLY VALIDATED (8/8 TEST SUITES APPROVED)**

---

## 1. Executive Summary & Boundaries

In accordance with the roadmap defined in [`reports/REC-3-COMPLETE-PROJECT-AUDIT.md`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/reports/REC-3-COMPLETE-PROJECT-AUDIT.md) and the constraints of Stage REC-4:
- All **Milestone 1 local fixes** have been implemented directly in the AlanSM Booking repository.
- **Strict Boundary Adherence:**
  - **Zero remote actions:** No `firebase deploy`, no `firebase use`, no production infrastructure changes.
  - **Zero billing actions:** No Google Cloud billing account or Blaze plan changes were executed.
  - **Demonstration mode preserved:** `activeStorageProvider: 'local_mock'` in [`js/config.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/js/config.js) remains intact.
  - **100% Regression-free:** 8 comprehensive test suites (comprising 105 automated unit, integration, and security checks) passed with zero failures.

---

## 2. Technical Breakdown of Implemented Fixes

### Fix 1: Public Booking Integration & Silent Fallback Elimination (P0-02)

#### Problem
In earlier revisions, [`agendar.html`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/agendar.html) lacked Firebase Web SDK script imports. Furthermore, [`js/adapters/storage-adapter.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/js/adapters/storage-adapter.js) contained a silent fallback mechanism: if `provider === 'firebase'` but the adapter failed to load, it logged a `console.warn` and quietly instantiated `LocalMockStorageAdapter`. This masked broken production environments and caused public bookings to write to browser `localStorage` instead of Firestore.

#### Solution Implemented
1. **Added Firebase Web SDK & Adapter Script Tags to [`agendar.html`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/agendar.html):**
   ```html
   <!-- Firebase Web SDK Compat v10.12.0 -->
   <script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js"></script>
   <script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-auth-compat.js"></script>
   <script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore-compat.js"></script>
   <script src="https://www.gstatic.com/firebasejs/10.12.0/firebase-functions-compat.js"></script>

   <script src="js/firebase-config.js"></script>
   <script src="js/adapters/firebase-storage-adapter.js"></script>
   ```
2. **Eliminated Silent Fallback in [`js/adapters/storage-adapter.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/js/adapters/storage-adapter.js):**
   When `activeStorageProvider === 'firebase'`, `SaasStorage.getInstance()` checks `window.FirebaseStorageAdapter`. If not found, it throws a descriptive `Error`:
   ```javascript
   if (provider === 'firebase') {
     const fbCfg = (typeof window !== 'undefined' ? window.FIREBASE_CONFIG : (typeof FIREBASE_CONFIG !== 'undefined' ? FIREBASE_CONFIG : null));
     let FirebaseClass = null;
     if (typeof window !== 'undefined') {
       FirebaseClass = window.FirebaseStorageAdapter || null;
     } else if (typeof require !== 'undefined') {
       try { FirebaseClass = require('./firebase-storage-adapter.js'); } catch (e) { FirebaseClass = null; }
     }

     if (FirebaseClass) {
       this._instance = new FirebaseClass(fbCfg);
     } else {
       throw new Error(
         '[SaasStorage] O provedor selecionado em js/config.js é "firebase", mas o FirebaseStorageAdapter ' +
         'ou o SDK do Firebase não foram carregados na página. ' +
         'Certifique-se de incluir os scripts do Firebase e js/adapters/firebase-storage-adapter.js nesta página.'
       );
     }
   }
   ```
3. **Surfaced Visible Storage Error Banner in [`agendar.html`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/agendar.html):**
   Added `#provider-error-alert` banner in HTML. `loadTenantContext()` catches initialization exceptions and renders an informative alert to the user rather than leaving the booking screen hanging in an indefinite loading state.

---

### Fix 2: Firebase Region Consistency — `southamerica-east1` (P0-04)

#### Problem
The dedicated Firestore database is provisioned in São Paulo (`southamerica-east1`), whereas Cloud Functions v2 and frontend `httpsCallable` calls default to `us-central1`. This region divergence would result in HTTP 404 / `NOT_FOUND` errors upon calling Cloud Functions from Brazil.

#### Solution Implemented
1. **Configured Region in [`js/firebase-config.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/js/firebase-config.js):**
   ```javascript
   const FIREBASE_CONFIG = {
     // ...
     region: "southamerica-east1",
     // ...
   };
   ```
2. **Added `_getFunctions()` Helper to [`js/adapters/firebase-storage-adapter.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/js/adapters/firebase-storage-adapter.js):**
   ```javascript
   _getFunctions() {
     if (typeof window === 'undefined' || !window.firebase || !window.firebase.functions) {
       return null;
     }
     const region = (this.config && this.config.region) || 'southamerica-east1';
     let functionsInstance = null;
     try {
       functionsInstance = window.firebase.app().functions(region);
     } catch (e) {
       functionsInstance = window.firebase.functions(region);
     }

     if (this.config && this.config.useEmulator && functionsInstance) {
       try {
         const host = this.config.emulatorHost || '127.0.0.1';
         const port = (this.config.emulatorPorts && this.config.emulatorPorts.functions) || 5001;
         functionsInstance.useEmulator(host, port);
       } catch (e) {}
     }
     return functionsInstance;
   }
   ```
3. **Replaced All 4 `httpsCallable` Invocations in Adapter:**
   - `registerTenantAccount` -> `this._getFunctions().httpsCallable('registerTenantAccount')`
   - `addProfessionalAtomic` -> `this._getFunctions().httpsCallable('addProfessionalAtomic')`
   - `getAvailableSlotsSecure` -> `this._getFunctions().httpsCallable('getAvailableSlotsSecure')`
   - `bookAppointmentAtomic` -> `this._getFunctions().httpsCallable('bookAppointmentAtomic')`
4. **Set Global Options in [`functions/index.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/functions/index.js):**
   ```javascript
   const { setGlobalOptions } = require("firebase-functions/v2");
   const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");

   // Configura a região canônica para todas as Cloud Functions v2 do AlanSM Booking
   setGlobalOptions({ region: "southamerica-east1" });
   ```

---

### Fix 3: Asaas Webhook Implementation — `handleAsaasWebhook` (P0-03)

#### Problem
Paid subscriptions could not be activated automatically in Firestore upon receiving Pix, credit card, or bank slip payments from Asaas. Accounts would remain in `trialing` until expiration, causing unwarranted service pauses.

#### Solution Implemented
Added authoritative `handleAsaasWebhook` HTTPS endpoint in [`functions/index.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/functions/index.js) with the following security safeguards:
1. **HTTP Method Guard:** Enforces `POST` only; returns `405 Method Not Allowed` for any other HTTP verb.
2. **Authoritative Token Authentication:**
   Checks `req.headers["asaas-access-token"] === process.env.ASAAS_WEBHOOK_SECRET`. Rejects unauthorized or spoofed webhooks with `401 Unauthorized`.
3. **Event Idempotency Protection:**
   Extracts `eventId = payload.id || "${event}_${payment.id}"`. Queries `/processed_webhooks/{eventId}` in Firestore. If the event was previously processed, returns `200 OK` with `{ status: "already_processed" }` to prevent double-processing on webhook retries.
4. **Tenant Resolution with Zero Client Trust:**
   Locates tenant via `externalReference` (on payment or subscription) or by querying `asaasCustomerId` in `/tenants`.
5. **Canonical Event Mapping:**
   - `PAYMENT_RECEIVED`, `PAYMENT_CONFIRMED`: Sets `subscriptionStatus: "active"`, stores `lastPaymentDate` and `currentPeriodEnd`.
   - `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`, `PAYMENT_DELETED`: Sets `subscriptionStatus: "past_due"`.
   - `SUBSCRIPTION_INACTIVATED`, `SUBSCRIPTION_DELETED`: Sets `subscriptionStatus: "canceled"`.
6. **Atomic Batch Commit:** Updates tenant record and writes audit trail in `/processed_webhooks/{eventId}` atomically via Firebase Admin SDK.

---

### Fix 4: Master Admin Architecture Review (`admin.html`)

#### Findings & Security Analysis
[`admin.html`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/admin.html) currently manages multi-tenant data in demonstration mode (`local_mock`) through `storage.listTenants()`, `storage.saveTenant()`, and `resetDemoData()`.

When connecting to Cloud Firestore:
- **Do NOT weaken `firestore.rules`:** `firestore.rules` (line 287) strictly enforces `areImmutableFieldsUnchanged(['subscriptionStatus', 'planId', 'trialEndsAt', ...])` for client updates. Weakening this rule to allow `admin.html` direct client writes would create a catastrophic vulnerability where any tenant owner could alter their own billing status.
- **Required Cloud Architecture for Milestone 2:**
  1. **Firebase Auth Custom Claims:** System administrators must receive `{ admin: true }` via Firebase Admin SDK.
  2. **Dedicated Admin Cloud Function (`adminListAllTenants`):**
     Verifies `request.auth.token.admin === true`, queries all tenants via Admin SDK, and returns tenant metrics.
  3. **Dedicated Admin Cloud Function (`adminUpdateTenantSubscription`):**
     Verifies `request.auth.token.admin === true`, performs manual plan upgrades or trial extensions via Admin SDK, and records an audit log.

---

## 3. Verification & Automated Test Evidence

All 8 test suites were executed in sequence via the master test runner [`scratch/run_all_test_suites.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/scratch/run_all_test_suites.js):

| Suite | File | Checks | Status | Description |
|---|---|:---:|:---:|---|
| **1. Motor de Agendamento** | `test_scheduler.js` | 13 | **PASS** | Anti-overbooking interval math, adjacent slots, lunch break exclusion. |
| **2. Isolamento Multi-Tenant** | `test_isolation_and_business_rules.js` | 12 | **PASS** | Cross-tenant isolation, 7-day trial limits, plan upgrade checks. |
| **3. Auditoria de Segurança Modular** | `test_security_audit.js` | 26 | **PASS** | Default deny, PII protection, immutable billing fields, contract parity. |
| **4. Firebase Auth & Segurança** | `test_firebase_auth.js` | 22 | **PASS** | Input validation, Portuguese auth error translation, member verification. |
| **5. Scripts Inline dos HTMLs** | `test_html_inline_scripts.js` | 4 | **PASS** | DOM rendering and script execution across `index`, `agendar`, `painel`, `admin`. |
| **6. Fluxo de Seleção e Slots** | `test_agendar_flow.js` | 3 | **PASS** | Dynamic service/professional selection and available slot generation in `agendar.html`. |
| **7. Integração Firebase** | `test_firebase_integration.js` | 8 | **PASS** | Storage factory switching, rules matrix, backend concurrency simulation. |
| **8. Regressão REC-4** | `test_rec4_fixes.js` | 17 | **PASS** | **SDK tags in `agendar.html`, non-silent fallback, `southamerica-east1` region, Asaas webhook token/idempotency/status mapping, and immutable rules.** |
| **CONSOLIDAÇÃO GERAL** | **All 8 Suites** | **105** | **100% PASS** | **Zero failures across all suites.** |

---

## 4. Modified Files Manifest

| File Path | Description of Changes |
|---|---|
| [`agendar.html`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/agendar.html) | Added Firebase Compat v10.12.0 SDK script tags + config + adapter; added `#provider-error-alert` UI banner. |
| [`js/firebase-config.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/js/firebase-config.js) | Added `region: "southamerica-east1"`. |
| [`js/adapters/storage-adapter.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/js/adapters/storage-adapter.js) | Eliminated silent fallback to `local_mock`; throws explicit Error when Firebase adapter is unavailable. |
| [`js/adapters/firebase-storage-adapter.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/js/adapters/firebase-storage-adapter.js) | Added `_getFunctions()` helper targeting `southamerica-east1` and routing all 4 `httpsCallable` calls through it. |
| [`functions/index.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/functions/index.js) | Added `setGlobalOptions({ region: "southamerica-east1" })`; implemented `handleAsaasWebhook` with token auth & idempotency. |
| [`scratch/test_rec4_fixes.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/scratch/test_rec4_fixes.js) | Comprehensive regression test suite covering all REC-4 changes (17 tests). |
| [`scratch/run_all_test_suites.js`](file:///C:/Users/alanp/.gemini/antigravity/scratch/alansm-booking/scratch/run_all_test_suites.js) | Master test runner orchestrating all 8 suites. |

---

## 5. Next Steps (Roadmap to Commercial Launch)

1. **User Action Required (P0-01):** Upgrade Firebase project `gen-lang-client-0623364466` to the **Blaze plan** with a conservative budget alert (e.g. R$ 30,00/month) in the Google Cloud Console.
2. **Proceed to Milestone 2 (MVP Hardening):**
   - Patch `firestore.rules` appointment creation rule to check tenant subscription status (P1-01).
   - Implement `adminListTenants` Cloud Function and `{ admin: true }` Custom Claim for `admin.html` (P1-02).
   - Implement tokenized customer self-service cancellation and rescheduling (P1-03).
