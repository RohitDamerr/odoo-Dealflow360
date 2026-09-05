# DealFlow360 — System Context (Backend + Frontend + Roles, One File)

Ye ek hi consolidated document hai — pehle alag-alag `backend/README.md`,
`frontend/README.md`, aur `USERS.md` the; ab dono files ka poora context
(workflows, folder/file connectivity) AUR user-roles ka poora context
(credentials, access matrix, role-coded IDs) yahan ek jagah hai, saath hi
har naya feature jo baad mein add hua (Custom Roles, Role Invitations,
password reset, role-coded display IDs, customer-facing catalog) — sab
up-to-date. Purani teeno files (`backend/README.md`, `frontend/README.md`,
`USERS.md`) abhi bhi maujood hain (unke apne detail levels useful hain),
par is file mein poori tasveer ek jagah milegi.

---

## 0. Tech stack + run karne ka tareeka

**Backend** (`backend/`): Node.js + Express 5, PostgreSQL via **Prisma ORM**
(`prisma/schema.prisma` single source of truth), pure JWT Bearer auth (koi
cookie nahi — access token 15min + DB-backed rotating refresh token 7din),
Joi validation, `express-rate-limit`, Swagger UI (`/api/docs`).
```
cd backend
npm install
npm run prisma:generate
npm run prisma:migrate
npm run seed
npm run dev        # default port 5000
```
`.env`: `PORT`, `NODE_ENV`, `DATABASE_URL`, `JWT_SECRET`, `PORTAL_URL`
(frontend origin + `/portal` — magic-link AUR password-reset link dono
isi se apna base derive karte hain).

**Frontend** (`frontend/`): React 19 + Vite + React Router 7 + Axios,
client-side PDF/XLSX export (jsPDF/ExcelJS).
```
cd frontend
npm install
npm run dev         # default port 5173
npm run lint
```
`.env`: `VITE_API_BASE_URL` (default `http://localhost:5000/api`).

---

## 1. Core Workflows

### 1.1 Quote-to-Cash (sabse core engine — poora detail `backend/README.md`'s §1.1 mein hai, yahan summary)

```
Rep quotation banata hai (draft) → submit → risk score compute (riskScore.service.js)
  → approval chahiye toh manager (→ zaroorat pade toh finance) queue mein
  → approved → fulfillment split (warehouse allocation)
  → customer portal se dekhta/negotiate karta hai → confirm → confirmed
```
Risk-score + approval-routing engine **ek hi jagah** hai
(`riskScore.service.js` + `approvalRouting.service.js`), 3 entry points se
reuse hota hai: submit(), renegotiation resubmit, aur customer confirm() —
kabhi duplicate nahi hua.

### 1.2 Signup + Role workflow — **ab customer-first hai** (pehle "pending-first" tha)

```
Self-signup (POST /auth/signup) → role HAMESHA "customer_portal" turant
  (khud ka Customer record reuse-or-create by email) — koi waiting screen
  nahi, seedha /portal/quotations + /portal/products dekh sakta hai
        │
        ▼
Staff banna hai? Admin/sales_manager INVITE bhejta hai
  (PATCH /users/:id se, jab target abhi customer_portal/pending ho —
   users.controller.js's updateUser) → target khud apne notification bell
  se ACCEPT karta hai (roleInvitations module) → tabhi role actually lagta
  hai, aur ek fresh access+refresh token pair issue hota hai turant
  (warna purana token 15min tak stale role hi carry karta rehta)

Kaun kisko invite kar sakta hai (ROLE_ASSIGNMENT_MATRIX, config/permissions.js):
  admin          → sales_manager | sales_rep | finance_ops | customer_portal
  sales_manager  → sales_rep | customer_portal (aur sirf tab jab target
                    abhi sales_rep/pending/customer_portal ho — kisi
                    privileged account ko chhoo nahi sakta)
  finance_ops    → customer_portal (SIRF ye)
  sales_rep      → customer_portal (SIRF ye)
  (admin khud kabhi is se nahi banta — sirf bootstrap-admin ya existing
   admin ka POST /auth/register)
```
**`pending` role ab legacy hai** — koi naya signup ab kabhi `pending` nahi
banta (backward-compat ke liye enum value + saara plumbing zinda hai, purane
test rows abhi bhi kaam karte hain).

Users page pe "Invite Someone to a Role" panel (admin + sales_manager, ab
searchable) — poore `pending`+`customer_portal` pool ko dikhata/invite karta
hai, `UsersApi.updateUser` se (narrower `PATCH /users/:id/role` sirf legacy
pending targets ke liye reserved hai, ab UI se unreachable hai).

**Users nav/page ab sirf admin + sales_manager ko dikhta hai** (pehle sab 4
internal roles) — sales_rep/finance_ops ke liye "Customers" hi relevant link
hai; unka backend `users:assign-role` capability jaan-boojh kar untouched
chhoda gaya hai (sirf UI-path hataya, permission nahi).

### 1.3 Custom Roles — admin naya role bana sakta hai bina coding ke

