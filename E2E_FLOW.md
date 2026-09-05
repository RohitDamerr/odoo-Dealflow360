# DealFlow360 — End-to-End Flow (Role → Action → API)

Har role kya kar sakta hai, aur har action ke peeche **exact API call** kaunsi
hai — is doc mein sab ek jagah hai. Frontend page-by-page bhi map kiya hai neeche.

Base URL: `http://localhost:5000/api` (backend) · Frontend: `http://localhost:5173`

---

## 0. Auth — sab roles ke liye common

| Step | UI | API |
|---|---|---|
| Account banao (koi bhi role, admin included) | `/register` | `POST /auth/signup` |
| Login | `/login` | `POST /auth/login` |
| Apna profile dekho (role yahin se pata chalta hai) | har page load pe (background) | `GET /auth/me` |
| Access token expire ho jaye (15 min) | automatic, transparent | `POST /auth/refresh` (axios interceptor khud retry karta hai) |
| Logout | topbar "Log out" | `POST /auth/logout` |

**Zaroori baat**: signup ke time role choose karte ho (permanent hota hai us account ke liye), login ke time role poochta hi nahi — jo bhi email/password sahi ho, uska DB wala role hi JWT mein jaata hai. `GET /auth/me` hi role dikhata hai (login response mein nahi).

---

## 1. Sales Rep — quotations banata hai, discount deta hai, negotiate karta hai

| # | Action | UI Page | API |
|---|---|---|---|
| 1 | Login | `/login` | `POST /auth/login` |
| 2 | Apna dashboard dekho (apni hi quotations ka data) | `/` (Dashboard) | `GET /dashboard/reports` |
| 3 | Customer select karne ke liye list dekho | `/quotations/new` | `GET /customers` |
| 4 | Product select karne ke liye catalog dekho | `/quotations/new` | `GET /products` |
| 5 | Discount ka risk live check karo (optional, save nahi hota) | (inline, form ke andar) | `GET /quotations/discount-check` |
| 6 | Quotation banao (lines ke saath) | `/quotations/new` → Create | `POST /quotations` |
| 7 | Apni saari quotations dekho (kanban board) | `/quotations` | `GET /quotations` |
| 8 | Ek quotation kholo | `/quotations/:id` | `GET /quotations/:id` |
| 9 | Upsell suggestions dekho | (same page) | `GET /quotations/:id/upsell-suggestions` |
| 10 | Customer ke negotiation messages dekho + reply do | (same page) | `GET /quotations/:id/messages`, `POST /quotations/:id/messages` |
| 11 | Draft lines edit karo (submit se pehle) | (same page) | `PATCH /quotations/:id/lines` |
| 12 | Submit for approval (risk score compute hota hai yahin) | (same page) → "Submit for approval" | `POST /quotations/:id/submit` |
| 13 | Apni quotations ka fulfillment status dekho (read-only) | `/fulfillment` | `GET /fulfillment` |

**RBAC note**: sales_rep ki `GET /quotations`, `/fulfillment`, `/dashboard/reports` sab **apne hi data tak** scoped hain (backend force karta hai, query se override nahi ho sakta).

---

## 2. Sales Manager — approve karta hai, discount tiers configure karta hai, deal health monitor karta hai

| # | Action | UI Page | API |
|---|---|---|---|
| 1 | Login | `/login` | `POST /auth/login` |
| 2 | Team-wide dashboard dekho (sab reps ka data) | `/` | `GET /dashboard/reports` |
| 3 | Pending approvals dekho (manager-level wali) | `/approvals` | `GET /approvals?status=pending` |
| 4 | Approve karo | (same page) → "Approve" | `POST /approvals/:id/approve` |
| 5 | Reject / return-for-revision karo (reason ke saath) | (same page) | `POST /approvals/:id/reject` / `POST /approvals/:id/return` |
| 6 | Discount tiers + finance-escalation-threshold configure karo | `/discount-tiers` | `GET /discount-tiers/config`, `PUT /discount-tiers/config` |
| 7 | At-risk deals scan karo | `/deal-health` → "Run scan" | `POST /deal-health/scan` |
| 8 | Alerts dekho, nudge/escalate/resolve karo | `/deal-health` | `GET /deal-health/alerts`, `POST /deal-health/alerts/:id/{nudge,escalate,resolve}` |
| 9 | Audit trail dekho | `/audit-log` | `GET /audit-log` |

