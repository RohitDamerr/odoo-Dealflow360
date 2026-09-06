# DealFlow360 — Backend Reference

This document is a complete guided tour of the DealFlow360 backend for a developer who has never seen the codebase. It is written directly from the source under `backend/src` and `backend/prisma`, not from assumptions — every route, service method, and schema field described here exists in the code as of this writing.

---

## 1. Overview

DealFlow360 is a **CPQ (Configure-Price-Quote) platform** for a B2B sales organization. Its backend is a Node/Express 5 REST API backed by PostgreSQL via Prisma. The functional surface covers:

- **Quotation building and pricing** — sales reps assemble multi-line quotations against a product catalog, with server-resolved, tier-aware pricing (never trusting client-supplied prices).
- **Discount-tier risk scoring and approval routing** — every discount a rep offers is checked against configurable ceilings; quotations that exceed policy are automatically routed through a manager → finance approval chain, scaled to how far over policy the deal is.
- **Fulfillment / warehouse stock splitting** — once a quotation is approved, its physical line items are automatically split across warehouses to minimize shipment cost, respecting live stock levels, with manual override and backorder support.
- **Customer self-service portal** — customers authenticate via magic link (no password) and can browse a tier-priced catalog, request quotes themselves, negotiate (comment or counter-discount) on quotations a rep has built for them, and confirm deals.
- **Deal-health monitoring** — an on-demand scan flags quotations that have stalled in a non-terminal state too long, and discount "anomalies" (a quotation's risk score far above a rep's own historical average).
- **Audit logging** — every meaningful state transition (creation, submission, approval decisions, role changes, negotiation actions, fulfillment splits) is recorded as a side effect of going through the service layer, not as a separately seeded/maintained log.
- **RBAC with custom, admin-defined roles** — five hardcoded roles with business-logic-coupled behavior, plus an open-ended `custom_role` mechanism for generic, permission-checklist-only roles an admin can create without code changes.

It is a real, evolving system: the Prisma schema's own comments describe *why* things are shaped the way they are (e.g., "not embedded — Postgres has no document embedding", "singleton config doc", "frozen at submit time"), and that reasoning is carried through into this document rather than just listing columns.

---

## 2. Tech stack

| Concern | Choice |
|---|---|
| HTTP framework | Express 5 |
| ORM | Prisma Client (`@prisma/client` / `prisma` v5.19) |
| Database | PostgreSQL |
| Auth | JWT (`jsonwebtoken`) — Bearer-only access tokens + DB-backed rotating refresh tokens |
| Password hashing | bcryptjs |
| Request validation | Joi, applied as Express middleware |
| Security headers / CORS | helmet, cors (`origin: true`, no cookies) |
| Rate limiting | express-rate-limit (a generous API-wide backstop + a stricter limiter stacked on credential-guessable auth routes) |
| Logging | morgan |
| Compression | compression |
| API docs | swagger-ui-express, spec built in `src/docs/swagger.js` |
| Reporting exports | pdfkit (PDF), exceljs (XLSX) |
| Dev tooling | nodemon, `prisma migrate dev`, `prisma studio` |

The app is a single Express instance (`src/app.js`) mounted under `/api`, wired up top-to-bottom with one router per module, and started from `src/server.js`.

---

## 3. Folder structure — `backend/src/`

```
src/
├── app.js               Express app assembly: middleware stack, route mounting, 404 + error handler
├── server.js             Process entry point (listens, presumably reads PORT/env)
├── seed.js / seedBulk.js / seedMoreUsers.js   Database seeding scripts for local/dev data
├── config/
│   ├── constants.js       Single source of truth for numeric/time constants (token TTLs, bcrypt cost, page sizes, rate-limit windows)
│   ├── db.js              Database connection helper
│   ├── prisma.js          Shared Prisma Client singleton every model imports
│   └── permissions.js     THE static RBAC map: permission key -> allowed roles, role hierarchy metadata, role-assignment matrix, custom-role-eligible keys
├── middleware/
│   ├── auth.middleware.js         AuthGuard — verifies the JWT, attaches req.user
│   ├── role.middleware.js         PermissionGuard — coarse route-level RBAC gate (can/canAny), with CustomRole fallback
│   ├── scopeToCustomer.middleware.js   CustomerScopeGuard — forces portal routes' queries to the caller's own customerId
│   ├── validate.middleware.js     RequestValidator — Joi body/query validation, whitelisting unknown query keys
│   ├── rateLimit.middleware.js    RateLimiter — named `api` (backstop) and `auth` (strict) limiters
│   └── error.middleware.js        ErrorHandler — the single place any thrown error becomes an HTTP JSON response
├── models/                One class per Prisma table, each wrapping prisma.<table> calls behind static methods (see §8)
├── modules/                One folder per REST resource: routes.js + controller.js (+ validation.js, some also a .service.js)
├── services/               Cross-cutting business logic used by more than one module, or complex enough to isolate (see §7)
├── docs/
│   └── swagger.js          OpenAPI spec assembly for the /api/docs UI
└── utils/
    ├── ApiError.js         Custom Error subclass carrying statusCode/errors/code
    ├── asyncHandler.js     Wraps async route handlers so rejected promises reach Express's error handler
    ├── pagination.js        parsePagination/buildPageMeta — shared page/limit/skip/take + meta shape
    └── validators.js        Shared Joi validation helpers
```

**Design pattern used throughout:** each module folder is a thin HTTP layer (`*.routes.js` wires middleware + permission keys to controller methods; `*.controller.js` translates req/res to service/model calls) sitting on top of either a dedicated service class (for real business logic — quotations, approvals) or directly on model static methods (for simple CRUD resources — products, warehouses, customers). Shared, multi-module business logic (risk scoring, approval routing, pricing, fulfillment splitting, portal negotiation, deal health, upsell, reporting) lives in `src/services/`, never duplicated inside a controller.

---

## 4. Database schema (`backend/prisma/schema.prisma`)

The schema is Postgres via Prisma, and its own comments explain a consistent set of design rules the codebase applies repeatedly:
- **Never trust client-supplied prices** — `QuotationLine.unitPrice` is always resolved server-side and snapshotted.
- **No document embedding** — Postgres has no Mongo-style embedded arrays, so anything that might once have been a nested document (variants, lines, messages, splits) is a normal FK'd child table, always read/written alongside its parent.
- **Singleton config rows** (`DiscountConfig`, `ApprovalChainRule`) are cached in-process and invalidated on save, since they're read on almost every submit but change rarely.
- **Freeze-at-decision-time snapshots** so later catalog/config changes never retroactively rewrite a quotation already in flight.