Admin "Roles" page (`/roles`, admin-only) se: naam+label do, ek permission-
checklist tick karo (`config/permissions.js`'s `CUSTOM_ROLE_ELIGIBLE_KEYS` —
~16 generic read/write/config keys, kabhi `quotations:*`/`approvals:*`/
`users:*` nahi — wo hardcoded business logic se juda hai). Naya
`CustomRole` row banta hai; `Users` page se kisi ko wo role assign karo
(`role: "custom_role"` + `customRoleId`). `GET /auth/me`'s
`effectivePermissions` field isi se frontend nav/route/button gating
drive karta hai — `role.middleware.js`'s `PermissionGuard` bhi async hai ab,
custom_role ke liye `CustomRole.hasPermission()` fallback check karta hai.

### 1.4 Role Invitations — notification bell se accept/decline

Header ka golden bell (olive-green circle) har logged-in user ka apna
role-invitation inbox poll karta hai (`GET /role-invitations/mine`, koi
permission-gate nahi — ownership hi boundary hai). Accept/decline tick/x se
— accept pe fresh tokens milte hain (turant access, 15-min-stale-JWT
problem se bachne ke liye), aur usi user ke baaki koi bhi pending invite
auto-decline ho jaate hain.

### 1.5 Approval Oversight (admin) — "dekh sakta hai, substitute nahi ban sakta"

`admin` `approvals:act` mein nahi hai — `admin-note` hi de sakta hai
(`ApprovalRequest.status` kabhi nahi badalta). Detail: `backend/README.md`'s
§1.3.

### 1.6 Customer-facing catalog + pricing visibility

`/portal/products` — customer apna tier (`Bronze/Silver/Gold/Platinum`,
10/20/30/40%) aur har product ka: base price, unke tier ka price-list
discount %, tax %, aur **computed total** (discount pehle, tax uske upar)
dekh sakta hai — bina quotation banaye. Backend: `GET /portal/products`
(portal module), `PricingService.resolveUnitPrice()` reuse karta hai (same
formula jo quotation-line pricing use karta hai) — tax pehli baar kahin
compute ho raha hai is feature mein (kahin aur quotation totals mein abhi
bhi tax factor nahi hota).

### 1.7 Password reset (naya)

`/forgot-password` → email → single-use, 30-min token (`PasswordResetToken`,
`MagicLinkToken` jaisa hi shape) → `/reset-password?token=...` → naya
password. Non-enumerating (same generic response chahe email exist kare ya
na kare), demo mein link seedha response mein aata hai (real email delivery
nahi hai, `portal/request-link` jaisa hi).

### 1.8 Data-scoping — ek pattern, har jagah dohraya gaya

| Kaun | Kahan | Kaise |
|---|---|---|
| `sales_rep` | quotations, fulfillment, dashboard | `repId = self` force |
| `customer_portal` | portal ki har cheez | `CustomerScopeGuard.apply` |
| baaki sab | — | unscoped by default |

---

## 2. Backend — folder/file connectivity (naya/updated hissa; poora original detail `backend/README.md` mein)

### Naye models (`src/models/`)
- **`CustomRole.js`** — admin-defined permission-checklist role, in-process cached (`Map<id, Set<permissionKey>>`)
- **`RoleInvitation.js`** — ek row per role-offer, koi cache nahi (frequently-changing). `markAccepted` sibling invites auto-decline karta hai
- **`PasswordResetToken.js`** — `MagicLinkToken.js` jaisa hi (hash-only, single-use, expiring), par `userId` se keyed (customerId nahi — koi bhi password-holding account)
- **`User.js`** ab `displayId` (role-coded human-readable id, neeche §4) generate/regenerate karta hai `create()`/`update()` mein

### Naye modules (`src/modules/`)
| Module | Route prefix | Permission | Kya |
|---|---|---|---|
| `roles/` | `/api/roles` | `roles:manage` (admin-only) | CustomRole CRUD |
| `roleInvitations/` | `/api/role-invitations` | koi nahi (ownership-checked) | mine/accept/decline |

