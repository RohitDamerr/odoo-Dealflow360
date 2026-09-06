# DealFlow360 — Frontend Reference

This document is a complete, code-verified reference to the `frontend/` folder of DealFlow360, a CPQ (Configure‑Price‑Quote) platform. It's written for a developer who has never opened this codebase before. Every claim below is drawn directly from the source files under `frontend/src/`.

---

## 1. Overview

DealFlow360's frontend is a single-page React application that serves **two audiences from one codebase**:

1. **Internal staff** — four real, backend-enforced roles:
   - `admin` — full access to everything, including role/permission configuration.
   - `sales_rep` — creates quotations, edits products, negotiates with customers.
   - `sales_manager` — approves quotations at the "manager" approval level, manages users, discount tiers.
   - `finance_ops` — approves at the "finance" approval level, manages warehouses/fulfillment overrides.
   - Plus two special markers that are *not* functional roles in their own right:
     - `pending` — a freshly self-signed-up account with no role yet (legacy state; see §5).
     - `custom_role` — an admin-defined, no-code role (see `RolesConfig.jsx`) whose actual capabilities come from a checklist of permission keys (`effectivePermissions`) rather than from a hardcoded role name.
2. **Customers**, via `customer_portal` — a self-service portal where a customer signs up, browses the catalog, requests quotes, negotiates discounts, and confirms final terms.

Every self-signup (`Register.jsx`) lands as a `customer_portal` account immediately — there is no more "wait for admin to assign a role" screen for normal signups. Staff roles are handed out later by an admin/sales_manager *inviting* an existing account to a role; the invited user accepts or declines it themselves from the notification bell. The `pending` role remains in the code as a fallback state for legacy/edge-case accounts that predate this flow.

**Shape of the UI:** a single sticky top bar (`.topbar`, olive-green frosted glass with a gold hairline border) contains, left to right: a **left-side hamburger** button that opens a dropdown of every nav link the current user's role/permissions unlock (`NavMenu.jsx`), the "DealFlow360" brand mark, then on the right a notification bell (role-invitation inbox), a role badge, and a profile hamburger menu (`ProfileMenu.jsx`) with name/ID/email/role and logout. There's no persistent sidebar — routes render full-width inside `<main class="page">`, and a floating scroll-to-top button appears once you've scrolled a bit.

**Design language:** "heritage-financial" — deep tailored olive green as primary, antique brass/gold as the accent, warm linen neutrals as the canvas, rich espresso for secondary text. Cards and the top bar use `backdrop-filter: blur(...)` over translucent whites/olives — a controlled, warm glassmorphism rather than a stark modern-flat look — layered with soft ambient shadows and (on cards) a light neumorphic dual-tone shadow. See §11 for the actual CSS custom properties.

---

## 2. Tech stack & tooling

From `frontend/package.json`:

| Concern | Choice |
|---|---|
| Build tool | **Vite** (`^8.2.2`), via `@vitejs/plugin-react` |
| UI framework | **React 19** (`^19.2.8`) + `react-dom` |
| Routing | **React Router 7** (`react-router-dom ^7.18.3`) — `BrowserRouter`, nested `<Route>` layout pattern |
| HTTP client | **Axios** (`^1.20.0`) — single configured instance in `api/client.js` |
| Exports | `jspdf` + `jspdf-autotable` (PDF), `exceljs` (Excel `.xlsx`) — client-generated, see §9 |
| Linting | ESLint 10 flat config (`eslint.config.js`): `@eslint/js` recommended + `eslint-plugin-react-hooks` (flat/recommended) + `eslint-plugin-react-refresh` (vite preset), browser globals |
| No TypeScript | Plain `.jsx`, though `@types/react`/`@types/react-dom` are present as devDependencies (editor intellisense only) |

**Scripts** (`package.json`):
- `npm run dev` → `vite` (dev server, HMR)
- `npm run build` → `vite build`
- `npm run lint` → `eslint .`
- `npm run preview` → `vite preview`

`vite.config.js` is minimal — just the React plugin, no aliases/proxy configured. The API base URL is instead read from an env var at runtime (`VITE_API_BASE_URL`, see §6), defaulting to `http://localhost:5000/api` for local dev against the sibling `backend/` Express server.

Entry point: `main.jsx` mounts `<App />` inside `<StrictMode>` into `#root`, importing global styles from `index.css`.

---

## 3. Folder structure

```
frontend/src/
├── api/            # One file per backend resource — the ONLY place that calls axios
├── assets/         # hero.png, react.svg, vite.svg (static images)
├── components/     # Shared, reusable UI: Ui.jsx primitives, layout chrome, one shared modal
├── constants/      # roles.js, tiers.js — hand-maintained mirrors of backend enums
├── context/        # AuthContext.jsx — the only React Context in the app
├── hooks/          # useAsync.js — the one shared data-fetching hook
├── layouts/        # AppLayout.jsx (page chrome) + navConfig.js (nav link table)
├── pages/          # One folder per feature area, one component per route
├── utils/          # export.js — PDF/Excel export helpers
├── App.jsx         # Route table (read in full in §4)
├── index.css       # The entire design system — every token, every shared class
└── main.jsx        # ReactDOM root
```

