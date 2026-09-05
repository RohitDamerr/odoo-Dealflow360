# DealFlow360 — Frontend README

Ye document frontend (`frontend/src`) ke har folder/file ka **kaam**, **connectivity** (kaun kisko import/call karta hai) aur **kyun** waisa banaya gaya hai — detail mein. Pehle **workflows** (user, role ke hisaab se, UI mein kya karta hai), phir folder-by-folder breakdown.

---

## 0. Tech stack aur run karne ka tareeka

- **React 19** + **Vite** (`vite.config.js` — sirf `@vitejs/plugin-react`, kuch custom nahi)
- **React Router 7** (client-side routing, `App.jsx` mein saari routes)
- **Axios** (`api/client.js` — ek hi shared instance, interceptors ke saath)
- Export: **jsPDF** + **jspdf-autotable** (PDF), **ExcelJS** (XLSX) — dono **client-side** (`utils/export.js`)
- `.env`: `VITE_API_BASE_URL` (default `http://localhost:5000/api`)

```
npm install
npm run dev       # Vite dev server, default port 5173
npm run build     # production build
npm run lint      # eslint .
```

---

## 1. Core Workflows (UI se dekha hua)

### 1.1 Auth workflow — kaun kaunse page pe jaata hai

```
"/" (koi bhi protected route) → ProtectedRoute → AuthContext.user null hai?
    → nahi → "/login" pe bhej do (jahan se aaye the wahi state mein save, taaki login ke baad wapas wahin jaaye)

"/login" → Login.jsx → email+password (+ optional role — sirf ek client-side
           sanity-check, "main admin console mein login karna chahta tha")
           → AuthContext.login() → AuthApi.login() → tokenStore.set() → AuthApi.me() → user set

"/register" → Register.jsx → sirf naam/email/password (role field HAI HI NAHI —
              signup hamesha "pending" role banata hai backend mein)
              → account create hote hi navigate("/") → App.jsx's Home() dekhta hai
              user.role === "pending" → "Almost there" waiting screen dikhata hai
              (Dashboard try nahi karta, warna har protected API call 403 deti)

"/portal/verify?token=..." → PortalVerify.jsx → ek hi baar loginWithPortalToken()
              call karta hai (StrictMode double-invoke se bachne ke liye useRef guard)
```

### 1.2 Internal user ka main workflow (rep/manager/finance/admin)

```
Login → Home() → role !== customer_portal → <Dashboard/> (apni/pipeline-wide reports)

Sales Rep:
  QuotationCreate.jsx (naya banao) → QuotationsList.jsx (kanban board, status columns)
  → click karo quick-peek Modal khulta hai → "Open full details" → QuotationDetail.jsx
  → yahan se "Submit for approval" (draft mein), messages thread padh/likh sakta hai

Sales Manager / Finance Ops:
  ApprovalsList.jsx (apni level ki pending queue) → Approve/Reject/Return (reason ke saath)
  → click customer name → QuotationDetail.jsx (poora context dekhne ke liye)

Admin:
  UsersList.jsx — pending signups ki queue (role assign karo) + (agar admin) poori user directory
  ProductsList/PricelistsList/WarehousesList/UpsellRulesList/DiscountTiersConfig — sab config screens

Sab (jinke paas permission hai):
  FulfillmentList.jsx → FulfillmentDetail.jsx (accept suggested split / manual override)
  DealHealthList.jsx (scan/nudge/escalate/resolve)
  AuditLogList.jsx (audit-log:read wale roles)
```

### 1.3 Customer Portal workflow (bilkul alag route-tree, `/portal/*`)

```
PortalQuotationsList.jsx (sirf apni quotations, status filter, PDF/Excel export
  — ye client-side hai, already-fetched rows se, koi internal reports endpoint nahi)
  → click → PortalQuotationDetail.jsx
     → full line detail dekh sakta hai
     → agar status approved/sent/negotiation hai ("negotiable"):
         - comment bhej sakta hai (free text)
         - "counter a discount" form (specific line + naya % + comment)
         - "Confirm final terms" button
     → reject action hai hi nahi (na confirm karna hi decline ke barabar hai)
```

---

## 2. Folder-by-folder, file-by-file

### `src/main.jsx` — real entry point
`createRoot().render(<StrictMode><App/></StrictMode>)` — bas itna hi. `index.css` yahin import hoti hai (global styles).

