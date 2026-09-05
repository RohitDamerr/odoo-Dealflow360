# DealFlow360 — Backend README

Ye document backend (`backend/src`) ke har folder/file ka **kaam**, **connectivity** (kaun kisko call karta hai / kaun kis pe depend karta hai) aur **kyun** waisa banaya gaya hai — sab ek jagah, detail mein. Pehle poore system ke **workflows** samjhaye gaye hain (kyunki ye samajhna zaroori hai ki files ek doosre se kis maksad se judi hain), uske baad har folder/file ka breakdown hai.

---

## 0. Tech stack aur run karne ka tareeka

- **Runtime**: Node.js + Express 5
- **DB**: PostgreSQL, **Prisma ORM** se access hota hai (`prisma/schema.prisma` hi single source of truth hai models/enums ke liye)
- **Auth**: Pure JWT Bearer tokens (koi cookie nahi) — access token (15 min) + DB-backed refresh token (7 din, rotate hota hai)
- **Validation**: Joi (`middleware/validate.middleware.js` se wired)
- **Rate limiting**: `express-rate-limit`
- **Docs**: Swagger UI (`/api/docs`, `src/docs/swagger.js` se generate hota hai)

```
npm install
npm run prisma:generate     # Prisma client generate (schema badalne ke baad zaroori)
npm run prisma:migrate      # naya migration banao/apply karo
npm run seed                # seed data (5 roles, catalog, quotations — README ke Part 2 mein)
npm run dev                 # nodemon se dev server (PORT env se, default 5000)
```

`.env` mein chahiye: `PORT`, `NODE_ENV`, `DATABASE_URL`, `JWT_SECRET`, `PORTAL_URL` (frontend portal ka base URL, magic-link banane ke liye).

---

## 1. Core Workflows (pehle ye samjho, phir file-breakdown maayne rakhega)

### 1.1 Quote-to-Cash — sabse core workflow, poori engine yahi hai

```
Rep quotation banata hai (draft)
        │  quotation.service.js's create() → pricing.service.js (server-side price resolve, kabhi client-supplied price trust nahi karte)
        ▼
Rep submit karta hai
        │  quotation.service.js's submit()
        │    → riskScore.service.js: computeBlendedRiskScore() — HAR line ka overage sum hota hai
        │      (worst-line nahi, ek limit-cross bhi kaafi hai poori quotation flag karne ke liye)
        │    → determineApprovalLevel(): 0 → none (auto-approved) | ≤threshold → medium (manager) | >threshold → high (manager+finance)
        │    → agar approval chahiye: approvalRouting.service.js's createApprovalChain() — SIRF pehle level ka ApprovalRequest banta hai
        ▼
[agar approval level required]
Manager apni queue mein dekhta hai (level:"manager", status:"pending")
        │  approvalRouting.service.js's approve() / reject() / return()
        │    approve(): agla level (finance) hai toh naya ApprovalRequest banta hai (escalate);
        │               nahi toh Quotation.markApproved() — status=approved + lastApprovedSnapshot freeze
        │    reject(): pehli-baar ka submission tha (koi lastApprovedSnapshot nahi) → status=rejected
        │              YA renegotiation tha (snapshot exista karta hai) → Quotation.rollbackToLastApproved()
        │              (deal nahi marta, purani approved terms pe wapas)
        │    return(): status wapas draft
        ▼
[agar high-risk] Finance apni queue mein dekhta hai (level:"finance", status:"pending")
        │  finance-level row TABHI exist karti hai jab manager apni row approve kar chuka ho
        │  (sequencing guard runtime check nahi hai — structurally guaranteed hai, row hi nahi banti pehle)
        ▼
Quotation approved
        │  fulfillmentSplit.service.js: suggest() (preview) / accept() (persist suggestion) / override() (manual)
        │    — StockItem se availability check, cheapest-warehouse-first greedy fill, reserve() atomic increment
        ▼
Customer ko portal link milta hai (password login YA magic-link — dono issueTokenPair() reuse karte hain)
        │  portal.controller.js — customer sirf apni quotation dekhta hai (CustomerScopeGuard), internal fields
        │  (repId/riskScore/riskLevel/lineRiskSnapshot/lastApprovedSnapshot) STRIP hoti hain, draft kabhi visible nahi
        ▼
Customer negotiate karta hai
        │  comment() — free-text, koi risk recompute NAHI (sirf rep padhega, decide karega)
        │  counterDiscount() — line ka discountPercent turant mutate, status→negotiation, risk recompute NAHI yahan
        │  (rep chahe toh quotation.service.js's replaceLines() se line edit kare — agar approved/sent/negotiation
        │   mein hai, status wapas draft ho jaata hai isi write mein, taaki submit() poora engine dobara chalaye)
        ▼
Customer confirm() karta hai
        │  portalNegotiation.service.js's confirm(): agar current lines EXACTLY lastApprovedSnapshot se match
        │  karti hain, seedha "confirmed" (risk dobara check hi nahi — warna har high-risk deal loop mein phans jaata)
        │  agar lines badli hain (counterDiscount se), risk dobara compute, zaroorat pade toh wapas approval mein
        ▼
confirmed → invoicing/billing (is scope mein Billing module abhi nahi bana — BACKEND_OVERVIEW.md dekho)
```