### Updated modules
- **`users/`** — `roleSideEffects.js` (naya, `resolveRoleSideEffects()` — customerId/customRoleId resolution, `updateUser` aur `roleInvitations.controller.js`'s `accept` dono use karte hain). `assignRole`/`updateUser` ab role turant nahi badalte jab target pending/customer_portal ho — invitation banate hain.
- **`auth/`** — `signup()` ab `customer_portal` banata hai (Customer link ke saath), `forgotPassword()`/`resetPassword()` naye methods. `RateLimiter.auth` ab sirf `signup`/`login`/`register`/`bootstrap-admin`/`portal-request-link`/`forgot-password` pe hai (per-route, `auth.routes.js` mein) — `me`/`refresh`/`logout`/`portal-verify` blanket-limited nahi hote ab (routine traffic rate-limit budget nahi khaati).
- **`portal/`** — naya `GET /products` (catalog + tier-pricing).

---

## 3. Frontend — folder/file connectivity (naya/updated hissa; poora original detail `frontend/README.md` mein)

### Naye components (`src/components/`)
- **`NotificationBell.jsx`** — header bell, 20s poll, accept/decline
- **`ProfileMenu.jsx`** — hamburger (☰) menu: username/User ID/Customer ID (portal only)/email/role + logout (topbar se bare name-span aur standalone logout button hata diye — badge-role akela rehta hai)
- **`SearchField`** (`Ui.jsx` mein) — generic search input, Users/Products/Customers/Warehouses/Quotations sab reuse karte hain
- **`PasswordField`** (`Ui.jsx` mein) — eye-toggle wala password input, Login/Register/ResetPassword

### Naye pages
- **`roles/RolesConfig.jsx`** (`/roles`) — custom role create/list/delete
- **`auth/ForgotPassword.jsx`** / **`auth/ResetPassword.jsx`**
- **`portal/PortalProductsList.jsx`** (`/portal/products`) — tier-priced catalog

### Updated
- **`App.jsx`**'s `Home()` — `pending` branch legacy-only ab (koi naya signup wahan nahi pahunchta); naya default `customer_portal` → seedha `/portal/quotations`. `/users` route ab `[admin, sales_manager]` tak restricted.
- **`UsersList.jsx`** — `PendingQueue` → `InviteQueue` renamed/rewritten: broadened pool (pending+customer_portal), search, `updateUser` use karta hai (`assignRole` nahi, jo customer_portal reject karta)
- **`Dashboard.jsx`** — 4 KPI cards (Quotes Created/Avg Blended Risk/Top Discounted/Pending Approvals) — "Customers Pending" 5th card hata diya gaya
- **`QuotationsList.jsx`** — table view ke rows ab poori tarah clickable hain (pehle sirf customer-name link tha)

---

## 4. Role-coded display IDs (naya)

Har `User` row ab do IDs rakhta hai:
- **`id`** — asli Prisma primary key (cuid), sab relations/JWT/audit-log isi se — kabhi nahi badalta, kahin display nahi hota
- **`displayId`** — human-readable, **role-prefixed** id, sirf DISPLAY ke liye (Users table, profile menu). Format: `<PREFIX>-<8 hex chars>`:

| Role | Prefix | Example |
|---|---|---|
| admin | `ADM` | `ADM-9F5FK000` |
| sales_manager | `SMG` | `SMG-812641D8` |
| sales_rep | `SRP` | `SRP-1B8BAF38` |
| finance_ops | `FIN` | `FIN-C47EFD34` |
| customer_portal | `CUS` | `CUS-2CB84F02` |
| custom_role | `CRL` | — |
| pending (legacy) | `PND` | — |

Ek user ka role change ho (invite-accept se ya admin ke "Change role" se),
`displayId` **regenerate** hota hai naye role ke prefix ke saath — e.g. ek
customer jo sales_rep bane, unka id `CUS-...` se `SRP-...` ban jaata hai
turant. Do sales_manager rows KABHI same prefix ke alawa kuch share nahi
karenge kisi doosre role ke saath — list mein scan karke hi pata chal jaata
hai kaun kis role ka hai.

---

## 5. User Roles — credentials + access (poora detail `USERS.md` mein; yahan updated summary)

| Role | Email | Password | Kya kar sakta hai |
|---|---|---|---|
| **admin** | `admin@dealflow360.com` | `password123` | Poora platform, par khud approve/reject nahi (admin-note hi) |
| **sales_rep** | `rep@dealflow360.com` | `password123` | Apni quotations, apna scoped data |
| **sales_manager** | `manager@dealflow360.com` | `password123` | Manager-approvals, discount-tiers config, sirf sales_rep assign |
| **finance_ops** | `finance@dealflow360.com` | `password123` | Finance-approvals, warehouse/stock full, sirf customer_portal assign |
| **customer_portal** | `portal@acme.example.com` | `password123` | Apni quotations + naya catalog view, negotiate |

**Naya signup ab turant customer_portal hai** — `/register` se koi bhi
signup kare, turant apna account use kar sakta hai (`/portal/quotations`,
`/portal/products`). Staff banna hai toh admin/sales_manager invite bhejta
hai, jo target apne notification bell se accept karta hai.

Poora role-assignment matrix, approval-oversight detail, aur seeded test
quotations ka breakdown: `USERS.md` aur `backend/README.md`'s §1.2/§1.3 mein.

---

## 6. Kahan aur detail dhoondo

- **Har function/method, one-line each**: `FUNCTIONS_REFERENCE.md`
- **Har API endpoint, request/response examples**: `API_USAGE_GUIDE.md`
- **Backend folder-by-folder deep-dive**: `backend/README.md`
- **Frontend folder-by-folder deep-dive**: `frontend/README.md`
- **Seeded users/quotations ka poora detail**: `USERS.md`
- **Ye file**: sabka high-level connective-tissue + jo kuch naya hai (Custom
  Roles, Role Invitations, displayId, password reset, catalog) uska ek-jagah
  summary — jab bhi kuch naya feature bane, sabse pehle yahan update karo.