**RBAC note**: manager sirf **manager-level** pending approval pe hi Approve/Reject buttons dekhta hai — finance-level wali usi list mein dikhti hain (read-only), act nahi kar sakta (backend fine-grained check).

---

## 3. Finance / Ops — high-risk approvals, warehouse fulfillment

| # | Action | UI Page | API |
|---|---|---|---|
| 1 | Login | `/login` | `POST /auth/login` |
| 2 | Finance-level pending approvals dekho + act karo | `/approvals` | `GET /approvals`, `POST /approvals/:id/approve` (ya reject/return) |
| 3 | Warehouses + stock dekho | `/warehouses` | `GET /warehouses`, `GET /warehouses/:id/stock` |
| 4 | Ek approved quotation ka suggested fulfillment split dekho | `/fulfillment/:quotationId` | `GET /fulfillment/:quotationId/suggestion` |
| 5 | Suggestion accept karo (stock reserve hota hai) | (same page) → "Accept suggested split" | `POST /fulfillment/:quotationId/accept` |
| 6 | Manual override karo (agar suggestion sahi nahi lagi) | — | `POST /fulfillment/:quotationId/override` |
| 7 | Deal health + audit log dekho | `/deal-health`, `/audit-log` | same as Sales Manager (§2.7–2.9) |

---

## 4. Admin — sab kuch, plus backend setup

Admin ke paas har role ka access hai (explicitly listed in `config/permissions.js`
ke har real permission array mein) — upar wale sab flows admin bhi kar sakta hai, plus:

| # | Action | UI Page | API |
|---|---|---|---|
| 1 | Product catalog manage karo | `/products` | `POST /products`, `PATCH /products/:id`, `DELETE /products/:id` |
| 2 | Price lists (tier-wise adjustment) manage karo | `/pricelists` | `PUT /pricelists`, `DELETE /pricelists/:id` |
| 3 | Warehouses banao/edit karo + stock set karo | `/warehouses` | `POST /warehouses`, `PATCH /warehouses/:id`, `PUT /warehouses/:id/stock` |
| 4 | Customers banao/edit karo | `/customers` | `POST /customers`, `PATCH /customers/:id` |
| 5 | Customer ko portal access invite karo (magic link) | `/customers` → "Portal invite" | `POST /customers/:id/portal-invite` |
| 6 | Upsell rules configure karo | `/upsell-rules` | `POST /upsell-rules`, `DELETE /upsell-rules/:id` |
| 7 | Sab users dekho | `/users` | `GET /users` |
| 8 | Platform-wide (unscoped) reporting + export | `/` (Dashboard) | `GET /dashboard/reports`, `GET /dashboard/reports/export.pdf`, `.../export.xlsx` |
| 9 | Kisi bhi role ka user seedha register karo (khud us role se login ho jaata hai) | `/register` (khud admin bhi yahi use karta hai) | `POST /auth/signup` |
| 10 | Ek existing admin doosra admin bana sake (logged-in rehte hue) | — | `POST /auth/register` (admin-authenticated) |

---

## 5. Customer (Portal User) — sirf apna data, koi internal route touch nahi karta

| # | Action | UI Page | API |
|---|---|---|---|
| 1 | Account banao (customer role choose karke — Customer record khud resolve/create ho jaata hai) | `/register` | `POST /auth/signup` |
| 2 | Login (baaki roles jaisa hi — email+password) | `/login` | `POST /auth/login` |
| 3 | Apni saari quotations dekho (status filter ke saath) | `/portal/quotations` | `GET /portal/quotations` |
| 4 | Ek quotation kholo (lines, price, discount) | `/portal/quotations/:id` | `GET /portal/quotations/:id` |
| 5 | Line-level sawal/comment karo | (same page) | `GET /portal/quotations/:id/messages`, `POST /portal/quotations/:id/comment` |
| 6 | Discount counter karo (bargaining) | (same page) | `POST /portal/quotations/:id/counter-discount` |
| 7 | Final terms confirm karo (one click — risk dobara check hota hai, agar high ho toh phirse approval mein chala jaata hai) | (same page) → "Confirm final terms" | `POST /portal/quotations/:id/confirm` |