**Sabse important cheez jo poori codebase mein baar-baar dohrayi gayi hai**: risk-score aur approval-routing ka engine sirf **ek hi jagah** hai (`riskScore.service.js` + `approvalRouting.service.js`), aur ise 3 alag entry points reuse karte hain — `quotation.service.js`'s `submit()` (rep ka pehla submission), `quotation.service.js`'s `replaceLines()` → phir se `submit()` (renegotiation resubmit), aur `portalNegotiation.service.js`'s `confirm()` (customer ka apna counter-discount trigger). Koi parallel/duplicate approval-logic kahin nahi hai.

### 1.2 Role & Permission Workflow

```
Self-signup (POST /auth/signup) → role HAMESHA "pending" (koi choice nahi client ke paas)
        │
        ▼
Authorized assigner PATCH /users/:id/role se real role deta hai:
  - admin          → sales_manager | sales_rep | finance_ops | customer_portal
  - sales_manager  → sales_rep | customer_portal
  - finance_ops    → customer_portal (SIRF ye)
  - sales_rep      → customer_portal (SIRF ye)
  (ROLE_ASSIGNMENT_MATRIX, config/permissions.js mein — admin khud kabhi is
   route se nahi banta, sirf bootstrap-admin YA admin ka POST /auth/register)

Admin's ALAG, broader tool: PATCH /users/:id (users:manage) — kisi bhi
ALREADY-provisioned user ka role/name/email badal sakta hai, "admin" bhi
valid target hai. Last-admin guard: sole admin ko demote nahi kar sakte.

sales_manager ka ALAG, narrow tool: same PATCH /users/:id route, par
"users:assign_role:sales_rep_only" permission se — SIRF role:"sales_rep",
SIRF target jo already sales_rep/pending ho (admin/finance_ops/customer_portal
account ko chhoo bhi nahi sakta, koi bhi field).
```

### 1.3 Approval Oversight (admin) — "dekh sakta hai, substitute nahi ban sakta"

`admin` `approvals:act` mein hai hi nahi — `POST /approvals/:id/approve|reject|return` route-level pe hi 403 deta hai admin ko. Iski jagah `POST /approvals/:id/admin-note` (permission: `approvals:admin-note`) hai — sirf `AuditLog` mein note likhta hai, `ApprovalRequest.status` kabhi nahi badalta. Admin ki asli "power" role-provisioning hai (1.2), approval-queue clear karna nahi.

### 1.4 Data-scoping — ek pattern, har jagah dohraya gaya

Har module apne data ko role ke hisaab se scope karta hai, isi repeating pattern se:
| Kaun | Kahan scope hoti hai | Kaise |
|---|---|---|
| `sales_rep` | quotations, fulfillment, dashboard reports | `repId = self` force hota hai, chahe query mein kuch bhi ho |
| `customer_portal` | portal ki har cheez | `CustomerScopeGuard.apply` se `req.customerScope = req.user.customerId`, har query isi se filter |
| `sales_manager` (reports) | — | koi teamId concept schema mein nahi hai, isliye unscoped hi rehta hai (documented simplification) |
| baaki sab (admin/manager/finance) | — | unscoped by default |