### `src/App.jsx` — poora route tree + role-based redirect logic
- `AuthProvider` sabse bahar wrap karta hai (poori app ko `useAuth()` milta hai)
- `Home()` function: `user.role === pending` → waiting screen; `=== customer_portal` → `/portal/quotations` pe redirect; warna `<Dashboard/>`
- Har route `<ProtectedRoute roles={[...]}>` mein wrapped hai — `roles` prop se pata chalta hai kaun-kaunsi roles wo specific page dekh sakti hain (backend ke `permissions.js` ka **mirror**, par ye sirf UX ke liye hai — asli security backend mein hai)
- Public routes (`/login`, `/register`, `/portal/verify`) `ProtectedRoute` ke bahar hain

### `src/components/ProtectedRoute.jsx`
`useAuth()` se `user`/`loading` leta hai. Loading ho toh spinner, `user` na ho toh `/login` pe redirect (`state.from` save karke, taaki login ke baad wahin wapas jaaye), `roles` diya ho aur match na kare toh `/` pe. **Client-side gate hai, security boundary nahi** — backend hamesha khud dobara check karta hai.

### `src/context/AuthContext.jsx` — poori app ka auth state
- `user`, `loading` state + `login`/`signup`/`logout`/`loginWithPortalToken`/`refreshMe` functions, `AuthApi` (`api/auth.api.js`) ko call karte hain
- Mount pe: agar `tokenStore` mein pehle se access token hai, `AuthApi.me()` call karke real profile fetch karta hai (JWT ke decoded claims kabhi trust nahi karte, `/auth/me` hi source of truth hai)
- `useAuth()` hook — koi bhi component isse `user`/`login`/etc nikalta hai

### `src/hooks/useAsync.js` — poori app ka "fetch on mount" pattern
Ek hi hook — `{data, error, loading, refetch, setData}` return karta hai. Har list/detail page isi ko `useAsync(() => SomeApi.someMethod(), [deps])` se use karta hai. Isliye har page mein alag-alag loading/error boilerplate nahi likhna padta.

### `src/constants/roles.js` — backend ke Prisma `Role` enum ka frontend mirror
`ROLES` object, `INTERNAL_ROLES`, `ALL_ROLES` (login role-picker ke liye), `ROLE_ASSIGNMENT_MATRIX` (UsersList.jsx ke assign-role dropdown ko filter karne ke liye — backend ka `ROLE_ASSIGNMENT_MATRIX` yahi mirror karta hai), `ROLE_LABELS` (display strings). **Backend se automatically sync nahi hota** — hath se maintain hota hai (frontend Prisma client import nahi kar sakta).

### `src/layouts/`
| File | Kaam |
|---|---|
| `navConfig.js` | `NAV_LINKS` — ek entry per top-nav link, `roles` array jo dikhata hai kaun-kaunsi roles wo link dekhein |
| `AppLayout.jsx` | Top bar (brand, nav links jo `navConfig.js` se `user.role` ke against filter hote hain, user name/role badge, logout) + `<Outlet/>` (nested route render hoti hai) |

### `src/api/` — backend se baat karne ki HAR jagah, ek file per module

Har file same shape follow karti hai: `api` (shared axios instance, `client.js` se) import karo, methods export karo jo `api.get/post/patch/put/delete` call karte hain aur `data.data.<key>` unwrap karke return karte hain.

| File | Backend module jo hit hota hai |
|---|---|
| `client.js` | **Sabki neeche ki layer** — axios instance, `tokenStore` (localStorage-backed access+refresh token), request interceptor (Bearer header attach), response interceptor (401 pe auto-refresh — ek hi in-flight refresh sab parallel-failed requests ke liye share hota hai) |
| `auth.api.js` | `/auth/*` — signup/login/me/logout/verifyPortalLink |
| `users.api.js` | `/users/*` — list/listPending/assignRole |
| `quotations.api.js` | `/quotations/*` |
| `approvals.api.js` | `/approvals/*` |
| `portal.api.js` | `/portal/quotations/*` |
| `dashboard.api.js` | `/dashboard/reports*` — **yahi hai jahan PDF/Excel export ke liye `downloadViaBlob()` hai** (blob response, JSON-error-disguised-as-file guard) |
| `customers.api.js`, `products.api.js`, `pricelists.api.js`, `warehouses.api.js`, `upsellRules.api.js`, `discountTiers.api.js`, `fulfillment.api.js`, `dealHealth.api.js`, `auditLog.api.js` | apne-apne backend module — sab thin wrappers |