Why it's organized this way:
- **`api/`** is deliberately the single seam between frontend and backend — every page imports a named `XyzApi` object from here rather than calling `axios`/`fetch` itself. This makes the API layer the authoritative map of "what does the frontend actually ask the backend for" (walked exhaustively in §6).
- **`pages/`** mirrors the route table almost 1:1 — one subfolder per feature (`quotations/`, `approvals/`, `portal/`, etc.), each holding the page component(s) for that area. `Dashboard.jsx` is the one page directly under `pages/` (it's the shared "/" landing page).
- **`components/`** holds only things reused by *multiple* pages: generic UI primitives (`Ui.jsx`), the app chrome (`NavMenu`, `NotificationBell`, `ProfileMenu`, `ScrollToTopButton`), `ProtectedRoute` (route gating), and `CustomerDetailModal` (shared by both `CustomersList` and `UsersList`).
- **`constants/roles.js`** and **`constants/tiers.js`** are explicitly commented as hand-maintained mirrors of backend Prisma enums/config — the frontend can't import the backend's Prisma client across the network boundary, so these are kept in sync by hand and callers are warned not to treat them as the sole source of truth for permission checks (that's `effectivePermissions` from `/auth/me`, see §5).

---

## 4. Routing

Routing lives entirely in `App.jsx` (134 lines, read in full). It uses a single `<BrowserRouter>` wrapping `<AuthProvider>` wrapping one `<Routes>` tree.

**Structure:**
- Five public routes (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/portal/verify`) render standalone auth pages with no shared layout.
- Every other route is nested under one parent `<Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>` — so all authenticated pages automatically get the top bar/chrome, and are gated by at least "must be logged in."
- A catch-all `<Route path="*" element={<Navigate to="/" replace />} />` sends any unknown path back to `/`.
- `/` itself renders a local `Home()` component (defined in `App.jsx`, not a separate file) that branches by role — see the "root redirect logic" subsection below.

**`ProtectedRoute` pattern** (`components/ProtectedRoute.jsx`): a wrapper component taking optional `roles` (array of the 5 real role names) and `requiredPermission` (a permission key string). Logic:
```js
if (loading) return <div className="page">Loading…</div>;
if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
if (roles && !roles.includes(user.role) && !hasPermission(user, requiredPermission)) return <Navigate to="/" replace />;
return children;
```
So a route is reachable if *either* the user's literal role is in `roles`, *or* (for a `custom_role` user) their `effectivePermissions` include `requiredPermission`. This dual-gate exists because a `custom_role` account never has a literal role name in `roles` (those arrays only ever list the 5 fixed enum roles) — `requiredPermission` is the second door in for a permission-checklist-based account. Routes with no real "generic enough for a custom role" meaning (Quotations, Approvals, Users, the portal-only routes) simply omit `requiredPermission`, so a custom_role user can never reach them no matter what permissions an admin grants.

This client-side gate is explicitly *not* a security boundary — it only hides unreachable UI; the backend re-checks every request's permissions independently (comment in the source cites `RBAC.md`'s "3-layer design").

**Root redirect logic** (`Home()` in `App.jsx`):
| `user.role` | Behavior |
|---|---|
| `pending` | Renders a static "Almost there" card — no API calls, since a pending account has no permission for *any* protected endpoint (including Dashboard's own). |
| `customer_portal` | `<Navigate to="/portal/quotations" replace />` |
| `custom_role` **without** `dashboard:read` permission | Redirects to the first `NAV_LINKS` entry (other than `/`) the user's `effectivePermissions` unlock; if none exist, shows a "No pages assigned yet" card. |
| everything else (admin/sales_rep/sales_manager/finance_ops, or a `custom_role` that *does* have `dashboard:read`) | Renders `<Dashboard />` |

**Full route table:**

| Path | Component | Allowed roles (roles array) | requiredPermission | Notes |
|---|---|---|---|---|
| `/login` | `Login` | — (public) | — | Standalone, no `AppLayout` |
| `/register` | `Register` | — (public) | — | Standalone |
| `/forgot-password` | `ForgotPassword` | — (public) | — | Standalone |
| `/reset-password` | `ResetPassword` | — (public) | — | Standalone, reads `?token=` |
| `/portal/verify` | `PortalVerify` | — (public) | — | Standalone; consumes a customer magic-link token |
| `/` | `Home()` → `Dashboard` or redirect | any logged-in user (branches internally) | `dashboard:read` (only for the custom_role branch) | See table above |
| `/quotations` | `QuotationsList` | admin, sales_rep, sales_manager, finance_ops (`ALL_INTERNAL`) | — | Kanban + table view |
| `/quotations/new` | `QuotationCreate` | admin, sales_rep | — | |
| `/quotations/:id` | `QuotationDetail` | `ALL_INTERNAL` | — | |
| `/approvals` | `ApprovalsList` | admin, sales_manager, finance_ops | — | |
| `/fulfillment` | `FulfillmentList` | `ALL_INTERNAL` | `fulfillment:read` | |
| `/fulfillment/:quotationId` | `FulfillmentDetail` | `ALL_INTERNAL` | `fulfillment:read` | |
| `/deal-health` | `DealHealthList` | admin, sales_manager, finance_ops | `deal-health:read` | |
| `/customers` | `CustomersList` | `ALL_INTERNAL` | `customers:read` | |
| `/products` | `ProductsList` | admin, sales_rep | `products:read` | |
| `/pricelists` | `PricelistsList` | admin | `pricelists:read` | |
| `/discount-tiers` | `DiscountTiersConfig` | admin, sales_manager | `discount-tiers:config` | |
| `/warehouses` | `WarehousesList` | admin, sales_manager, finance_ops | `warehouses:read` | |
| `/upsell-rules` | `UpsellRulesList` | admin | `upsell-rules:config` | |
| `/users` | `UsersList` | admin, sales_manager | — (no permissionKey — deliberately outside custom-role scope) | |
| `/roles` | `RolesConfig` | admin | — | |
| `/audit-log` | `AuditLogList` | admin, sales_manager, finance_ops | `audit-log:read` | |
| `/portal/products` | `PortalProductsList` | customer_portal | — | |
| `/portal/browse-quotations` | `PortalQuotationsBoard` | customer_portal | — | |
| `/portal/quotations` | `PortalQuotationsList` | customer_portal | — | |
| `/portal/quotations/:id` | `PortalQuotationDetail` | customer_portal | — | |
| `*` | — | — | — | `<Navigate to="/" replace />` |

`ALL_INTERNAL = [admin, sales_rep, sales_manager, finance_ops]`, defined once in `App.jsx` and mirrored (separately) in `navConfig.js`.

**Internal vs. portal route split:** internal routes and portal routes are mutually exclusive by role — no internal route lists `customer_portal` in its `roles`, and no portal route lists any staff role. This is enforced only client-side by `ProtectedRoute`; the backend has its own equivalent authorization per-endpoint.

---

## 5. Auth & context

All authentication state lives in one React Context, `context/AuthContext.jsx` (78 lines, read in full), backed by the token storage helpers in `api/client.js`.

**Token storage** (`api/client.js`'s `tokenStore`): pure JWT auth, no cookies. Two `localStorage` keys — `df360_access_token` and `df360_refresh_token`. `tokenStore.set(access, refresh)` writes both; `tokenStore.clear()` removes both; `getAccess()`/`getRefresh()` read them. This exactly matches the backend's model: a 15-minute access token and a 7-day refresh token, both returned in the JSON response body (never as a cookie) — the client owns storing them and attaching the header itself.

**Axios instance & interceptors** (`api/client.js`):
- `baseURL` = `import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api"`.
- **Request interceptor**: if an access token exists, sets `Authorization: Bearer <token>` on every outgoing request.
- **Response interceptor** (401 refresh-and-retry): on a `401` that isn't already a retry and isn't itself `/auth/login` or `/auth/refresh`, and a refresh token exists, it:
  1. Marks the original request `_retried = true` (prevents infinite retry loops).
  2. Calls (or reuses, via a shared `refreshPromise`) `POST /auth/refresh` with the stored refresh token.
  3. Stores the new access+refresh token pair, retries the original request with the new access token.
  4. If the refresh itself fails, clears tokens and hard-redirects the browser to `/login` (`window.location.href = "/login"`).
  - The single shared `refreshPromise` exists so that N parallel requests hitting a 401 simultaneously only trigger **one** refresh call — the backend's refresh-token rotation means a second concurrent refresh attempt would invalidate the first.

**`AuthProvider`** exposes `{ user, loading, login, signup, logout, refreshMe, loginWithPortalToken }` via `useAuth()`.

- **On mount**: if an access token is already in `localStorage` (returning session), calls `AuthApi.me()` (`GET /auth/me`) to fetch the *real* profile — the comment is explicit that a client-decoded JWT payload is never trusted for this, `/auth/me` is the single source of truth. On failure, clears tokens. Sets `loading = false` either way once resolved.
- **`login(email, password, role?)`**: `POST /auth/login` (stores tokens), then immediately calls `AuthApi.me()` again to populate `user` — `role` here is an optional client-side sanity check only, never binding on the backend.
- **`signup(name, email, password)`**: `POST /auth/signup` (stores tokens, lands as `customer_portal`), then also re-fetches via `/auth/me` rather than trusting signup's own narrower response shape (which lacks e.g. `customerId`).
- **`loginWithPortalToken(token)`**: verifies a customer magic link (`GET /auth/portal/verify?token=`), stores tokens, sets `user` directly from that response (used by `PortalVerify.jsx`).
- **`logout()`**: `POST /auth/logout` (best-effort — errors are swallowed since the token may already be invalid server-side either way), clears `user` state. Token clearing itself happens inside `AuthApi.logout()`.
- **`refreshMe()`**: re-fetches `/auth/me` and replaces `user` — used any time server-side state changed under the current session without a full reload, most notably right after accepting a role invitation (`NotificationBell.jsx`).

**`effectivePermissions`**: `AuthApi.me()` merges the raw user object with a separate `effectivePermissions` array from the backend's `GET /auth/me` response — this is the real, live permission-key list for the account (from backend's `config/permissions.js` `keysForRole`, or `CustomRole.permissionsFor` for a `custom_role` user). `constants/roles.js`'s `hasPermission(user, key)` checks `user.role === "custom_role" && effectivePermissions.includes(key)` — i.e. this mechanism is *only* consulted for custom-role accounts; the 5 real roles are gated purely by their hardcoded `roles` arrays in routes/nav.

**Login/signup/logout from the UI** (see §8 for full page behavior): `Login.jsx` posts email/password/optional-role and, on success, navigates to wherever the user was trying to go before being bounced to `/login` (`location.state.from.pathname`, falling back to `/`). `Register.jsx` collects name/email/password only (no role picker) and always lands the new account on `/` as a fresh `customer_portal` user. `ProfileMenu.jsx`'s "Log out" button calls `logout()` then navigates to `/login`.

---

## 6. API layer

Every file under `frontend/src/api/` wraps the shared `api` Axios instance from `client.js`. This is the exhaustive map of every function, the exact HTTP call it makes, and what it returns.

### `auth.api.js` — `AuthApi`
| Function | Call | Returns |
|---|---|---|
| `signup({name,email,password})` | `POST /auth/signup` | stores tokens; returns `user` |
| `login({email,password,role})` | `POST /auth/login` | stores tokens; returns nothing (caller re-fetches `/me`) |
| `me()` | `GET /auth/me` | `{...user, effectivePermissions}` |
| `logout()` | `POST /auth/logout` (with refresh token if present) | clears tokens client-side regardless of server response |
| `verifyPortalLink(token)` | `GET /auth/portal/verify?token=` | stores tokens; returns `user` |
| `forgotPassword(email)` | `POST /auth/forgot-password` | returns `link` (demo-only — no real email delivery) |
| `resetPassword(token, newPassword)` | `POST /auth/reset-password` | — |

### `quotations.api.js` — `QuotationsApi`
| Function | Call | Returns |
|---|---|---|
| `list(params)` | `GET /quotations` | full paginated envelope (`data`, `meta`) |
| `getOne(id)` | `GET /quotations/:id` | `quotation` |
| `create(payload)` | `POST /quotations` | `quotation` |
| `replaceLines(id, lines)` | `PATCH /quotations/:id/lines` | `quotation` |
| `submit(id)` | `POST /quotations/:id/submit` | `{quotation, requiresApproval, approvalLevels}` |
| `discountCheck(params)` | `GET /quotations/discount-check` | discount-ceiling check result |
| `upsellSuggestions(id)` | `GET /quotations/:id/upsell-suggestions` | `suggestions[]` |
| `messages(id)` | `GET /quotations/:id/messages` | `messages[]` |
| `postMessage(id, payload)` | `POST /quotations/:id/messages` | `message` |

### `approvals.api.js` — `ApprovalsApi`
| Function | Call | Returns |
|---|---|---|
| `list(params)` | `GET /approvals` | paginated envelope |
| `getOne(id)` | `GET /approvals/:id` | `request` |
| `approve(id, reason?)` | `POST /approvals/:id/approve` | result data |
| `reject(id, reason)` | `POST /approvals/:id/reject` | result data |
| `returnForRevision(id, reason)` | `POST /approvals/:id/return` | result data |

### `customers.api.js` — `CustomersApi`
| Function | Call | Returns |
|---|---|---|
| `list(params)` | `GET /customers` | paginated envelope |
| `getOne(id)` | `GET /customers/:id` | `customer` |
| `create(payload)` | `POST /customers` | `customer` |
| `update(id, payload)` | `PATCH /customers/:id` | `customer` |
| `invitePortal(id)` | `POST /customers/:id/portal-invite` | invite result (magic link never shown in UI) |

### `dashboard.api.js` — `DashboardApi`
| Function | Call | Returns |
|---|---|---|
| `reports(params)` | `GET /dashboard/reports` | summary object (quotesCreated, avgBlendedRiskScore, topDiscountedProduct, pendingApprovalCount, byStatus[], scopedToSelf) |
| `exportPdf(params)` | `GET /dashboard/reports/export.pdf` (blob) | triggers file download |
| `exportXlsx(params)` | `GET /dashboard/reports/export.xlsx` (blob) | triggers file download |

Both exports go through a shared `downloadViaBlob()` helper (defined in this file) that fetches with `responseType: "blob"`, detects a JSON error body smuggled in as a blob (by MIME type) and throws a real error instead of silently saving corrupt output, then constructs an `<a download>` link and clicks it programmatically.

### `dealHealth.api.js` — `DealHealthApi`
| Function | Call | Returns |
|---|---|---|
| `scan()` | `POST /deal-health/scan` | `{stalled[], anomalies[]}` |
| `list(params)` | `GET /deal-health/alerts` | paginated envelope |
| `nudge(id)` | `POST /deal-health/alerts/:id/nudge` | result |
| `escalate(id)` | `POST /deal-health/alerts/:id/escalate` | result |
| `resolve(id)` | `POST /deal-health/alerts/:id/resolve` | result |

### `discountTiers.api.js` — `DiscountTiersApi`
| Function | Call | Returns |
|---|---|---|
| `get()` | `GET /discount-tiers/config` | `{tierCeilings[], categoryCeilings[], financeEscalationThreshold}` |
| `save(payload)` | `PUT /discount-tiers/config` | saved config |

### `fulfillment.api.js` — `FulfillmentApi`
| Function | Call | Returns |
|---|---|---|
| `list(params)` | `GET /fulfillment` | paginated envelope of splits |
| `detail(quotationId)` | `GET /fulfillment/:quotationId` | `splits[]` |
| `suggestion(quotationId)` | `GET /fulfillment/:quotationId/suggestion` | `suggestion[]` (per-line warehouse allocations, preview only) |
| `accept(quotationId)` | `POST /fulfillment/:quotationId/accept` | `splits[]` (persists suggestion) |
| `override(quotationId, lines)` | `POST /fulfillment/:quotationId/override` | `splits[]` |

### `portal.api.js` — `PortalApi` (customer-facing)
| Function | Call | Returns |
|---|---|---|
| `catalog()` | `GET /portal/products` | `{items[], tier}` — tier-priced catalog |
| `listQuotations(params)` | `GET /portal/quotations` | paginated envelope of own quotations |
| `requestQuote(lines, comment?)` | `POST /portal/quotations` | `quotation` (self-service — 0% discount auto-approves) |
| `getQuotation(id)` | `GET /portal/quotations/:id` | `quotation` |
| `messages(id)` | `GET /portal/quotations/:id/messages` | `messages[]` |
| `comment(id, payload)` | `POST /portal/quotations/:id/comment` | `message` |
| `counterDiscount(id, payload)` | `POST /portal/quotations/:id/counter-discount` | `message` |
| `confirm(id)` | `POST /portal/quotations/:id/confirm` | `{requiresApproval, ...}` |

### `pricelists.api.js` — `PricelistsApi`
| Function | Call | Returns |
|---|---|---|
| `list(params)` | `GET /pricelists` | paginated envelope |
| `upsert(payload)` | `PUT /pricelists` | `priceList` |
| `remove(id)` | `DELETE /pricelists/:id` | — |

### `products.api.js` — `ProductsApi`
| Function | Call | Returns |
|---|---|---|
| `list(params)` | `GET /products` | paginated envelope |
| `getOne(id)` | `GET /products/:id` | `product` |
| `create(payload)` | `POST /products` | `product` |
| `update(id, payload)` | `PATCH /products/:id` | `product` |
| `deactivate(id)` | `DELETE /products/:id` | — |

### `roleInvitations.api.js` — `RoleInvitationsApi`
| Function | Call | Returns |
|---|---|---|
| `listMine()` | `GET /role-invitations/mine` | `invitations[]` |
| `accept(id)` | `PATCH /role-invitations/:id/accept` | `{accessToken, refreshToken}` — fresh tokens carrying the new role, since the currently-active token still has the old role |
| `decline(id)` | `PATCH /role-invitations/:id/decline` | `invitation` |

### `roles.api.js` — `RolesApi` (admin-only, custom roles)
| Function | Call | Returns |
|---|---|---|
| `list()` | `GET /roles` | `{systemRoles[], customRoles[], eligiblePermissions[]}` |
| `create(payload)` | `POST /roles` | `role` |
| `update(id, payload)` | `PATCH /roles/:id` | `role` |
| `remove(id)` | `DELETE /roles/:id` | — |

### `upsellRules.api.js` — `UpsellRulesApi`
| Function | Call | Returns |
|---|---|---|
| `list(params)` | `GET /upsell-rules` | paginated envelope |
| `create(payload)` | `POST /upsell-rules` | `rule` |
| `remove(id)` | `DELETE /upsell-rules/:id` | — |

### `users.api.js` — `UsersApi`
| Function | Call | Returns |
|---|---|---|
| `list(params)` | `GET /users` | paginated envelope (admin-only full directory) |
| `listPending(params)` | `GET /users/pending` | paginated envelope of not-yet-staff accounts |
| `assignRole(id, role)` | `PATCH /users/:id/role` | `{invitation}` (a pending target gets an invitation, not an instant change) |
| `updateUser(id, payload)` | `PATCH /users/:id` | `{invitation}` or `{user}` depending on target's current state |

### `warehouses.api.js` — `WarehousesApi`
| Function | Call | Returns |
|---|---|---|
| `list()` | `GET /warehouses` | `warehouses[]` |
| `create(payload)` | `POST /warehouses` | `warehouse` |
| `update(id, payload)` | `PATCH /warehouses/:id` | `warehouse` |
| `deactivate(id)` | `DELETE /warehouses/:id` | — |
| `listStock(id, params)` | `GET /warehouses/:id/stock` | paginated envelope of stock rows |
| `upsertStock(id, payload)` | `PUT /warehouses/:id/stock` | `stockItem` |

### `auditLog.api.js` — `AuditLogApi`
| Function | Call | Returns |
|---|---|---|
| `list(params)` | `GET /audit-log` | paginated envelope |

---

## 7. Layouts & navigation

### `layouts/AppLayout.jsx`
Wraps every authenticated route (via `App.jsx`'s nested `<Route>`). Renders:
```
<div class="app-shell">
  <header class="topbar">
    NavMenu(links) + brand link "/"        |  NotificationBell + role badge + ProfileMenu
  </header>
  <main class="page"><Outlet /></main>
  <ScrollToTopButton />
</div>
```
Nav links shown are computed once here:
```js
const links = NAV_LINKS.filter((link) => link.roles.includes(user.role) || hasPermission(user, link.permissionKey));
```
— i.e. the same dual-gate logic as `ProtectedRoute` (literal role OR custom-role permission match), applied to decide *visibility* rather than route access.

### `layouts/navConfig.js`
Exports `NAV_LINKS`, an array of `{to, label, roles, permissionKey?}` objects — one entry per nav destination, in display order. It explicitly mirrors backend `config/permissions.js`'s role table; the code comment notes the backend re-checks everything regardless, this only controls what's *shown*. Links with no `permissionKey` (Quotations, Approvals, Users, and all three portal links) are deliberately unreachable by any custom role, since those permission keys are excluded from the backend's `CUSTOM_ROLE_ELIGIBLE_KEYS` set.

Full link list (role column repeats §4's route table, since nav visibility and route access are meant to match):
Dashboard, Quotations, Approvals, Fulfillment, Deal Health, Customers, Products, Price Lists, Discount Tiers, Warehouses, Upsell Rules, Users, Roles, Audit Log, then the 3 portal-only links (Products, Quotations ["Quotations" label, `/portal/browse-quotations`], My Quotations).

### Hamburger nav menu — `components/NavMenu.jsx`
A round icon button (`menu` glyph) styled identically to the notification bell, toggling a dropdown panel (`.nav-menu-panel`) listing every link from `AppLayout`'s already-filtered `links` array as a stack of `NavLink`s. Closes on outside click (`mousedown` listener on a wrapping ref) or on selecting a link. This replaced an older horizontal nav row that used to wrap to two lines for a role with many links (e.g. admin's 12+).

### Notification bell — `components/NotificationBell.jsx`
Every logged-in user's own role-invitation inbox — deliberately has **no** permission gating, since a `pending` account (with no other functional permission at all) may have *only* this to interact with. Behavior:
- Fetches `RoleInvitationsApi.listMine()` on mount and polls every 20s (`POLL_MS`); poll failures are swallowed silently (no error banner in the header).
- Badge shows the invitation count; clicking the bell opens a dropdown listing each invitation ("You've been invited to become: **Role**") with accept (✓) / decline (✕) icon buttons.
- **Accept flow is order-sensitive**: it stores the fresh `{accessToken, refreshToken}` returned by `RoleInvitationsApi.accept(id)` into `tokenStore` **before** calling `refreshMe()` — the browser's current token still carries the pre-accept role, so every request up to that point would otherwise 403 on stale permissions.
- On any failure it falls back to re-`load()`-ing the invitation list (state may have moved server-side, e.g. someone else already resolved it).

### Profile menu — `components/ProfileMenu.jsx`
Another same-styled round hamburger button; its panel shows Username, User ID (`user.displayId`), Customer ID (only if `role === customer_portal`), Email, Role label, and a "Log out" button that calls `logout()` then navigates to `/login`.

### `components/ScrollToTopButton.jsx`
Fixed bottom-right button, rendered once at the `AppLayout` level (so it persists across route changes and overlays regardless of scroll position). Becomes visible once `window.scrollY > 240`; clicking smooth-scrolls to top.

---

## 8. Pages

### Dashboard (`pages/Dashboard.jsx`)
The `/` landing page for internal roles. Fetches `DashboardApi.reports()` once and renders 4 KPI stat cards (Quotes Created, Avg Blended Risk, Top Discounted product, Pending Approvals) plus a "by status" breakdown table. For `sales_rep`, the backend force-scopes results to that rep's own quotations (`summary.scopedToSelf` drives the "Your own quotations" vs "Across the whole pipeline" sub-label — a server-driven flag, not a client-side role check). Two export buttons stream a PDF/XLSX report via `DashboardApi.exportPdf/exportXlsx` (server-generated blob downloads, distinct from the client-generated exports elsewhere — see §9).

### Quotations
- **`QuotationsList.jsx`** — the flagship page. Default view is a **kanban board** grouped by all 7 real statuses (draft, pending_approval, approved, negotiation, sent, confirmed, rejected), each status as a horizontally-scrolling swimlane of cards; a toggle switches to a flat table. A separate 5-item quick-filter strip (draft/pending/approved/negotiation/sent, plus "All") narrows either view further, alongside a free-text search (matches customer name, customer ID, or quotation ID) and a "range" `<select>` for 100-row pagination pages (backend clamps page size to 100). Clicking a card/row opens a quick-peek `Modal` with summary fields and an "Open full details" button that navigates to `/quotations/:id`. `New quotation` button shown only to admin/sales_rep. A one-shot flash message (`location.state.flashMessage`) is shown after returning here from a submit action, then cleared from history so a refresh doesn't re-show it.
- **`QuotationCreate.jsx`** — a form: pick a customer, add N product/qty/discount% lines (dynamic add/remove rows), submit → `QuotationsApi.create()` → navigates to the new quotation's detail page.
- **`QuotationDetail.jsx`** — shows customer/tier/risk score, the line-item table, and (draft status, admin/sales_rep only) a "Submit for approval" button; submitting shows whether it required approval routing and which levels, then navigates back to the list with a flash message. Also shows upsell suggestions (`upsellSuggestions(id)`) and a shared negotiation message thread (`messages`/`postMessage`) styled by author side (customer vs internal). A "Back to Approvals"/"Back to Quotations" link adapts based on where the visit came from (`location.state.from`, set by `ApprovalsList`).

### Approvals (`pages/approvals/ApprovalsList.jsx`)
Lists `ApprovalRequest`s filterable by status (pending/approved/rejected/returned/all), table or card view, with PDF/Excel export. Approve/Reject/Return actions are gated client-side by `canActOn(actorRole, level)`: admin can act on any level, `sales_manager` only on `manager`-level requests, `finance_ops` only on `finance`-level — matching the backend's level-matched authorization so a button that would just 403 isn't shown. Reject/Return require a typed reason, entered in an inline pop-out panel before confirming.

### Fulfillment
- **`FulfillmentList.jsx`** — table/card list of all fulfillment splits (customer, product, warehouse or "Backorder", qty, status), with export.
- **`FulfillmentDetail.jsx`** — for one quotation: shows the already-persisted split if one exists, otherwise fetches a **preview suggestion** (per-line warehouse allocations with shipment cost, or "Backorder") and (admin/finance_ops only) an "Accept suggested split" button that persists it via `FulfillmentApi.accept()`.

### Deal Health (`pages/dealHealth/DealHealthList.jsx`)
Lists alerts (stalled deals / discount anomalies) with Nudge/Escalate/Resolve action buttons per row (hidden once `resolved`; Escalate hidden once already `escalated`). A "Run scan" button triggers `DealHealthApi.scan()` and reports how many new stalled/anomaly alerts were created.

### Customers (`pages/customers/CustomersList.jsx`)
Table/card list with search (name/email/ID), tier labels, and (admin only) a "New customer" inline form and a per-row "Portal invite" button (never surfaces the raw magic link in the UI — same reasoning as never re-displaying a password). Clicking any row opens `CustomerDetailModal` (shared component, also used from `UsersList`) showing customer info plus their full request/deal history (every quotation they've ever had, via `QuotationsApi.list({customerId})`).

### Products (`pages/products/ProductsList.jsx`)
Table/card list with search; admin-only inline "New product" form (name, category — with a `<datalist>` of existing categories for convenience but free-text allowed, price, unit, tax%, description).

### Price Lists (`pages/pricelists/PricelistsList.jsx`)
Admin-only tier/product pricing overrides — upsert form with product, tier, currency, and an adjustment type (`none` / `percent_off` / `fixed_price`) with a conditional value field; a `formatAdjustment()` helper renders human-readable labels ("10% off", "$450 fixed price") instead of raw enum dumps.

### Discount Tiers Config (`pages/discountTiers/DiscountTiersConfig.jsx`)
Admin/sales_manager screen editing: per-tier max-discount ceilings (bronze/silver/gold/platinum), a dynamic list of per-category discount ceilings (add/remove rows), and a numeric "finance escalation threshold" (blended risk score above which approval escalates to finance). Single save button (`PUT /discount-tiers/config`).

### Warehouses (`pages/warehouses/WarehousesList.jsx`)
List of warehouses (admin: create form with name + shipping cost weight). Clicking a warehouse expands an inline stock panel showing what's stocked there (product, on-hand, reserved, available = on-hand − reserved) plus a distinct "products not yet stocked here" list (every catalog product with *no* stock row at all, computed client-side by diffing the product catalog against the fetched stock rows) — with per-warehouse stock export. Only admin sees the stock-editing form (`warehouses:config` is admin/finance_ops on the backend, but this page only renders the write form for `isAdmin`; sales_manager, who only has `warehouses:read`, sees the read-only table).

### Upsell Rules (`pages/upsellRules/UpsellRulesList.jsx`)
Admin-only CRUD over co-purchase suggestion rules: source product → suggested product, a co-purchase weight, a "promoted" flag, and a minimum margin threshold.

### Users (`pages/users/UsersList.jsx`)
Two composed sub-components:
- **`InviteQueue`** — visible to anyone who can assign at least one role (per `ROLE_ASSIGNMENT_MATRIX`, filtered by the caller's own role — e.g. `sales_rep` can only ever invite to `customer_portal`). Lists every not-yet-staff account (`UsersApi.listPending()` — legacy `pending` rows plus every `customer_portal` account, since that's now every self-signup's landing role) with a per-row role picker (real roles the matrix allows, plus, for admin only, any custom role) and an "Invite" button. This sends an *invitation* (`UsersApi.updateUser`), not an instant role change — the row shows "Invited as X · awaiting response" once one is pending.
- **`AllUsersTable`** — admin-only full directory (`UsersApi.list()`), with an inline "Change role" editor per row (dropdown of the 5 reassignable system roles + all custom roles, value-encoded as `"custom:<id>"` for custom ones) that also goes through `updateUser` (invitation semantics if the target is still pending, instant otherwise). Clicking a `customer_portal` row opens the shared `CustomerDetailModal`.

### Roles (`pages/roles/RolesConfig.jsx`)
Admin's no-code custom-role builder. Fetches `{systemRoles, customRoles, eligiblePermissions}`; the create form groups the flat `eligiblePermissions` list by its module prefix (before the `:`) into a checkbox grid ("Products: [ ] read [ ] write" instead of one long list). The internal `name` field is auto-normalized to lowercase/underscore (matching backend validation) so typing "Auditor" becomes `auditor` rather than a 400. Lists system roles (read-only reference cards) and custom roles (table with permission list, user count, and a Delete button disabled while `userCount > 0`, forcing reassignment first).

### Audit Log (`pages/auditLog/AuditLogList.jsx`)
Read-only log viewer, filterable by entity type (Quotation / ApprovalRequest / DealHealthAlert / All), table or card view, with export.

### Auth pages (`pages/auth/*`)
- **`Login.jsx`** — email + password + an *optional* role picker (client sanity check only, see §5); redirects to `location.state.from.pathname` on success.
- **`Register.jsx`** — name/email/password only; always lands as `customer_portal`.
- **`PortalVerify.jsx`** — consumes a `?token=` magic link (`loginWithPortalToken`), single-use guarded via a `useRef` (`attempted.current`) so React StrictMode's double-invoke of effects in dev doesn't burn the token twice.
- **`ForgotPassword.jsx`** — same non-enumerating shape as portal magic-links: always shows the same generic success message regardless of whether the email exists; in this demo (no real email delivery) the raw reset link is shown directly if one was actually generated.
- **`ResetPassword.jsx`** — reads `?token=`, submits a new password, shows a success message, then auto-navigates to `/login` after 2 seconds.

### Portal pages (customer-facing, `pages/portal/*`)
- **`PortalProductsList.jsx`** — the tier-priced catalog (`PortalApi.catalog()` returns items with each product's already-discounted price, tax, and total for the caller's own tier). Supports checkbox-selecting multiple products with a quantity, shows a running estimated total, and a sticky "Request Quote" panel with an optional free-text comment — this is the self-service quote request flow (no rep needs to create the quotation first); it lands already-visible in "My Quotations".
- **`PortalQuotationsList.jsx`** ("My Quotations") — flat, searchable-by-status table of the customer's own quotations; shows a one-shot flash message after a successful self-service request.
- **`PortalQuotationsBoard.jsx`** ("Quotations" nav link, `/portal/browse-quotations`) — the same kanban-board shape as the internal `QuotationsList`, scoped server-side to the caller's own quotations; omits the `draft` column entirely since the portal controller hides rep-internal drafts from customers.
- **`PortalQuotationDetail.jsx`** — shows line items; while status is `approved`/`sent`/`negotiation` ("negotiable"), offers: a **counter-a-discount** form (pick a line, requested discount %, optional reason → `PortalApi.counterDiscount`), a general comment/question box (`PortalApi.comment`) feeding the same shared message thread UI as the internal detail page, and a **"Confirm final terms"** button (`PortalApi.confirm`) that may re-route the quotation back for internal approval depending on the result.

---

## 9. Shared components

All from `components/Ui.jsx` unless noted.

| Component | Props | Purpose |
|---|---|---|
| `ErrorAlert` | `message` | Renders `.alert.error` banner, or nothing if `message` is falsy |
| `SuccessAlert` | `message` | Same, `.alert.success` |
| `StatusPill` | `status` | Renders `.status-pill <status>` with underscores replaced by spaces; CSS gives `pending`/`pending_approval` a warning color, `approved`/`confirmed`/`resolved` a success color, `rejected` a danger color |
| `PasswordField` | `id,label,value,onChange,autoComplete,required,minLength` | Password `<input>` + an eye icon button toggling plaintext visibility; used by Login/Register/ResetPassword |
| `SearchField` | `value,onChange,placeholder` | Icon + input, the shared search box used by nearly every list page |
| `Loading` | `label?` | Renders `.empty-state` text ("Loading…" default) |
| `EmptyState` | `label?` | Same markup, different default text, used for "no results" states |
| `Modal` | `title,icon?,onClose,children,wide?` | Overlay + centered panel (pop-from-center animation); clicking the overlay or × calls `onClose`; `wide` widens the panel for content like `CustomerDetailModal`'s table |
| `ModalRow` | `label,value` | A label/value row inside a `Modal`, used for quick-peek summaries |
| `RecordCard` | `title,fields[],onClick?` | Generic card for "card view" on simple list pages (Products/Customers/Warehouses/etc.) — one title + a stack of `{label,value}` rows |
| `ViewToggle` | `view,onChange` | The shared table⇄card view-switch button used on every list page that supports both |
| `ExportButtons` | `title,columns,rows,filename` | Renders PDF + Excel buttons; drives `utils/export.js`'s `exportRowsToPdf`/`exportRowsToXlsx` from the exact same `columns`/`rows` the on-screen table already uses, so exports never silently drift from what's displayed; disabled when `rows.length === 0`; surfaces generation errors inline |

Additional shared, non-`Ui.jsx` components:
- **`CustomerDetailModal.jsx`** — fetches one customer (`CustomersApi.getOne`) plus their full quotation history (`QuotationsApi.list({customerId, limit:50})`) and renders both inside a wide `Modal`; shared verbatim between `CustomersList.jsx` and `UsersList.jsx` (for `customer_portal` rows) instead of two near-duplicate implementations.
- **`utils/export.js`** — `exportRowsToPdf` (via `jspdf` + `jspdf-autotable`, styled with the olive primary as the header fill) and `exportRowsToXlsx` (via `exceljs`, building an in-memory workbook and downloading it as a Blob). Both accept a shared `{title, columns, rows, filename}` shape where a column's `key` can be a dotted path (`"product.name"`) or a formatter function `(row) => value`.

---

## 10. Connectivity / how frontend talks to backend

- **Base URL**: `import.meta.env.VITE_API_BASE_URL`, falling back to `http://localhost:5000/api` — set this env var in `.env`/hosting config to point at a non-local backend.
- **Auth attachment**: every request gets `Authorization: Bearer <accessToken>` via the request interceptor in `api/client.js`, if a token is present in `localStorage`.
- **401 handling**: transparent refresh-and-retry (see §5) — a component never has to manually handle "my access token expired," it just sees the request eventually resolve or, if refresh itself fails, the whole app hard-navigates to `/login`.
- **Data-fetching pattern**: nearly every list/detail page uses the shared `hooks/useAsync.js` hook — `const { data, error, loading, refetch, setData } = useAsync(fn, deps)` — which runs `fn` on mount/dep-change, captures `err.response?.data?.message` (backend's structured error shape) or `err.message` as a string, and exposes a manual `refetch()` for post-mutation refresh. This is the app's only shared "fetch on mount" abstraction; there's no global cache/query library (no React Query/SWR).
- **Permission-gated UI**: two mechanisms layer together —
  1. The 5 real roles' access is hardcoded per-route/per-nav-link (`roles` arrays in `App.jsx`/`navConfig.js`), cross-checked in components with e.g. `user.role === ROLES.admin` for conditionally showing buttons/forms (seen throughout §8 — "New product" only for admin, edit forms only for `canEdit`/`canOverride`/`isAdmin`, approve/reject buttons gated by `canActOn(actorRole, level)`, etc).
  2. A `custom_role` account's access is instead driven by `effectivePermissions` (fetched once at login/`/auth/me` and cached in `AuthContext`'s `user`), checked via `hasPermission(user, permissionKey)` from `constants/roles.js`.
  - **Neither mechanism is trusted as a real security boundary** — every page component and API file's surrounding comments repeatedly note that the backend independently re-validates every request; the frontend gate exists purely so an unauthorized user doesn't see dead buttons/forms that would just 403.
- **File exports** come in two flavors: (a) client-generated (`utils/export.js`, via `ExportButtons` — most list pages) built entirely in-browser from already-fetched JSON rows, and (b) server-generated blobs (`DashboardApi.exportPdf/Xlsx`) fetched with `responseType:"blob"` through the same authenticated Axios instance (a plain `<a href>` can't carry the Bearer header, so `downloadViaBlob()` fetches via axios and manually triggers the browser's save dialog).

---

## 11. Design system notes

Every design token lives in `index.css`'s `:root` block — there is no separate theme file, no Tailwind, no CSS-in-JS; every page/component just uses these custom properties and a set of shared class names (`.card`, `.btn`, `.status-pill`, `.kanban-*`, `.record-*`, `.modal-*`, etc.) defined once in this single stylesheet.

**Color tokens** (comment in the file calls this a "heritage-financial palette"):
| Token | Value | Role |
|---|---|---|
| `--bg` | `#f7f5f0` | Base canvas — warm linen |
| `--bg-soft` | `#efece6` | Secondary canvas |
| `--surface` | `#ffffff` | Elevated surface (cards, inputs) |
| `--border` / `--border-muted` | `#e5e0d6` / `#dcd6ca` | Perimeter strokes |
| `--text` / `--text-muted` | `#1b1c19` / `#434842` | Body text |
| `--primary` | `#283b2b` | Deep tailored olive (primary brand color) |
| `--primary-hover` | `#38513c` | Active olive |
| `--primary-dark` | `#1e2c20` | Surface forest — used for the top bar gradient and icon-button backgrounds |
| `--primary-tint` | `#eaf0eb` | Subtle olive tint fill |
| `--gold` | `#c59b4b` | Antique brass — the accent color |
| `--gold-lustre` | `#d4af37` | Brighter gold, used for the brand wordmark glow and micro-accents |
| `--gold-bg` | `#faf5e8` | Soft gold fill (e.g. VIP/tier badges) |
| `--brown` / `--brown-secondary` | `#48372b` / `#6a5243` | Rich espresso / saddle brown — headers, secondary labels |
| `--success` / `--success-bg` / `--success-border` | `#2e6138` / `#eaf2eb` / `#bed6c2` | Approved/confirmed/resolved states |
| `--warn-text` / `--warn-bg` / `--warn-border` | `#a8611c` / `#fdf5ec` / `#e9ceb0` | Pending states |
| `--danger` / `--danger-bg` / `--danger-border` | `#9e2a2b` / `#fdf0f0` / `#f3c0c0` | Rejected states |

**Elevation & radius tokens**: three ambient-shadow levels (`--elevation-1/2/3`, all warm-tinted rgba shadows layering olive + espresso tones, no blur/glass on their own), and three radii — `--radius-control` (4px, inputs/table cells), `--radius-card` (8px, cards/modules), `--radius-pill` (9999px, badges/status pills).

**Typography**: `"Inter"` (body, via `font-family` on `:root`), `"Plus Jakarta Sans"` for headings/brand/buttons/KPI values (`h1,h2,h3,.brand,.btn,.stat-card .value`). Numeric/currency values use `font-variant-numeric: tabular-nums` (`.code-num`, `.stat-card .value`, `td.num`) so figures don't jitter width as digits change. Material Symbols Outlined is the icon font (loaded as a web font; boilerplate CSS block ensures ligature-based glyph rendering rather than literal icon-name text).

**Glassmorphism specifics**: the top bar (`.topbar`) is a translucent olive gradient (`rgba(40,59,43,.94)` → `rgba(30,44,32,.97)`) with `backdrop-filter: blur(14px) saturate(1.2)`. Generic `.card` is `rgba(255,255,255,.72)` with `blur(10px) saturate(1.15)`, plus a neumorphic dual-tone shadow (`6px 6px 16px rgba(197,155,75,.08), -6px -6px 16px rgba(255,255,255,.65)`) layered under the ambient elevation shadow. `.stat-card` (dashboard KPI tiles) uses an olive-tinted glass film over the deep primary rather than white. `.modal-panel` is a heavier `rgba(255,255,255,.88)` blur(16px) panel with a 3px gold top border, reserved (per the code comment) for the "deepest" elevation level.

**Animation conventions** — a consistent "entrance choreography" applied via keyframes, all respecting `prefers-reduced-motion: reduce` (disabled outright under that media query):
- `pageHeaderDrop` — every `.page-header` sweeps down from above (`translateY(-18px)` → `0`).
- `riseIn` — every `.card`, `.stat-card`, `.kanban-card`, `.record-card`, `.kanban-column`, and table row rises up from below (`translateY(24px)` → `0`), with a staggered `animation-delay` (0.05s increments) on the first 5 items of any `.grid-cards`/`.record-grid`/`.kanban-board`/table so a list doesn't pop in as one flat block.
- `spreadOpen` (`.pop-card`) — inline create/action forms (New Product, stock editor, approval reason panel, the portal's sticky "Request Quote" bar) pop open from their own center, scaling from 0.7→1, rather than causing a layout jump.
- `modalPanelIn` — modals spring open from a small centered scale (0.3→1, with a slight overshoot easing curve) rather than a plain fade/slide.
- `brandWipe` — the auth pages' brand wordmark reveals left-to-right via a clip-path wipe before the login/signup card even starts animating in.
- `fieldEnter` — auth form fields fade/rise in with a small stagger, after the brand wipe finishes.

**Responsive behavior**: `.page` caps at `max-width: 1180px` and centers, with `overflow-x: auto` as a safety net so a wide table never forces the whole page to scroll sideways. At `max-width: 1280px`, padding tightens and the KPI grid's minimum card width shrinks (220px → 190px). At `max-width: 768px`, kanban columns switch from side-by-side (label beside cards) to stacked (label above cards) since the 160px fixed label column would otherwise eat too much width on a phone — matching a documented mobile spec that tables convert to "vertically stacked card records." At `max-width: 640px`, `.grid-2` collapses to one column and the top bar is allowed to wrap.

**No dark mode**: the design system is single-theme (the warm linen/olive/gold palette); there is no `prefers-color-scheme: dark` handling anywhere in `index.css` — only `prefers-reduced-motion` is treated as a user-preference media query.
