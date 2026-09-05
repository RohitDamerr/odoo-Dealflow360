# DealFlow360 Frontend — File & Function Reference

`FUNCTIONS_REFERENCE.md` backend ka poora file-by-file breakdown hai — ye usi
tarah **frontend** ke liye hai. Dono mila ke poore project (`backend/` +
`frontend/`) ka 100% coverage hai — do alag files isliye rakhi hain taaki
backend wali (already 600+ lines, actively maintained) duplicate/drift na ho.

Stack: React 19 + Vite, plain CSS (`index.css`, Tailwind nahi hai),
`react-router-dom` v6+, `axios`, `jspdf`/`jspdf-autotable` + `exceljs` (client-side
export). Koi state-management library nahi — `useState`/`useContext` hi kaafi hai
is scope ke liye. Folder order: `api/` → `components/` → `constants/` →
`context/` → `hooks/` → `layouts/` → `pages/` (alphabetical) → `utils/` →
`App.jsx`/`main.jsx`/`index.css`.

---

## api/

Har file ek backend module ka thin wrapper hai — controller jo bhi
`{success, data, message}` deta hai, ye usme se seedha `data` (ya uske andar ka
kaam ka hissa) nikaal ke return karta hai, taaki pages ko har jagah
`.data.data.xyz` na likhna pade.

### `api/client.js`
Poori app ka ek hi axios instance, sabse zaroori file — pure JWT/Bearer auth
(koi cookie nahi).
- `tokenStore` — `localStorage` mein `accessToken`/`refreshToken` rakhta hai (`getAccess`, `getRefresh`, `set`, `clear`)
- Request interceptor — har request pe `Authorization: Bearer <accessToken>` header lagata hai (agar token hai)
- Response interceptor — koi bhi request `401` de (aur wo `/auth/login` ya `/auth/refresh` khud na ho) toh **ek hi baar** `POST /auth/refresh` try karta hai (naya token le ke original request retry karta hai); ek saath multiple 401 aayein toh sab ek hi refresh-in-flight ka wait karte hain (`refreshPromise` shared hai) — refresh khud fail ho toh `tokenStore.clear()` + `/login` pe redirect

### `api/auth.api.js`
- `signup({name, email, password, role})` — `POST /auth/signup`, token save karta hai, `user` return karta hai
- `login({email, password, role})` — `POST /auth/login`, token save karta hai (response mein `user` nahi hota, backend jaan-boojhkar nahi deta)
- `me()` — `GET /auth/me`
- `logout()` — `POST /auth/logout` (refreshToken bhejta hai agar hai), phir bhi local token clear kar deta hai chahe request fail ho jaaye
- `verifyPortalLink(token)` — `GET /auth/portal/verify`, token save karta hai, `user` return karta hai

### `api/products.api.js`, `api/customers.api.js`, `api/warehouses.api.js`, `api/pricelists.api.js`, `api/upsellRules.api.js`, `api/discountTiers.api.js`, `api/dealHealth.api.js`, `api/auditLog.api.js`, `api/users.api.js`
Sab same shape — `list()`/`getOne()`/`create()`/`update()`/`remove()` jo bhi us module ke actual routes support karte hain. Koi business logic nahi, sirf HTTP call + response unwrap.
- `customers.api.js` mein `invitePortal(id)` bhi hai — `POST /customers/:id/portal-invite`
- `warehouses.api.js` mein `listStock`/`upsertStock` bhi hain (stock sub-resource)
- `users.api.js` mein sirf `list()` hai — `create` hataya gaya (account banana ab sirf open signup se hota hai, admin-only duplicate form nahi chahiye)

### `api/quotations.api.js`
- `list`, `getOne`, `create`, `replaceLines`, `discountCheck`
- `submit(id)` — `{quotation, requiresApproval, approvalLevels}` poora return karta hai (caller ko pata chalna chahiye approval chahiye tha ya nahi)
- `upsellSuggestions(id)`, `messages(id)`, `postMessage(id, payload)`

### `api/approvals.api.js`
- `list`, `getOne`, `approve(id, reason?)`, `reject(id, reason)`, `returnForRevision(id, reason)`

### `api/fulfillment.api.js`
- `list`, `detail(quotationId)`, `suggestion(quotationId)`, `accept(quotationId)`, `override(quotationId, lines)`

### `api/portal.api.js`
Customer-side wrapper — `listQuotations`, `getQuotation`, `messages`, `comment`, `counterDiscount`, `confirm`.