### `src/utils/export.js` — client-side PDF/Excel generation
`exportRowsToPdf`/`exportRowsToXlsx({title, columns, rows, filename})` — **koi network call nahi**, browser mein hi `jsPDF`/`ExcelJS` se file banate hain jo already-fetched `rows` (screen pe dikh rahi data) se. `columns` wahi definition on-screen table bhi use karta hai — jo dikh raha hai wahi export hota hai, kabhi alag/drifting copy nahi. Ye `dashboard.api.js`'s `exportPdf`/`exportXlsx` (jo internal `/dashboard/reports/export.*` HIT karte hain, real backend call) se **bilkul alag** hai — dono jagah "PDF/Excel" button dikhta hai par mechanism poori tarah different.

### `src/components/Ui.jsx` — chhote shared presentational pieces
`ErrorAlert`, `SuccessAlert`, `StatusPill`, `Loading`, `EmptyState`, `Modal`/`ModalRow` (quick-peek popup), `RecordCard` (card-view ka generic layout), `ViewToggle` (table/card switch), `ExportButtons` (PDF/Excel button pair, `utils/export.js` ko call karta hai). **Koi bhi page** inhi ko reuse karta hai — koi component library nahi hai, bas repeated patterns ek jagah factor kiye gaye hain.

### `src/pages/` — har route ka actual screen

| Page | Route | Kya karta hai / kisse connect hai |
|---|---|---|
| `Dashboard.jsx` | `/` | `DashboardApi.reports()` — `scopedToSelf` field se label decide karta hai (backend-driven, khud role check nahi karta), PDF/Excel export **real backend call** se |
| `auth/Login.jsx` | `/login` | email/password + optional role dropdown → `AuthContext.login()` |
| `auth/Register.jsx` | `/register` | sirf naam/email/password → `AuthContext.signup()` |
| `auth/PortalVerify.jsx` | `/portal/verify` | query param se token leta hai → `loginWithPortalToken()` |
| `quotations/QuotationsList.jsx` | `/quotations` | Kanban board (7 status columns) + table view toggle + search + quick-peek modal |
| `quotations/QuotationCreate.jsx` | `/quotations/new` | Customer + multi-line form → `QuotationsApi.create()` |
| `quotations/QuotationDetail.jsx` | `/quotations/:id` | Lines table, submit button (draft mein), messages thread, upsell suggestions |
| `approvals/ApprovalsList.jsx` | `/approvals` | Status filter, `canActOn()` (client-side mirror of backend's manager/finance level-match), approve/reject-with-reason |
| `fulfillment/FulfillmentList.jsx` | `/fulfillment` | Saari splits ki flat list |
| `fulfillment/FulfillmentDetail.jsx` | `/fulfillment/:quotationId` | Persisted split YA suggestion preview + "Accept" (admin/finance_ops) |
| `dealHealth/DealHealthList.jsx` | `/deal-health` | Scan trigger + nudge/escalate/resolve |
| `customers/CustomersList.jsx` | `/customers` | List + (admin) create + portal-invite button |
| `products/ProductsList.jsx` | `/products` | List + (admin) create form |
| `pricelists/PricelistsList.jsx` | `/pricelists` | List + upsert form + delete |
| `discountTiers/DiscountTiersConfig.jsx` | `/discount-tiers` | Tier/category ceilings + threshold form — risk-score engine ka config |
| `warehouses/WarehousesList.jsx` | `/warehouses` | Warehouse list, expand-to-manage-stock (admin ke liye edit form, baaki sirf table) |
| `upsellRules/UpsellRulesList.jsx` | `/upsell-rules` | Rule list + create + delete |
| `users/UsersList.jsx` | `/users` | Pending-assignment queue (role dropdown, `ROLE_ASSIGNMENT_MATRIX` se filtered) + (admin) poori directory |
| `auditLog/AuditLogList.jsx` | `/audit-log` | Entity-type filter |
| `portal/PortalQuotationsList.jsx` | `/portal/quotations` | Status filter + client-side export |
| `portal/PortalQuotationDetail.jsx` | `/portal/quotations/:id` | Lines, negotiable-status-gated actions (comment/counter/confirm) |

**Har list page ka common pattern**: `useAsync()` se data fetch, `useState` se view (table/card) toggle, `ViewToggle` + `ExportButtons` header mein, admin/role-check se conditional create-form, `EmptyState`/`Loading`/`ErrorAlert` states — ye pattern itni baar dohraya gaya hai ki naya list page banana matlab bas isi structure ko copy karna hai apne module ke liye.