**RBAC note**: `CustomerScopeGuard` har request pe `req.user.customerId` se forcibly scope karta hai — koi bhi `{id}` bhejo, apni khud ki quotation ke alawa kuch dikhega hi nahi. Internal `/quotations/*` routes customer_portal ko bilkul accessible nahi (403).

---

## 6. Ek quotation ki poori lifecycle — sab roles milke

Ye dikhata hai ki ek hi quotation, apne safar mein, **kis role se kis API se guzarta hai**:

```
1. sales_rep    → POST /quotations                         (draft banta hai)
2. sales_rep    → PATCH /quotations/:id/lines               (lines edit, draft rehte hue)
3. sales_rep    → POST /quotations/:id/submit                (risk score compute; agar overage hai toh...)
4. sales_manager → POST /approvals/:id/approve               (manager-level clear)
5. finance_ops   → POST /approvals/:id/approve               (agar risk high tha, finance-level bhi)
   [ab quotation "approved" hai]
6. finance_ops  → POST /fulfillment/:quotationId/accept       (stock reserve, split persist)
7. customer     → POST /portal/quotations/:id/comment         (sawal poochta hai)
   customer     → POST /portal/quotations/:id/counter-discount (discount maangta hai — status "negotiation")
8. sales_rep    → POST /quotations/:id/messages                (reply deta hai, same thread mein)
9. customer     → POST /portal/quotations/:id/confirm          (final confirm — status "confirmed" ya wapas approval mein)
```

Har step audit_logs table mein record hota hai (`GET /audit-log` se admin/manager/finance dekh sakte hain).

---

## 7. Frontend page → API quick reference

| Page | Primary API(s) |
|---|---|
| `/login`, `/register` | `POST /auth/login`, `POST /auth/signup` |
| `/` (Dashboard) | `GET /dashboard/reports`, `.../export.pdf`, `.../export.xlsx` |
| `/quotations` (kanban/table) | `GET /quotations` |
| `/quotations/new` | `GET /customers`, `GET /products`, `POST /quotations` |
| `/quotations/:id` | `GET /quotations/:id`, `.../messages`, `.../upsell-suggestions`, `POST .../submit`, `POST .../messages` |
| `/approvals` | `GET /approvals`, `POST /approvals/:id/{approve,reject,return}` |
| `/fulfillment`, `/fulfillment/:id` | `GET /fulfillment`, `.../suggestion`, `POST .../accept`, `POST .../override` |
| `/deal-health` | `GET /deal-health/alerts`, `POST /deal-health/scan`, `.../{nudge,escalate,resolve}` |
| `/customers` | `GET/POST/PATCH /customers`, `POST /customers/:id/portal-invite` |
| `/products` | `GET/POST/PATCH/DELETE /products` |
| `/pricelists` | `GET /pricelists`, `PUT /pricelists`, `DELETE /pricelists/:id` |
| `/discount-tiers` | `GET/PUT /discount-tiers/config` |
| `/warehouses` | `GET/POST/PATCH /warehouses`, `GET/PUT .../stock` |
| `/upsell-rules` | `GET/POST/DELETE /upsell-rules` |
| `/users` | `GET /users` |
| `/audit-log` | `GET /audit-log` |
| `/portal/quotations`, `/portal/quotations/:id` | `GET /portal/quotations`, `.../:id`, `.../messages`, `POST .../{comment,counter-discount,confirm}` |

Poora role → permission mapping `backend/src/config/permissions.js` mein hai (single source of truth); is doc ka focus hai **"UI pe click karne se konsi API chalti hai"**, RBAC ka detail `RBAC.md` mein hai.