### `api/dashboard.api.js`
- `reports(params)` — `GET /dashboard/reports`
- `exportPdf`/`exportXlsx` — `downloadViaBlob()` helper use karte hain: response `responseType:"blob"` se fetch hoti hai (auth header ke liye zaroori, plain `<a href>` se cookie/token nahi bhej sakte). **Important fix**: agar response asal mein ek JSON error hai (permission/expired-token), `blob.type` check karke usse `.text()`/`JSON.parse()` se real error message nikaal ke throw karta hai — warna error JSON hi ek ".pdf" file ban ke silently download ho jaata (yahi bug tha, fix ho chuka hai)

---

## components/

### `components/ProtectedRoute.jsx`
Route-level access control — `useAuth()` se `user`/`loading` padhta hai.
- Loading ho toh "Loading…" dikhata hai
- User na ho toh `/login` pe redirect (jahan se aaya tha wo `location.state.from` mein save karta hai, login ke baad wapas wahin bhej sake)
- `roles` prop diya ho aur `user.role` usmein na ho toh `/` pe redirect
- Ye sirf **UX ke liye** hai (link/button na dikhna) — real security backend ka `PermissionGuard` hai, frontend check kabhi security boundary nahi hota

### `components/Ui.jsx`
Chhoti shared presentational pieces, poori app mein reuse hoti hain — koi component library nahi, bas repeated patterns ek jagah:
- `ErrorAlert`, `SuccessAlert` — `message` ho tabhi render hote hain, warna `null`
- `StatusPill` — quotation/approval/deal-health status ko colored pill mein dikhata hai (`index.css`'s `.status-pill.<status>` classes)
- `Loading`, `EmptyState` — simple placeholder text
- `Modal`, `ModalRow` — quick-peek popup (Quotations card-view se khulta hai) — overlay click ya × se close, Level-3 elevation + gold hairline top border (DESIGN.md)
- `RecordCard` — generic "card view" ka ek record: title + label/value rows ka stack — Products/Customers/Warehouses jaise simple list pages ke liye
- `ViewToggle` — Table ⇄ Card button, har list page pe same pattern
- `ExportButtons` — PDF/Excel export buttons; `utils/export.js` ke `exportRowsToPdf`/`exportRowsToXlsx` ko try/catch mein wrap karta hai, error inline dikhata hai (silent failure kabhi nahi)

---

## constants/

### `constants/roles.js`
Backend ke `prisma/schema.prisma`'s `Role` enum se **haath se sync** rakha gaya hai (frontend Prisma import nahi kar sakta cross-network).
- `ROLES` — `{admin, sales_rep, sales_manager, finance_ops, customer_portal}`
- `INTERNAL_ROLES` — customer_portal ke alawa 4
- `ALL_ROLES` — sab 5, register/login role-picker ke liye order mein
- `ROLE_LABELS` — display-friendly naam ("Finance / Ops" waghera)

---

## context/

### `context/AuthContext.jsx`
Poori app ka session state — ek hi jagah se `user`/`loading` sabko milta hai (`useAuth()` hook ke through).
- Mount hote hi: agar `localStorage` mein token hai, `GET /auth/me` call karta hai (JWT ka decoded payload kabhi trust nahi karta, hamesha fresh DB lookup) — fail ho jaye toh token clear
- `login(email, password, role?)` — login karke turant `me()` bhi call karta hai (login response mein `user` nahi hota, isliye ye extra round-trip zaroori hai)
- `signup(name, email, password, role)` — signup response mein already `user` hota hai, dobara `me()` call nahi karta
- `loginWithPortalToken(token)` — magic-link verify flow ke liye
- `logout()` — API call + local `user` state clear
- `refreshMe()` — kahin bhi manually profile refresh karna ho (abhi kisi page mein use nahi ho raha, available hai)

---

## hooks/

### `hooks/useAsync.js`
Poori app mein data-fetching ka ek hi pattern — `{data, error, loading, refetch, setData}` deta hai.
- `fn` ko `deps` array badalte hi dobara call karta hai (`useCallback` + `useEffect` internally)
- Error hamesha string mein normalize hoti hai (`err.response?.data?.message || err.message`) — pages ko khud `err.response.data.message` nikaalne ki zaroorat nahi
- `refetch()` — same query dobara chalane ke liye (create/update/delete ke baad list refresh karne ka standard tareeka)

---

## layouts/

### `layouts/AppLayout.jsx`
Har logged-in page ka shell — topbar (brand + role-filtered nav + user info + logout) + `<Outlet/>` (andar wala page).
- `NAV_LINKS` ko `user.role` se filter karta hai (`navConfig.js` se) — jo link is role ko allowed nahi, wo dikhta hi nahi
- `ROLE_LABELS[user.role]` badge dikhata hai user ke naam ke saath

### `layouts/navConfig.js`
- `NAV_LINKS` — `[{to, label, roles}]` — konsa link kis role ko dikhna chahiye, `config/permissions.js` (backend) ke roughly corresponding hai — yahan sirf **UX ke liye** hai, real access backend khud check karta hai

---

## pages/

### `pages/Dashboard.jsx`
Role-aware home — "/" route pe internal roles ke liye (customer_portal `/portal/quotations` pe redirect ho jaata hai, `App.jsx`'s `Home()` mein).
- KPI cards (olive fill + gold text, DESIGN.md style): Quotes Created, Avg Blended Risk, Top Discounted — sab `GET /dashboard/reports` se, sales_rep ke liye backend khud "apna hi data" scope karta hai
- "By status" table
- Export PDF/Excel buttons — ab properly error-handled (`handleExport` try/catch, real error message dikhata hai agar export fail ho)

### `pages/auth/Login.jsx`
Sirf email+password — koi role dropdown nahi (role select karna login ke liye galat tha, sirf register ke liye sahi hai). "DealFlow360" brand naam upar, left-to-right wipe animation ke saath (`index.css`'s `.auth-brand`).

### `pages/auth/Register.jsx`
Sab 5 roles ek hi uniform form (name/email/password/role) — `customer_portal` bhi bilkul baaki roles jaisa hi signup karta hai (password ke saath), koi special magic-link branch nahi. Backend khud customerId resolve/create kar leta hai.

### `pages/auth/PortalVerify.jsx`
Magic-link redemption landing page (`/portal/verify?token=...`) — URL se token nikaal ke `loginWithPortalToken()` call karta hai, phir `/portal/quotations` pe navigate. `useRef` se guard hai taaki React StrictMode ka double-invoke usse token do baar consume na kare (single-use token hai).

### `pages/quotations/QuotationsList.jsx`
Sabse complex page — Quotations ka **Kanban board** (7 columns, ek per status) + Table view toggle + client-side search (customer name).
- `COLUMNS` — status → label → dot-color mapping
- Card-view: click karne se **quick-peek modal** khulta hai (customer/tier/status/risk), "Open full details" se `/quotations/:id` pe jaata hai
- Table-view: row click seedha detail page pe (koi modal nahi)
- `location.state.flashMessage` — QuotationDetail se submit ke baad wapas yahan aane pe one-time success banner
- Export PDF/Excel — jo bhi filtered/visible rows hain wahi export hoti hain

### `pages/quotations/QuotationCreate.jsx`
Customer + line-items (product/qty/discount%) select karke `POST /quotations` — dynamic add/remove line rows.

### `pages/quotations/QuotationDetail.jsx`
- Lines table, risk score, status
- `canEdit` (admin/sales_rep) ho aur status `draft` ho tabhi "Submit for approval" button
- Submit success pe **`/quotations` list pe navigate** kar jaata hai (yahin rukta nahi — pehle refetch karke yahin dikhata tha, ab poora board dikhta hai)
- Negotiation thread — messages `authorRole` ke hisaab se alag style (customer = gold accent, internal = olive accent) taaki pata chale kis side se aaya; reply form sirf `canEdit` roles ko
- "← Back to Quotations" link

### `pages/approvals/ApprovalsList.jsx`
- `canActOn(role, level)` — sales_manager sirf manager-level pe, finance_ops sirf finance-level pe Approve/Reject dekhta hai (admin dono); backend bhi yahi enforce karta hai, ye sirf button hide karta hai taaki galat-level pe click karke 403 na mile
- Reject/Return ek shared reason-prompt panel kholte hain (`pop-card` spread-animation)
- Table + Card view, export

### `pages/fulfillment/FulfillmentList.jsx`, `FulfillmentDetail.jsx`
List: sab persisted splits (Table/Card + export). Detail: ek quotation ka persisted split **ya** (agar abhi fulfill nahi hua) live suggestion preview + "Accept" button (`canOverride` = admin/finance_ops). "← Back to Fulfillment" link.

### `pages/customers/CustomersList.jsx`
Create-form (admin-only) + "Portal invite" button — invite ka result ab sirf "Portal invite sent." dikhata hai, kabhi raw magic link nahi (wo live login credential hai, kisi ko bhi dikhana galat hai).

### `pages/products/ProductsList.jsx`, `pages/pricelists/PricelistsList.jsx`, `pages/warehouses/WarehousesList.jsx`, `pages/upsellRules/UpsellRulesList.jsx`
Sab same pattern: admin-only create-form (`pop-card` animation se khulta hai), Table/Card view, Export. Warehouses mein har warehouse apna alag "Manage stock" expandable section hai (stock list + admin ke liye upsert form + us stock ka apna export).

### `pages/discountTiers/DiscountTiersConfig.jsx`
Tier ceilings + category ceilings + finance-escalation-threshold — ek hi save button poore config ko update karta hai (admin/sales_manager).

### `pages/dealHealth/DealHealthList.jsx`
"Run scan" button (`POST /deal-health/scan`) + alerts list (Table/Card) — Nudge/Escalate/Resolve actions.

### `pages/auditLog/AuditLogList.jsx`
Read-only log, entityType filter, Table/Card, export.

### `pages/users/UsersList.jsx`
**Read-only** — account creation ab open self-signup se hoti hai (koi bhi role, admin included), isliye admin ke liye alag "create user" form yahan se hata diya gaya (redundant tha).

### `pages/portal/PortalQuotationsList.jsx`, `PortalQuotationDetail.jsx`
Customer-only. List: status filter + export. Detail: lines, "Confirm final terms" (single click, sirf negotiable status mein), counter-discount form, messages thread (`authorRole` se "You"/"Sales team" label). "← Back to My Quotations" link.

---

## utils/

### `utils/export.js`
Har list page ka PDF/Excel export **client-side** generate hota hai (backend route nahi banaya har module ke liye — jo data page pe already load ho chuka hai, wahi export hoti hai, koi extra API call nahi).
- `exportRowsToPdf({title, columns, rows, filename})` — `jspdf` + `jspdf-autotable`, olive-colored header row
- `exportRowsToXlsx({title, columns, rows, filename})` — `exceljs` (backend jo library use karta hai wahi, browser mein bhi) — `xlsx` (SheetJS) package **jaan-boojhkar nahi use kiya**, usmein unpatched high-severity vulnerability hai (prototype pollution + ReDoS)
- `columns`' `key` ya toh dotted-path string hai ("product.name") ya function `(row) => value` — same `columns` array table render aur export dono ke liye use hoti hai, taaki jo dikh raha hai wahi export ho, kabhi alag na ho

---

## Top level

### `App.jsx`
Saari routing yahan hai (`react-router-dom`). Public routes (`/login`, `/register`, `/portal/verify`) vs protected (`<ProtectedRoute><AppLayout/></ProtectedRoute>` ke andar sab kuch, phir per-route `roles` prop se further restrict).
- `Home()` — "/" route ke liye role-aware: customer_portal ko `/portal/quotations` pe redirect, baaki sabko `<Dashboard/>`
- `ALL_INTERNAL` — 4 internal roles ka shorthand, kai routes mein reuse hota hai

### `main.jsx`
Standard Vite/React entrypoint — `index.css` import karta hai, `<App/>` ko `#root` mein mount karta hai (StrictMode ke andar).

### `index.css`
Poori app ka design system — **koi Tailwind nahi**, hand-written CSS custom properties + classes.
- Palette DESIGN.md se exact hex values (Deep Tailored Olive primary, Antique Brass/Gold secondary, Rich Espresso tertiary, warm linen neutrals, 3 functional-semantic colors)
- Typography: Plus Jakarta Sans (headings/buttons/brand) + Inter (body/tables), Google Fonts se load (`index.html`)
- Elevation: DESIGN.md ka Level 1/2/3 ambient-shadow system (glassmorphism/neomorphism **nahi** hai — wo ek pehla iteration tha, is DESIGN.md spec ke aane ke baad replace ho gaya)
- Animations: `cardEnter`/`fieldEnter` (auth card + fields staggered fade-in), `bgDrift` (login/register background), `spreadOpen`/`.pop-card` (inline create-forms), `brandWipe` (DealFlow360 left-to-right reveal), `modalFadeIn`/`modalPanelIn` (quick-peek modal) — sab `prefers-reduced-motion` respect karte hain
- Kanban board (`.kanban-*`), generic record cards (`.record-*`), status pills, message bubbles (customer vs internal accent) — sab yahin defined hain

---

## Ek quick "kaunsi file dekhun" cheat-sheet

| Kaam karna hai | Dekho |
|---|---|
| Naya API call add karna hai | `api/<module>.api.js` (ya naya file, same pattern) |
| Naya role/permission-based UI hide/show karna hai | us page mein `useAuth()` se `user.role` check, `ROLES` constant use karo |
| Naya list page banana hai (table+card+export) | `RecordCard`/`ViewToggle`/`ExportButtons` (Ui.jsx) + `useAsync` reuse karo, kisi existing simple list page (jaise ProductsList.jsx) ko copy karo |
| Naya nav link add karna hai | `layouts/navConfig.js` mein entry + `App.jsx` mein route |
| Color/font/spacing badalna hai | `index.css`'s `:root` variables |
| Login/signup/token logic badalna hai | `api/auth.api.js` + `context/AuthContext.jsx` + `api/client.js` |