---

## 2. Folder-by-folder, file-by-file

### `src/server.js` — entry point
Sirf 2 kaam: `connectDB()` (Prisma `$connect`) await karta hai, phir `app.listen(PORT)`. Koi business logic nahi — `app.js` se poora Express app import karta hai.

### `src/app.js` — Express app assembly (middleware + route mounting order)
Ye file **poori app ka wiring diagram** hai — order yahan matter karta hai:
```
helmet() → cors({origin:true}) → compression() → morgan(dev/combined) → express.json()
  → /api/health (RateLimiter se PEHLE — uptime checks throttle nahi hone chahiye)
  → /api/docs (Swagger UI)
  → RateLimiter.api (/api ke baaki sab pe generous backstop)
  → /api/auth (+ RateLimiter.auth, isi ke upar stack hota hai)
  → har module ka router (/api/users, /api/products, /api/quotations, ...)
  → 404 handler (koi route match na ho toh)
  → ErrorHandler.handle (SABSE LAST — 4-arg signature se Express isse error-handler pehchanta hai)
```
Har naya module yahan ek line se mount hota hai — routes.js khud apna auth/permission/validation lagata hai, app.js sirf path assign karta hai.

### `src/seed.js` — dev/demo data
`npm run seed` se chalta hai. **Real service classes reuse karta hai** (raw Prisma writes nahi) — `QuotationService`, `ApprovalRoutingService`, `FulfillmentSplitService`, `PortalNegotiationService` — taaki risk-score/approval-routing/stock-reservation/audit-log sab EXACTLY waisi hi bane jaisi live API se banti. Idempotent hai (email/name se upsert, kabhi hardcoded id se nahi). 5 roles + catalog + pricing + warehouses/stock + 4 quotations alag-alag lifecycle stage pe (draft / pending-manager / pending-finance / approved+fulfilled+negotiated) seed karta hai. Poori list `../USERS.md` mein hai.

---

### `src/config/` — shared singletons aur constants

| File | Kaam | Kaun use karta hai |
|---|---|---|
| `prisma.js` | Ek hi shared `PrismaClient` instance export karta hai | **Sab kuch** — har model file, har service, seed.js. Har request pe naya client banane se connection pool exhaust ho jaata |
| `db.js` | `prisma.$connect()` wrap karta hai | sirf `server.js` |
| `constants.js` | Token TTLs, bcrypt cost, pagination defaults/max, dono rate-limit configs — sab ek jagah | `auth.service.js` (TTL), `User.js` (bcrypt), `pagination.js` (page sizes), `rateLimit.middleware.js` (limits) |
| `permissions.js` | **RBAC ka single source of truth** — `"permission-key": [roles...]` map + `ROLE_ASSIGNMENT_MATRIX` (pending→role fine-grained) | `role.middleware.js` (`can`/`canAny`) har route se, `users.controller.js` (`ROLE_ASSIGNMENT_MATRIX`) |

---

### `src/middleware/` — request pipeline ke reusable pieces (RBAC.md ka 3-layer design: coarse route-gate → fine-grained per-record check → data-scope)