### Enums

| Enum | Values | Purpose |
|---|---|---|
| `Role` | admin, sales_rep, sales_manager, finance_ops, customer_portal, pending, custom_role | The user's role. `pending` is now only reachable by old rows (self-signup no longer produces it — see §9). `custom_role` is a marker only; the real permission set lives on the linked `CustomRole` row. |
| `CustomerTier` | bronze, silver, gold, platinum | Drives price-list lookups and discount ceilings. |
| `RecurringCycle` | monthly, quarterly, yearly | For subscription products. |
| `PriceAdjustmentType` | none, percent_off, fixed_price | How a `PriceList` row adjusts a product's base price. |
| `QuotationStatus` | draft, pending_approval, approved, rejected, sent, negotiation, confirmed | Quotation lifecycle stage. |
| `RiskLevel` | none, medium, high | Derived from the blended risk score; drives the approval chain. |
| `LineType` | one_time, subscription | Only `one_time` lines need physical fulfillment. |
| `ApprovalLevel` | manager, finance | One `ApprovalRequest` row exists per *step*, not per quotation. |
| `ApprovalStatus` | pending, approved, rejected, returned | |
| `FulfillmentStatus` | fulfilled, backorder | A `warehouseId: null` split row is always a backorder. |
| `NegotiationMessageType` | comment, counter_discount, confirm | Shared portal/rep negotiation thread. |
| `DealHealthAlertType` | stalled_deal, discount_anomaly | |
| `DealHealthAlertStatus` | open, nudged, escalated, resolved | |
| `RoleInvitationStatus` | pending, accepted, declined | |

### Models