| File | Kaam | Connectivity |
|---|---|---|
| `auth.middleware.js` (`AuthGuard.verify`) | `Authorization: Bearer <token>` se JWT verify karta hai, `req.user = {id, role, customerId?}` set karta hai | **Har protected route** ka pehla middleware. `auth.service.js`'s `issueAccessToken` jo payload banata hai, wahi yahan decode hota hai |
| `role.middleware.js` (`PermissionGuard.can`/`canAny`) | `config/permissions.js` se allowed roles nikaal ke `req.user.role` match karta hai | Har route mein `AuthGuard` ke turant baad. `canAny` tab use hota hai jab 2 alag permission keys ek hi route serve kar sakti hain (e.g. `users:manage` YA `users:assign_role:sales_rep_only`) |
| `scopeToCustomer.middleware.js` (`CustomerScopeGuard.apply`) | `req.customerScope = req.user.customerId` set karta hai | **Sirf** `modules/portal/*` routes, `portal:own` permission check ke baad |
| `validate.middleware.js` (`RequestValidator.body`/`.query`) | Joi schema se validate karta hai — `.body()` unknown keys silently strip karta hai, `.query()` reject karta hai (typo'd filter DB tak na pahunche) | Har route jiske paas ek `*.validation.js` schema hai. `req.body` overwrite hota hai validated value se; query ka result `req.validatedQuery` mein jaata hai (Express 5's `req.query` getter fresh recompute karta hai, isliye ek alag property zaroori hai) |
| `rateLimit.middleware.js` (`RateLimiter.api`/`.auth`) | `express-rate-limit` wrap karta hai | `.api` poore `/api` pe (health chhod ke), `.auth` `/api/auth` ke upar stack hota hai (dono ek saath lagu hote hain auth routes pe) |
| `error.middleware.js` (`ErrorHandler.handle`) | Har error ko `{success:false, errorCode, message, errors}` shape mein badalta hai | `app.js` mein SABSE LAST mounted. `utils/ApiError.js` ke `statusCode`/`code` use karta hai, warna `DEFAULT_ERROR_CODES` fallback |

---

### `src/models/` — Prisma-wrapping data-access classes (business logic NAHI, sirf DB access + entity behavior)

Har model class **static-only** hai (instances nahi banti) — sirf ek jagah rakhta hai us table ke saare Prisma calls. Jahan behavior chahiye (password compare, JSON serialization strip), ek chhota `*Entity` class wrap karta hai raw row ko.

| Model | Kaam | Kisse connect hai |
|---|---|---|
| `User.js` | User CRUD, password hash/compare, `toJSON()` se `passwordHash` hamesha strip, `customerId` sirf `customer_portal` role ke liye dikhata hai | `auth.service.js`, `users.controller.js`, `portal-auth.service.js` |
| `Customer.js` | Customer CRUD + `hasPortalUser()` (ek customer ke paas portal account hai kya check) | `customers.controller.js`, `auth.service.js` (signup ke baad customer_portal link — ab `users.controller.js`'s `assignRole`/`updateUser` mein), `portal-auth.service.js` |
| `RefreshToken.js` | Issue/rotate/revoke, theft-detection (`revokeAllForUser`) | `auth.service.js`'s `refresh()` |
| `MagicLinkToken.js` | Single-use portal login link (hash-only storage) | `portal-auth.service.js` |
| `Quotation.js` | **Sabse bada/central model** — create/findById/list/replaceLines/updateAfterSubmit (atomic double-submit guard)/markApproved/rollbackToLastApproved/updateRiskFields/`toLineInput` (snapshot helper) | `quotation.service.js`, `approvalRouting.service.js`, `portalNegotiation.service.js`, `portal.controller.js`, `dealHealth.service.js`, `fulfillmentSplit.service.js` |
| `ApprovalRequest.js` | Ek row per approval STEP (manager/finance), atomic conditional `updateStatus`, `findPending` (level+quotationId se) | `approvalRouting.service.js`, `approvals.controller.js`, `quotation.service.js` (manager-review-edit guard) |
| `Product.js` / `PriceList.js` | Catalog + tier/currency price adjustments | `pricing.service.js` (batched lookup, N+1 se bachne ke liye), `products.controller.js`/`pricelists.controller.js` |
| `DiscountConfig.js` / `ApprovalChainRule.js` | Singleton config docs (in-process cached, save pe invalidate) — tier/category ceilings + finance escalation threshold | `riskScore.service.js` (har submit pe read hota hai), `discount-tiers.controller.js` |
| `Warehouse.js` / `StockItem.js` | Warehouses + per-(warehouse,product) stock, atomic `reserve()` (DB CHECK constraint se oversell rokta hai) | `fulfillmentSplit.service.js`, `warehouses.controller.js` |
| `FulfillmentSplit.js` | Ek row per (line, warehouse) allocation | `fulfillmentSplit.service.js`, `fulfillment.controller.js` |
| `NegotiationMessage.js` | Ek thread per quotation, `authorRole` se pata chalta hai kaun bola (customer ya internal) | `quotation.service.js` (rep side), `portalNegotiation.service.js` (customer side) — **ek hi thread, do writers** |
| `UpsellRule.js` | Admin-configured co-purchase pairing | `upsell.service.js`, `upsell-rules.controller.js` |
| `DealHealthAlert.js` | Stalled-deal / discount-anomaly findings | `dealHealth.service.js` |
| `AuditLog.js` | Generic `{entityType, entityId, action, actorId, reason}` — har sensitive action isi se traceable hai | **Har service jo state badalta hai** (quotation submit, approve/reject, role change, fulfillment override, deal-health action) |

---

### `src/services/` — cross-model business logic (yahan asli "kaise kaam karta hai" wala logic hai)

| Service | Kaam | Compose karta hai |
|---|---|---|
| `riskScore.service.js` | **Blended discount risk score** — `effectiveCeiling = min(tierCeiling, categoryCeiling)`, `overage = max(0, given-limit)`, blendedScore = SUM (worst-line nahi). `determineApprovalLevel()`: 0→none, ≤threshold→medium, >threshold→high | `DiscountConfig`, `ApprovalChainRule` models. Consume karte hain: `quotation.service.js`, `portalNegotiation.service.js` |
| `approvalRouting.service.js` | Approval chain create/advance/finalize/rollback + admin-note. `_assertActorCanAct` — manager/finance mutual exclusion | `ApprovalRequest`, `Quotation` models. Consume karta hai: `quotation.service.js` (submit), `portalNegotiation.service.js` (confirm), `approvals.controller.js` |
| `pricing.service.js` | Server-side unit-price resolution (base price + tier/currency adjustment) — client price kabhi trust nahi hota | `Product`, `PriceList` models. Consume karta hai: `quotation.service.js` |
| `upsell.service.js` | Cart products se co-purchase suggestions, margin-threshold filter | `UpsellRule` model. Consume karta hai: `quotations.controller.js`'s `upsellSuggestions` |
| `fulfillmentSplit.service.js` | Warehouse-split algorithm (cheapest-first greedy), suggest/accept/override, atomic stock reserve | `Quotation`, `StockItem`, `FulfillmentSplit`, `AuditLog` models. Consume karta hai: `fulfillment.controller.js` |
| `dealHealth.service.js` | Stalled-deal scan (idle N din) + discount-anomaly scan (rep ke apne average se zyada) | `Quotation`, `DealHealthAlert`, `AuditLog` models. Consume karta hai: `deal-health.controller.js` |
| `reporting.service.js` | Dashboard aggregates (`groupBy`/`aggregate`, kabhi fetch-then-reduce nahi) | Raw Prisma. Consume karta hai: `dashboard.controller.js` |
| `auth.service.js` (modules/auth ke andar hai, par conceptually yahi layer) | Signup (hamesha pending)/register/login/bootstrap-admin/refresh — **`issueTokenPair()` ek hi jagah se dono login paths (password + magic-link) ka JWT banta hai** | `User`, `RefreshToken` models. `portal-auth.service.js` isse **compose** karta hai (extend nahi) |
| `portal-auth.service.js` | Magic-link request/verify — `auth.service.js`'s `issueTokenPair()` reuse karta hai taaki dono paths identical token shape dein | `Customer`, `MagicLinkToken`, `User` models + `AuthService` |
| `quotation.service.js` (modules/quotations ke andar) | Create/submit/replaceLines (rep + manager-review dono branches)/messages/discount-check | Sabse zyada services compose karta hai: `PricingService`, `RiskScoreService`, `ApprovalRoutingService` |
| `portalNegotiation.service.js` | Comment/counter-discount/confirm — customer-side actions | `RiskScoreService`, `ApprovalRoutingService` (**same engine reuse**, koi parallel path nahi) |

---

### `src/utils/` — chhote, generic helpers (koi business logic nahi)

| File | Kaam |
|---|---|
| `ApiError.js` | `Error` subclass — `statusCode`, `errors[]`, `code` carry karta hai. Har controller jo error throw karta hai isi ko use karta hai |
| `asyncHandler.js` | Async route handler ko wrap karta hai — rejected promise `next(err)` tak pahunchti hai, har controller mein try/catch nahi likhna padta |
| `pagination.js` | `parsePagination(query)` (page/limit clamp + skip/take derive) + `buildPageMeta` — har list endpoint yahi reuse karta hai |
| `validators.js` | `cuidId` — Prisma cuid() id format ka ek reusable Joi schema, har `*.validation.js` mein foreign-key ids ke liye |

---

### `src/modules/` — har business-domain ka apna folder (`*.routes.js` → `*.controller.js` → service/model)

Har module ka structure same pattern follow karta hai:
```
*.routes.js       → middleware chain wire karta hai (AuthGuard → PermissionGuard → [CustomerScopeGuard] → RequestValidator) → controller method
*.controller.js   → HTTP concerns (req/res/status codes), business logic service/model ko delegate
*.validation.js   → Joi schemas (body/query shape)
*.service.js      → (jin modules mein complex business logic hai — auth, quotations)
```

| Module | Route prefix | Core permission(s) | Kya karta hai |
|---|---|---|---|
| `health/` | `/api/health` | koi nahi (rate-limit se bhi pehle) | uptime check |
| `auth/` | `/api/auth` | zyada routes unauthenticated | signup/login/refresh/logout/me/bootstrap-admin/register + portal magic-link |
| `users/` | `/api/users` | `users:manage`, `users:assign-role`, `users:assign_role:sales_rep_only` | create/list/pending-queue/assign-role/update — role provisioning ka poora surface |
| `products/` | `/api/products` | `products:write`/`read` | catalog CRUD (admin-only write) |
| `pricelists/` | `/api/pricelists` | `pricelists:write`/`read` | tier/currency price adjustments |
| `discount-tiers/` | `/api/discount-tiers` | `discount-tiers:config` | risk-score engine ka config (tier/category ceilings + threshold) |
| `quotations/` | `/api/quotations` | `quotations:create`/`read`/`submit`/`edit-lines` | poora quote-building + submit + negotiation-thread (rep side) |
| `approvals/` | `/api/approvals` | `approvals:read`/`act`/`admin-note` | manager/finance approve/reject/return + admin oversight-note |
| `warehouses/` | `/api/warehouses` | `warehouses:config`/`read` | warehouse CRUD + stock levels |
| `fulfillment/` | `/api/fulfillment` | `fulfillment:read`/`override` | split suggestion/accept/override |
| `customers/` | `/api/customers` | `customers:write`/`read` | customer CRUD + portal-invite |
| `portal/` | `/api/portal` | `portal:own` (+ `CustomerScopeGuard`) | **customer-facing**, poori tarah alag trust boundary |
| `upsell-rules/` | `/api/upsell-rules` | `upsell-rules:config` | co-purchase rule admin config |
| `deal-health/` | `/api/deal-health` | `deal-health:read`/`act` | stalled/anomaly scan + nudge/escalate/resolve |
| `dashboard/` | `/api/dashboard` | `dashboard:read` | reports (JSON/PDF/XLSX), role-scoped |
| `audit-log/` | `/api/audit-log` | `audit-log:read` | global/entity-filtered audit trail read |

**Kyun har module apna alag `*.routes.js`/`*.controller.js`/`*.validation.js` rakhta hai (ek bada router nahi)**: har module ki apni permission/scoping zaroorat alag hai — ek shared file mein sab likhne se galti se galat permission copy-paste hone ka risk badh jaata, aur ek module badalne se doosre modules ka diff clutter hota. Chhoti, isolated files = safe, reviewable changes.

**"Reuse code, duplicate nahi" jo baar-baar dikhta hai**:
- Risk-score + approval-routing engine 3 jagah se call hota hai, khud kabhi duplicate nahi hua
- `issueTokenPair()` dono login paths se same shape deta hai
- `AuditLog.write()` har state-changing action se same tareeke se likha jaata hai
- `parsePagination`/`buildPageMeta` har list endpoint mein
- `PermissionGuard.can`/`canAny` — koi bhi route apna khud ka role-check nahi likhta, hamesha `permissions.js` se