**`CustomRole`** — admin-defined, permission-checklist-only roles. `permissions` is a `Json` array of permission-key strings (not a join table — the same pattern `DiscountConfig`'s ceiling lists use — plenty for a handful of roles and ~15 permission keys). `config/permissions.js`'s `CUSTOM_ROLE_ELIGIBLE_KEYS` bounds what's grantable; it deliberately excludes anything tightly coupled to the 5 real roles' hardcoded logic (quotation ownership scoping, approval-level matching, role-assignment matrix, portal scoping).

**`User`** — the account table. Has a human-readable `displayId` (e.g. `SRP-4F2A9C1B`) for display only, regenerated whenever `role` actually changes so it always reflects the current role. `passwordHash` is set for internal roles; portal users authenticate via magic link instead. `customerId` links a `customer_portal` user to exactly one `Customer`. `customRoleId` is only meaningful when `role = custom_role`. Two distinct relations to `RoleInvitation` (`Invitee`/`Inviter`) because a user can be both a recipient and a sender of invitations.

**`PasswordResetToken`** — single-use, short-lived (30 min), keyed by `userId` (unlike `MagicLinkToken`, which is keyed by `customerId`) since any password-holding account — internal staff or a self-signed-up `customer_portal` user — can request one. Stores only `tokenHash` (sha256), never the raw token.

**`RoleInvitation`** — one row per role *offered* to a not-yet-staff user. Created instead of an instant role change; only actually applied to the `User` row once the recipient accepts it themselves. `@@index([userId, status])` powers both "does this user already have a pending invite" and the notification bell's own list.

**`Product`** — catalog item. `cost` (default 0, i.e. 100% margin until backfilled) feeds `upsell.service.js`'s margin filter. `quantityOnHand` exists on the product itself but real fulfillment stock lives per-warehouse in `StockItem`. Two named relations to `UpsellRule` (`UpsellSource`/`UpsellSuggested`) since a product can appear on either side of a pairing.

**`ProductVariant`** — normal FK'd child table (attribute/value/extraPrice), always read with its parent product.

**`PriceList`** — one row per `(product, tier, currency)`; a price adjustment lookup keyed by `@@unique([productId, tier, currency])`.

**`DiscountConfig`** — singleton row (`id = "singleton"`). `tierCeilings` and `categoryCeilings` are JSON arrays of `{tier/category, maxDiscount}`. Cached in-process; the effective ceiling for any line is the stricter (minimum) of its tier ceiling and its category ceiling.

**`ApprovalChainRule`** — singleton row holding `financeEscalationThreshold`, the blended-risk-score cutoff between a manager-only approval and a manager-then-finance chain.

**`Quotation`** — the central entity. Notable fields:
- `selfService` — true only for quotations created via the portal's "request a quote" flow (no rep built it first); drives the portal's "My Quotations" vs. "Quotations" split.
- `customerName`/`customerTier` — denormalized display-only copies; business logic (risk scoring) always re-reads the live `Customer.tier`.
- `blendedRiskScore`/`riskLevel`/`lineRiskSnapshot` — computed at submit/confirm time and frozen; later catalog/config changes never retroactively re-score an in-flight quotation.
- `lastApprovedSnapshot` — a copy of the line-input shape (`productId/qty/unitPrice/discountPercent/lineType/subscriptionPlanId`) captured every time the quotation reaches `approved`. This is the rollback target if a later renegotiation gets rejected — the deal reverts to these terms instead of being killed outright.
- Indexes support kanban-by-status, "my quotations" by rep, and portal lookup by customer.

**`QuotationLine`** — normal FK'd child row per product line. `unitPrice` is always server-resolved and snapshotted at the moment the line is added. `subscriptionPlanId` is a plain string, not yet a real FK (no Billing/SubscriptionPlan module exists yet — a deliberate scope cut visible directly in the comment).

**`ApprovalRequest`** — one row per approval **step** (not per quotation). A high-risk quotation gets a `manager`-level row first; the `finance`-level row is created only once the manager row is approved, not both upfront — this matches a UI showing one active request at a time.

**`Warehouse`** — has `shippingCostWeight`, a relative per-unit cost factor the greedy fulfillment-split algorithm uses to fill the cheapest warehouse first.

**`StockItem`** — one row per `(warehouse, product)`: `quantityOnHand` and `reserved` (committed to other orders). Available = `quantityOnHand - reserved`. `@@unique([warehouseId, productId])` backs the fulfillment split's per-warehouse stock check; there is also a DB CHECK constraint (`reserved <= quantityOnHand`, enforced at the migration level) that prevents overselling under concurrency.

**`FulfillmentSplit`** — one row per `(quotation line, warehouse)` allocation. `warehouseId` is null only for a backorder row. Not embedded in the quotation/line — it's queried independently across many orders ("orders awaiting fulfillment" per warehouse).

**`AuditLog`** — `entityType`/`entityId`/`action`/`actorId` (nullable — system-triggered actions like auto-approve have no human actor)/`reason`. Indexed for "one entity's full trail, newest first."

**`MagicLinkToken`** — single-use portal login link, `tokenHash` only, keyed by `customerId`, 15-minute TTL (matches `PasswordResetToken`'s pattern but with its own constant).

**`RefreshToken`** — long-lived (7 days), `tokenHash` only, rotated on every use (old row revoked, new one issued) so a leaked-but-already-used token can't be replayed. Reuse of an already-revoked token triggers revocation of *every* refresh token for that user (theft response).

**`NegotiationMessage`** — an ordered thread per quotation, shared by both sides: the customer (via the portal) and the rep/admin (via the internal quotations API) both write into the same thread. `authorRole` (default `customer_portal`, for correct backfill of pre-existing rows) distinguishes who posted a `comment` — the one message type both sides can create.

**`UpsellRule`** — admin-configured product pairing (`sourceProduct` → `suggestedProduct`) with `coPurchaseWeight` (ranking), `promoted` (bubble to top), and `minMarginThreshold` (only surface healthy-margin suggestions).

**`DealHealthAlert`** — one row per detected issue, persisted rather than recomputed fresh on every dashboard load. Indexed for the active-alerts feed and for a de-dup check ("does this quotation already have an open alert of this type").

---

## 5. RBAC / permissions system

RBAC is implemented as a deliberately flat, **3-layer pattern**, consistently applied across every module that needs finer control than a simple role list:

1. **Coarse route-level permission** (`config/permissions.js` + `role.middleware.js`'s `PermissionGuard`) — "can this role reach this route at all." Every protected route is gated with `PermissionGuard.can("<permission-key>")` or, when two distinct keys can legitimately open the same route, `PermissionGuard.canAny(...)`.
2. **Fine-grained per-record check**, inside the controller or service, for cases the coarse gate can't express because the same URL serves multiple sub-cases — e.g. the same `POST /approvals/:id/approve` URL serves both manager- and finance-level requests, so `approvalRouting.service.js`'s `_assertActorCanAct` checks the *specific* level against the actor's actual role.
3. **Data-scope filter** — the same query, filtered differently per role, e.g. `quotationScope(user)` in `quotation.service.js` restricts a `sales_rep` to `{repId: user.id}` while every other internal role sees everything; `CustomerScopeGuard` forces every portal route's query to `req.user.customerId`.

### `config/permissions.js` in detail

`ROLE_HIERARCHY` is explicit seniority ordering (`admin > sales_manager > sales_rep > finance_ops > customer_portal`) but is **purely metadata** — it does not drive any `can()` decision. RBAC here is deliberately flat, explicit per-route role lists, not "higher rank inherits lower rank's permissions" (a `sales_manager` does not automatically get `sales_rep`-only routes).

`ROLE_ASSIGNMENT_MATRIX` answers "who can hand out which specific role":
```
admin          -> sales_manager, sales_rep, finance_ops, customer_portal
sales_manager  -> sales_rep, customer_portal
finance_ops    -> customer_portal
sales_rep      -> customer_portal
```
Notably, `admin` cannot assign `admin` through this matrix at all — the only paths to a new admin are `POST /auth/bootstrap-admin` (the first one) and an existing admin's `POST /auth/register`.

`CUSTOM_ROLE_ELIGIBLE_KEYS` is the universe of permission keys an admin-defined `CustomRole` may ever be granted: generic, self-contained CRUD/read keys like `products:read/write`, `pricelists:*`, `customers:*`, `warehouses:*`, `fulfillment:read/override`, `upsell-rules:config`, `discount-tiers:config`, `deal-health:*`, `dashboard:read`, `audit-log:read`. It deliberately **excludes** `quotations:*`, `approvals:*`, `users:*`, `portal:own`, and `approvals:admin-note` — those are hardcoded to the 5 real roles' literal names (rep-ownership scoping, manager/finance level-matching, the assignment matrix, portal scoping) and a generic custom role can't correctly participate in that logic.

The permission map itself is a plain object: key → array of allowed real roles. Selected highlights and their reasoning (straight from the source comments):
- `approvals:act` is `[sales_manager, finance_ops]` — **admin is deliberately absent**. Admin has full read visibility (`approvals:read`) but can never satisfy the manager/finance requirement itself — that structural gap is the point (see §7's `ApprovalRoutingService`).
- `approvals:admin-note` is admin-only — a note attached to the audit trail, never a status-changing action.
- `quotations:edit-lines` is separate from `quotations:create` — `sales_manager` gets edit-lines only (to adjust a discount during their review), never quotation creation or messaging.
- `users:assign-role` (coarse: can this role ever assign anyone a role) vs. `users:assign_role:sales_rep_only` (narrower: `sales_manager` can reach the user-management routes but only to promote someone to `sales_rep`, enforced by `assertSalesRepOnlyAllowed` in the controller).
- `dashboard:read` includes `sales_rep`, but the controller force-scopes `repId` to the caller's own id so a rep can never query another rep's numbers.

`PermissionGuard.can`/`canAny` (`role.middleware.js`) check the 5 real roles via a plain array `.includes()`; only a `role: "custom_role"` user falls through to `CustomRole.hasPermission(customRoleId, key)`, which is an in-process cached `Set` lookup (cold only on first request after boot or right after an admin edits a role).

`auth.controller.js`'s `GET /auth/me` exposes `effectivePermissions`: for the 5 real roles this is `permissions.keysForRole(role)` (a reverse-scan of the same static map, so there is never a second hand-maintained per-role list to drift); for `custom_role` it's `CustomRole.permissionsFor(customRoleId)`.

### The roles in practice

| Role | Nature |
|---|---|
| `admin` | Full platform config + user/role management; oversight-only on approvals (notes, never a substitute decision). |
| `sales_rep` | Creates/submits/edits their own quotations; reads their own dashboard/fulfillment; can invite a `customer_portal` role. |
| `sales_manager` | First-level approver; can edit lines on a quotation in their review queue; configures discount tiers; can only invite someone to `sales_rep`. |
| `finance_ops` | Second-level (escalated) approver; manages warehouses/stock; can invite to `customer_portal`. |
| `customer_portal` | Self-service catalog browsing, quote requests, negotiation, confirmation — always scoped to their own `customerId`. |
| `pending` | Legacy-only landing state; has no permission keys mapped at all — can authenticate (`GET /auth/me`) but touch nothing until assigned a real role. |
| `custom_role` | A marker; actual access comes entirely from the linked `CustomRole`'s JSON permission list. |

---

## 6. Every module under `backend/src/modules/`

### auth

| Method | Path | Auth/Permission | Description |
|---|---|---|---|
| POST | /auth/signup | rate-limited, no auth | Self-signup; always lands as `customer_portal` (see §9). |
| POST | /auth/register | `users:manage` | Admin mints an internal-role user and gets a token pair back immediately. |
| POST | /auth/login | rate-limited, no auth | Password login; optional `role` field is a client-side sanity check only, never a trust decision. |
| POST | /auth/logout | none | Revokes the given refresh token (if any); stateless for the access token. |
| GET | /auth/me | AuthGuard only | Fresh DB re-fetch of the current user + `effectivePermissions`. |
| POST | /auth/refresh | none (its own validity check is the boundary) | Rotates a refresh token for a new access+refresh pair. |
| POST | /auth/bootstrap-admin | rate-limited, no auth | Creates the very first admin; self-disables once any admin exists. |
| POST | /auth/portal/request-link | rate-limited, no auth | Issues (or lazily provisions + issues) a magic link for a customer email. |
| GET | /auth/portal/verify | none | Redeems a magic-link token for a token pair. |
| POST | /auth/forgot-password | rate-limited, no auth | Issues a password-reset link for any password-holding account. |
| POST | /auth/reset-password | none | Redeems a reset token, sets a new password (does not log in). |

Handled by `auth.controller.js`, backed by `auth.service.js` (password/internal flows) and `portal-auth.service.js` (magic-link flow), which share `AuthService.issueTokenPair` so every login path produces an identical `{accessToken, refreshToken, user}` shape.

### users

| Method | Path | Permission | Description |
|---|---|---|---|
| POST | /users | `users:manage` OR `users:assign_role:sales_rep_only` | Admin provisions any internal role directly; `sales_manager` may only create a `sales_rep` (enforced in-controller). |
| GET | /users | `users:manage` | Full paginated directory, optional `?role=` filter, annotated with any pending invitation. |
| PATCH | /users/:id | `users:manage` OR `users:assign_role:sales_rep_only` | Ongoing re-provisioning (rename/promote/reassign an already-created user); intercepts any target still `pending`/`customer_portal` and creates a `RoleInvitation` instead of changing the role instantly. |
| GET | /users/pending | `users:assign-role` | Lists the "not yet staff" pool (`pending` + `customer_portal`), searchable, annotated with pending invitations. |
| PATCH | /users/:id/role | `users:assign-role` | Offers a `pending` user a role via `RoleInvitation`, gated by `ROLE_ASSIGNMENT_MATRIX[actor.role]`. |

### roleInvitations

No `PermissionGuard` at all — every route only requires `AuthGuard.verify`; the authorization boundary is *ownership* (an invitation must belong to `req.user.id`), enforced inside the controller, since even a `pending` user with zero permission keys still needs to see their own inbox.

| Method | Path | Description |
|---|---|---|
| GET | /role-invitations/mine | The caller's own pending invitations. |
| PATCH | /role-invitations/:id/accept | Applies the role to the User row, auto-declines any other pending invite for that user, and returns a **fresh token pair** (the old access token still has the stale role baked in). |
| PATCH | /role-invitations/:id/decline | Marks declined. |

### roles (CustomRole management)

All routes admin-only (`roles:manage`). `POST/GET/PATCH/DELETE /roles` — create/list/update/delete custom roles; `GET /roles` also returns the 5 hardcoded system roles read-only, plus the full `eligiblePermissions` list. Delete is blocked (409) while any user still holds that role.

### quotations

| Method | Path | Permission | Description |
|---|---|---|---|
| GET | /quotations/discount-check | `quotations:read` | Live, no-DB-write per-line discount-vs-ceiling check (mounted before `/:id` so the literal path isn't swallowed). |
| POST | /quotations | `quotations:create` | Creates a draft, pricing every line server-side. |
| GET | /quotations | `quotations:read` | Paginated list, scoped by role (`sales_rep` sees only their own). |
| GET | /quotations/:id | `quotations:read` | Single quotation, ownership-checked for `sales_rep`. |
| GET | /quotations/:id/upsell-suggestions | `quotations:read` | Upsell candidates for the current cart. |
| GET | /quotations/:id/messages | `quotations:read` | Negotiation thread. |
| POST | /quotations/:id/messages | `quotations:create` | Rep/admin posts a comment into the shared thread. |
| PATCH | /quotations/:id/lines | `quotations:edit-lines` | Replaces the line set — different behavior for a rep/admin editing a draft/renegotiation vs. a manager adjusting lines mid-review. |
| POST | /quotations/:id/submit | `quotations:submit` | Computes risk score, routes to approval or auto-approves. |

### approvals

| Method | Path | Permission | Description |
|---|---|---|---|
| GET | /approvals | `approvals:read` | Paginated list, filterable by status/level. |
| GET | /approvals/:id | `approvals:read` | Single request. |
| POST | /approvals/:id/approve | `approvals:act` | Approves the current level; escalates or finalizes. |
| POST | /approvals/:id/reject | `approvals:act` | Rejects; kills the deal or rolls back a renegotiation. |
| POST | /approvals/:id/return | `approvals:act` | Sends the quotation back to draft for revision. |
| POST | /approvals/:id/admin-note | `approvals:admin-note` | Admin-only audit note, never touches status. |

### customers

`POST /customers` (`customers:write`), `GET /customers` and `GET /customers/:id` (`customers:read`), `PATCH /customers/:id` (`customers:write`), `POST /customers/:id/portal-invite` (`customers:write`) — idempotently provisions the `customer_portal` User (if not already present) and issues the first magic link.

### products

Standard CRUD: `POST/PATCH /products` and `DELETE /products/:id` (soft-deactivate) gated `products:write`; `GET /products`, `GET /products/:id` gated `products:read`.

### pricelists

`PUT /pricelists` (`pricelists:write`, upsert by `(productId, tier, currency)`), `GET /pricelists` (`pricelists:read`), `DELETE /pricelists/:id` (`pricelists:write`).

### discount-tiers

`GET/PUT /discount-tiers/config`, both gated `discount-tiers:config` (`admin`, `sales_manager`). Combines the two singleton rows (`DiscountConfig`, `ApprovalChainRule`) into one DTO the config screen reads/writes as a unit.

### warehouses

`POST/PATCH/DELETE /warehouses` and `PUT /warehouses/:id/stock` gated `warehouses:config` (`admin`, `finance_ops`); `GET /warehouses` and `GET /warehouses/:id/stock` gated `warehouses:read` (`admin`, `sales_manager`, `finance_ops`). Stock upsert is idempotent per `(warehouse, product)`.

### upsell-rules

All three routes (`POST/GET/DELETE`) gated `upsell-rules:config` (admin-only).

### fulfillment

| Method | Path | Permission | Description |
|---|---|---|---|
| GET | /fulfillment | `fulfillment:read` | Paginated split rows; `sales_rep` auto-scoped to their own quotations. |
| GET | /fulfillment/:quotationId | `fulfillment:read` | Full split detail for one quotation. |
| GET | /fulfillment/:quotationId/suggestion | `fulfillment:read` | Read-only preview of the auto-split, no DB write. |
| POST | /fulfillment/:quotationId/accept | `fulfillment:override` | Persists the suggested split. |
| POST | /fulfillment/:quotationId/override | `fulfillment:override` | Persists a manually specified split, auto-backordering any shortfall. |

### deal-health

`POST /deal-health/scan` (`deal-health:act`) triggers both scans on demand (no scheduler in scope); `GET /deal-health/alerts` (`deal-health:read`); `POST /deal-health/alerts/:id/{nudge,escalate,resolve}` (`deal-health:act`).

### audit-log

`GET /audit-log` (`audit-log:read`), filterable by `entityType`/`entityId`, paginated.

### dashboard

`GET /dashboard/reports`, `GET /dashboard/reports/export.pdf`, `GET /dashboard/reports/export.xlsx` — all gated `dashboard:read`. `sales_rep` is force-scoped to their own `repId`; every response/report explicitly reports `scopedToSelf` so the frontend's label follows the backend's real scoping rule rather than re-deriving it.

### portal

Every route requires `portal:own` (`customer_portal` only) **and** `CustomerScopeGuard.apply`, which forces `req.customerScope` to the caller's own `customerId`.

| Method | Path | Description |
|---|---|---|
| GET | /portal/products | Read-only, tier-priced catalog with computed totals (incl. tax). |
| GET | /portal/quotations | The customer's own quotations; `?mine=true` narrows to self-service-only. |
| POST | /portal/quotations | Self-service "request a quote." |
| GET | /portal/quotations/:id | Single quotation, customer-facing fields only (internal risk-scoring fields stripped). |
| GET | /portal/quotations/:id/messages | Negotiation thread. |
| POST | /portal/quotations/:id/comment | Adds a comment. |
| POST | /portal/quotations/:id/counter-discount | Proposes a new discount on a line, flips status to `negotiation`. |
| POST | /portal/quotations/:id/confirm | Finalizes — re-runs risk scoring only if lines actually changed since last approval. |

---

## 7. Every service under `backend/src/services/`

### `RiskScoreService` (`riskScore.service.js`)
The blended discount risk score — the engine the project is centrally judged on.
- `computeLineRisk(discountPercent, category, tier, config)` — the **effective ceiling** for a line is `min(tierCeiling, categoryCeiling)` (the stricter wins; if no category ceiling is configured, only the tier ceiling applies). `overage = max(0, given - effectiveCeiling)`, never negative, so a safe line can never offset a risky one elsewhere on the order.
- `computeBlendedRiskScore(lines, tier)` — the blended score is the **sum of every line's overage**, not just the worst line, so several small violations (e.g. 2+3+2=7) get caught even though no single line looks alarming alone. Returns both the score and a frozen `lineRiskSnapshot`.
- `determineApprovalLevel(blendedRiskScore)` — `0` → auto-approved (`none`, no levels); `0 < score <= financeEscalationThreshold` → `medium` (manager only); above threshold → `high` (manager then finance).
- `checkLineDiscount(...)` — the live, no-write, per-keystroke check powering the inline "0 pt - OK / 8 pt OVER" badge in the quote builder.

### `ApprovalRoutingService` (`approvalRouting.service.js`)
- `createApprovalChain({id, riskLevel}, actorId, tx)` — creates only the **first** level's `ApprovalRequest` row; the next level (if any) is created only once the first is approved.
- `approve(requestId, actor)` — fine-grained check (`_assertActorCanAct`) that a `sales_manager` can only act on a `manager`-level request and `finance_ops` only on `finance`. Uses the same atomic conditional-update pattern as submit (`ApprovalRequest.updateStatus`'s `WHERE status = pending`) so two concurrent approve clicks can't both succeed. If there's a next level in the sequence, creates it (escalation); otherwise marks the quotation `approved` and freezes `lastApprovedSnapshot`.
- `reject(requestId, actor, reason)` — distinguishes a **first-ever rejection** (kills the deal, `status: rejected`) from a **renegotiation-resubmit rejection** (rolls the lines/status back to the last approved snapshot via `Quotation.rollbackToLastApproved`, which returns `null` when there's nothing to roll back to — that null is exactly the signal distinguishing the two cases).
- `returnForRevision(...)` — sends the quotation back to `draft` so the rep can revise and resubmit through the normal flow (no separate "resubmit" path).
- `addAdminNote(...)` — admin's actual approval-related capability: writes only to the audit trail, never touches `ApprovalRequest.status`, on a request in any status.

### `PricingService` (`pricing.service.js`)
`resolveUnitPrice(basePrice, priceListRow)` applies `none`/`percent_off`/`fixed_price` adjustment logic. `priceLines(lines, tier)` batches product + price-list lookups (one query each for the whole line set, matched via `Map` for O(1) per line) so a quotation with many distinct products isn't priced with N queries.

### `FulfillmentSplitService` (`fulfillmentSplit.service.js`)
Implements "minimize shipment count using shipping-cost weighting" as a **greedy fill**: `_suggestForLine` walks a product's `StockItem` rows ordered cheapest-warehouse-first (`StockItem.findForProductByCost`), filling each warehouse completely (`available = quantityOnHand - reserved`) before moving to the next, and any unmet remainder becomes a `warehouseId: null` backorder allocation. Only `one_time` lines are considered — subscriptions are billed, not shipped. `suggest()` is read-only preview; `accept()` recomputes the suggestion fresh (never trusts a client-echoed one) and persists it; `override()` accepts explicit per-line allocations and auto-fills any shortfall as backorder. `_persist` reserves stock via an atomic increment backed by a DB CHECK constraint (`reserved <= quantityOnHand`), catching the resulting constraint-violation error (which surfaces as an untyped `PrismaClientUnknownRequestError`, matched by message substring) and turning it into a 409.

### `PortalNegotiationService` (`portalNegotiation.service.js`)
- `requestQuote(customerId, lines, comment)` — the self-service "request a quote" path. Picks the **least-loaded** available sales rep via `Quotation.leastLoadedSalesRepId` (fewest currently-open, non-terminal quotations — the fairest signal available since there's no team/manager-assignment concept). Every line is forced to `discountPercent: 0`, `lineType: one_time`. Reuses `QuotationService.create` + `submit` **unchanged** — the same engine a rep's own quotation goes through — so a 0% discount always yields a blended risk score of 0 and auto-approves instantly, landing visibly in "My Quotations" instead of sitting invisibly as a draft. An optional comment is posted into the same shared `NegotiationMessage` thread so the assigned rep sees the "why" immediately.
- `comment`/`counterDiscount` — write into the shared negotiation thread; `counterDiscount` also mutates the line's `discountPercent` immediately and flips status to `negotiation` (the negotiation *is* the live state of the quote, not just a message).
- `confirm(quotationId, customerId, actorId)` — if the current lines exactly match `lastApprovedSnapshot` (nothing renegotiated since approval — compared order-independently via `linesMatch`), just finalizes to `confirmed`. Otherwise it **re-runs the exact same risk-score + approval-routing engine** `quotation.service.js`'s `submit()` uses. This unchanged-terms shortcut is deliberate: re-scoring identical, already-approved terms would push any genuinely high-risk deal over threshold again every time, looping it back into approval forever and defeating the point of the chain.

### `DealHealthService` (`dealHealth.service.js`)
Query-driven (no cron in scope), triggered via `POST /deal-health/scan`.
- `scanStalledDeals(thresholdDays = 7)` — flags any quotation in a non-terminal status (`draft`, `pending_approval`, `sent`, `negotiation`) whose `updatedAt` is older than the cutoff, de-duplicated against an already-open alert of the same type.
- `scanDiscountAnomalies()` — computes each rep's own average blended risk score (across their non-draft quotations), then flags any quotation whose score exceeds **1.5×** that same rep's average — a per-rep relative signal, not a fixed global cutoff, matching the "vs. rep's historical average" framing.
- Delivery-promise slippage from the original spec is explicitly **not implemented** — nothing in the schema tracks a promised delivery date (would need a Billing module), a deliberate scope cut per the source comment.
- `nudge`/`escalate`/`resolve` transition an alert's status and write an audit-log entry.

### `UpsellService` (`upsell.service.js`)
`suggest(cartProductIds)` ranks candidates from `UpsellRule` (promoted-first, then co-purchase weight), excludes anything already in the cart or already suggested, and filters out any suggestion whose live margin percent (`(price - cost) / price`) falls below the rule's `minMarginThreshold` — only healthy-margin suggestions ever surface.

### `ReportingService` (`reporting.service.js`)
`getSummary(filters)` drives the dashboard: total quotes created, a group-by count per status, average blended risk score, **distinct customer count per status** (not quotation count — so one customer with 3 quotations stuck in `pending_approval` counts once), and a catalog-wide (not filter-scoped) "top discounted product" lookup. All aggregation happens as Prisma `groupBy`/`aggregate` calls, never fetch-then-reduce in Node.

---

## 8. Every model under `backend/src/models/`

Each model is a static-only class wrapping `prisma.<table>` calls; most also define an `*Entity` wrapper class for records that need behavior (`UserEntity.comparePassword`/`toJSON`) versus plain data. Enum values are re-exported from `@prisma/client` (e.g. `User.Role`, `Quotation.Status`) so there is never a second hand-typed copy of an enum to drift from the schema.

- **`User`** — `hashPassword`, `findByEmail/findById`, `create` (also generates the role-prefixed `displayId`), `list`/`count` (role filter accepts a single value or an array, `q` matches name/email/id), `update` (regenerates `displayId` only if the role is actually changing), `updatePassword` (the one place passwordHash changes outside creation), `countByRole` (bootstrap-admin gating).
- **`Quotation`** — `create`, `findById`, `list`/`count` (list-shaped projection, denormalized fields avoid a join), `toLineInput` (strips a fetched line to the create-input shape used by snapshots), `updateRiskFields` (manager-review re-score), `replaceLines` (delete-all + recreate), `updateAfterSubmit` (atomic `WHERE status = draft` guard against double-submit races, returns matched-row count), `updateStatus`, `markApproved`/`rollbackToLastApproved` (snapshot freeze/restore), `leastLoadedSalesRepId` (self-service rep assignment).
- **`CustomRole`** — `create/findById/findByName/list/countUsers/update/delete` plus the in-process cache (`hasPermission`, `permissionsFor`) invalidated on every write.
- **`Customer`** — `create/findById/findByEmail/list/count/update/hasPortalUser`.
- **`ApprovalRequest`** — `create/findById/list/count/findPending` (the "is there a pending request at this level for this quotation" check used by manager-review edits — the schema has no per-manager assignment, so this is the closest available proxy) and `updateStatus` (same atomic pending-guard pattern as `Quotation.updateAfterSubmit`).
- **`DiscountConfig`** / **`ApprovalChainRule`** — singleton `get`/`save`, in-process cached.
- **`AuditLog`** — `write` (accepts an optional transaction client), `list`/`count`.
- **`FulfillmentSplit`** — `create/findByQuotationId/list/count`, `_where` supports a nested `quotation: {repId}` filter since the table has no `repId` column of its own.
- **`StockItem`** — `upsert` (idempotent per warehouse+product), `list/count`, `findForProductByCost` (cheapest-warehouse-first, feeding the greedy split), `reserve` (atomic increment).
- **`Warehouse`** — `create/findById/list/update/deactivate` (small, bounded, fetched whole, no pagination).
- **`Product`** — `create/findById/findManyByIds` (batch, for pricing), `list/count`, `update` (variants replace-whole-set), `deactivate` (soft delete).
- **`PriceList`** — `upsert` (per `productId/tier/currency`), `findManyFor` (batch, for pricing), `list/count/delete`.
- **`UpsellRule`** — `create/list/count/delete`, `findForSourceProducts` (ranked, feeds `UpsellService`).
- **`NegotiationMessage`** — `create`, `findByQuotationId` (always read as a whole ordered thread).
- **`DealHealthAlert`** — `create/findOpenFor` (de-dup)/`list/count/updateStatus`.
- **`RefreshToken`** — `issue`, `findByRawToken` (deliberately unfiltered by revoked/expired so the service can distinguish "never existed"/"revoked (theft)"/"expired"), `revoke`, `revokeByRawToken` (hard delete, for logout), `revokeAllForUser` (theft response).
- **`MagicLinkToken`** / **`PasswordResetToken`** — `issue` (hashes and stores only the hash), `consume` (single-use — marks used in the same call that validates it).
- **`RoleInvitation`** — `create/findById/findPendingForUser/findPendingForUsers` (batch, keyed by userId), `markAccepted` (also auto-declines any other pending invite for that user in the same transaction), `markDeclined`.

---

## 9. End-to-end workflow narratives

### 9.1 Quotation lifecycle: creation → fulfillment

1. **Draft creation** — a `sales_rep` (or `admin`) calls `POST /quotations` with a customer and line items. `QuotationService.create` looks up the customer, calls `PricingService.priceLines` to resolve every line's server-side unit price (base price adjusted by any matching `PriceList` row for the customer's tier), and writes the `Quotation` + its `QuotationLine`s inside a transaction paired with an `AuditLog` "create" entry. Status starts as `draft`.
2. **Editing** — while still `draft` (or, for the renegotiation case, `approved`/`sent`/`negotiation`), the rep can `PATCH /quotations/:id/lines` to replace the whole line set. If the quotation wasn't in `draft`, this is a renegotiation edit and the status is reset to `draft` in the same write, so the very next step (submit) re-runs the full engine from scratch — there is no parallel "renegotiation approval" code path.
3. **Submission** — `POST /quotations/:id/submit` calls `QuotationService.submit`, which:
   - Computes the blended risk score via `RiskScoreService.computeBlendedRiskScore` (sum of every line's discount overage against the stricter of tier/category ceiling).
   - Determines the approval level: score `0` → `none`, auto-approved immediately (freezing `lastApprovedSnapshot`); `0 < score <= threshold` → `medium` (manager only); above threshold → `high` (manager then finance).
   - Persists the result via `Quotation.updateAfterSubmit`, an atomically-guarded `WHERE status = draft` update so two concurrent submits can't both succeed.
   - If approval is required, `ApprovalRoutingService.createApprovalChain` creates only the **first** `ApprovalRequest` row (manager-level) inside the same transaction.
4. **Manager review** — a `sales_manager` sees the request via `GET /approvals`. They may adjust a line's discount mid-review (`PATCH /quotations/:id/lines`, routed to `QuotationService._managerReviewEditLines` since their role takes a different branch), which re-scores the quotation live but does **not** touch status or the `ApprovalRequest` row — the next `approve()` call re-reads the (possibly now-higher) `riskLevel` to decide whether to escalate.
5. **Approval decision** — `POST /approvals/:id/approve` (gated so only the actual level-matching role — `sales_manager` for manager-level, `finance_ops` for finance-level — can act): if the risk level calls for a next level, a new `ApprovalRequest` is created (escalation to finance); otherwise the quotation is marked `approved` and `lastApprovedSnapshot` is frozen as the rollback target for any future renegotiation. `POST /approvals/:id/reject` either fully rejects a first-ever submission or, if this was a renegotiation resubmit, rolls the quotation's lines and status back to the last-approved snapshot instead of killing the deal. `POST /approvals/:id/return` sends it back to `draft` for revision.
6. **Fulfillment** — once `approved`, `GET /fulfillment/:quotationId/suggestion` previews a warehouse split (greedy, cheapest-shipping-warehouse-first, respecting live `StockItem` availability, `one_time` lines only). `POST /fulfillment/:quotationId/accept` persists that exact suggestion (recomputed fresh, never trusting a stale client copy); `POST /fulfillment/:quotationId/override` accepts a manual per-line allocation, auto-backordering any shortfall. Both reserve stock atomically and are guarded against overselling by a DB CHECK constraint.
7. **Customer negotiation (alternative branch)** — once `approved`/`sent`/`negotiation`, the customer (via the portal) can `POST /portal/quotations/:id/comment` (adds to the shared thread) or `POST /portal/quotations/:id/counter-discount` (mutates a line's discount immediately and flips status to `negotiation`). `POST /portal/quotations/:id/confirm` either finalizes instantly (if nothing actually changed vs. the last-approved snapshot) or re-runs the identical risk-score + approval-routing engine, potentially re-entering the manager/finance chain from step 3 onward.
8. **Self-service branch** — a portal customer can skip the rep entirely via `POST /portal/quotations` (`PortalNegotiationService.requestQuote`): products are picked straight from their tier-priced catalog at 0% discount, the system assigns the least-loaded sales rep, and `QuotationService.create` + `submit` run unmodified — a 0% discount always yields a risk score of 0, so the quotation auto-approves and appears immediately in the customer's own quotation list instead of sitting invisibly as a draft.
9. **Deal health** — independently of any specific quotation's progress, `POST /deal-health/scan` (on-demand, no cron) flags quotations stalled in a non-terminal status past a threshold, and quotations whose risk score is anomalously high versus their own rep's historical average. Alerts can be nudged, escalated, or resolved.
10. **Audit trail** — every one of the above transitions writes an `AuditLog` row (create, submit, manager_adjusted_lines, route, approve, reject/reject_renegotiation_rollback, return, accept_suggested_split/override_split, portal_confirm, counter_discount, role changes, etc.) as a direct side effect of calling through the service layer — there is no separate audit-seeding step.

### 9.2 Auth flows

- **Signup** — `POST /auth/signup` is fully open (rate-limited); `role` is not a client choice — every self-signup lands as `customer_portal` immediately (reusing or creating a `Customer` record by email), so a new user can browse/negotiate their own quotations right away with no waiting screen. To become staff, an admin or `sales_manager` must invite them via `PATCH /users/:id` (which intercepts any target still in a "not yet staff" state — `pending` or `customer_portal` — and issues a `RoleInvitation` instead of an instant change).
- **Login** — `POST /auth/login` verifies password, optionally sanity-checks a client-supplied `role` against the account's real role (post-password-check, so it can never be used to probe account existence), and returns only `{accessToken, refreshToken}` — never the user object (that's what `GET /auth/me` is for).
- **JWT refresh** — `POST /auth/refresh` looks up the refresh token **without** filtering on revoked/expired first, so it can distinguish "never existed"/"expired" from "already revoked" (the latter — a rotated token presented again — is a theft signal, triggering revocation of every refresh token that user holds). A legitimate refresh rotates: the old token is revoked, a new access+refresh pair issued.
- **Role invitations** — `PATCH /users/:id/role` (or `updateUser`'s interception) creates a `RoleInvitation` row rather than changing the role instantly. The invitee sees it via `GET /role-invitations/mine` (no permission gate — ownership is the only boundary) and accepts via `PATCH /role-invitations/:id/accept`, which applies the role to their `User` row, auto-declines any other pending invite for them, and critically **issues a fresh token pair** — because `AuthGuard.verify` trusts the JWT's claims directly with no per-request DB lookup, the caller's existing access token still carries the old role and would keep 403-ing every permission-gated route for up to 15 more minutes without a new token.
- **Magic-link portal auth** — `POST /auth/portal/request-link` resolves a `Customer` by email, lazily provisions a `customer_portal` User if one doesn't exist yet, and issues a single-use, 15-minute `MagicLinkToken` (returned directly in the response since there's no real email delivery in this scope). `GET /auth/portal/verify` redeems it (single-use — marked consumed in the same call that validates it) and issues a token pair via the same `AuthService.issueTokenPair` every other login path uses.
- **Password reset** — `POST /auth/forgot-password` issues a single-use, 30-minute `PasswordResetToken` for any password-holding account (internal staff or a self-signed-up portal user); the response is identical whether or not the email exists or has a password, to avoid enumeration. `POST /auth/reset-password` redeems the token and sets a new password hash — it deliberately does **not** log the user in afterward.

---

## 10. Key architectural decisions / gotchas

- **JWT trusts claims directly, no per-request DB lookup.** `AuthGuard.verify` (`auth.middleware.js`) only verifies the JWT signature and attaches its payload as `req.user` — it never re-queries the database. This is why any role change (an admin editing a user, or a role invitation being accepted) must issue a **fresh token pair** immediately; otherwise the caller's already-issued access token keeps carrying the old role for up to its full 15-minute lifetime, silently failing every permission check that should now succeed (or, more dangerously, still passing checks it no longer should — mitigated by the token's short TTL).
- **Services are reused identically across internal and portal flows — no parallel business logic.** `PortalNegotiationService.requestQuote` calls `QuotationService.create`/`submit` unchanged; `PortalNegotiationService.confirm` re-runs the exact same `RiskScoreService`/`ApprovalRoutingService` calls `QuotationService.submit` uses. This is a deliberate, repeatedly-stated design rule in the code comments: there is exactly one risk-scoring/approval-routing engine, invoked from multiple entry points, never a second copy that could drift.
- **`DiscountConfig` and `ApprovalChainRule` are singleton rows, cached in-process.** Both are read on nearly every quotation submit/confirm and change rarely (an admin editing config), so they're cached after first read and invalidated on save — a pattern also used by `CustomRole`'s permission cache.
- **Audit log entries are a side effect of the service layer, not a separately maintained log.** Every meaningful mutation (`QuotationService`, `ApprovalRoutingService`, `FulfillmentSplitService`, `PortalNegotiationService`, `DealHealthService`, `users.controller.js`, `roles.controller.js`) writes an `AuditLog` row inline, usually inside the same Prisma transaction as the mutation itself — so an audit trail can never exist without the underlying action having actually happened, and can never be "forgotten" for a new mutation added through the same service pattern.
- **Atomic conditional updates guard against double-action races**, not read-then-write checks. `Quotation.updateAfterSubmit` and `ApprovalRequest.updateStatus` both use `updateMany` with a `WHERE status = <expected>` clause and inspect the matched-row count — the write itself is the concurrency check, so two simultaneous submit/approve/reject calls can't both succeed silently.
- **Snapshots freeze decisions in time.** `Quotation.lineRiskSnapshot` and `lastApprovedSnapshot` mean a later catalog price change, discount-config edit, or renegotiation never retroactively rewrites a quotation that was already scored/approved — approval is a decision about a specific, frozen set of terms.
- **`custom_role` is intentionally narrow.** It can only ever grant generic, self-contained permission keys (`CUSTOM_ROLE_ELIGIBLE_KEYS`) — never anything touching quotation ownership scoping, approval-level matching, the role-assignment matrix, or portal scoping, because those all have hardcoded logic keyed to the literal names of the 5 real roles that a data-driven custom role can't safely participate in.
- **Admin cannot approve or self-appoint.** `approvals:act` structurally excludes `admin` — the only paths for admin to influence an approval are an audit note (`approvals:admin-note`, never changes status) — and `ROLE_ASSIGNMENT_MATRIX` structurally excludes assigning `admin` to anyone — the only ways to create an admin are the one-time bootstrap and an existing admin's `POST /auth/register`.
- **Refresh-token reuse is treated as a theft signal, not just an error.** Because rotation immediately revokes the presented token, a second presentation of the same (now-revoked) token can only mean replay of a stolen token — the response is to revoke every refresh token that user holds, not just reject the one request.
- **Deliberate scope cuts are visible in the code, not silent gaps.** E.g. delivery-promise-slippage detection (from the original deal-health spec) isn't implemented because nothing in the schema tracks a promised delivery date yet — the comment explicitly says this is scope, not an oversight, since it would require a not-yet-built Billing module.
