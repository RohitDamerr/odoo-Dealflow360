# DealFlow360 — Seeded Users & Roles

Ye `backend/src/seed.js` (`npm run seed`) se seed hone wale saare users hain — sabka password same hai (`password123`), sirf role/email alag hain. Login karke turant test kar sakte ho.

## Login credentials

| Role | Name | Email | Password | Login page |
|---|---|---|---|---|
| **Admin** | Admin | `admin@dealflow360.com` | `password123` | `/login` (internal) |
| **Sales Rep** | Sales Rep | `rep@dealflow360.com` | `password123` | `/login` (internal) |
| **Sales Manager** | Sales Manager | `manager@dealflow360.com` | `password123` | `/login` (internal) |
| **Finance / Ops** | Finance Ops | `finance@dealflow360.com` | `password123` | `/login` (internal) |
| **Customer Portal** | Acme Portal User | `portal@acme.example.com` | `password123` | `/login` (customer portal) |

**Login pe optional "Role" dropdown** — ye koi security check nahi hai, sirf ek client-side sanity-check ("main isi console mein login karna chahta tha"). Khaali chhod do to bhi chalega — account ka asli role hamesha DB se aata hai.

## Is har role ka access kya hai (short version)

| Role | Kya kar sakta hai |
|---|---|
| **admin** | Poora platform — catalog/config/users/customers full CRUD, sab kuch unscoped read (quotations/approvals/fulfillment/reports/audit-log), par khud approve/reject **nahi** kar sakta (`admin-note` hi de sakta hai — dekho `backend/README.md`'s §1.3) |
| **sales_rep** | Apni quotations banata/submit karta hai, apna hi data dekhta hai (reports bhi khud tak scoped) |
| **sales_manager** | Manager-level approvals, discount-tiers config, review ke dauraan line-discount adjust kar sakta hai, sirf `sales_rep` role assign kar sakta hai naye/pending user ko |
| **finance_ops** | Finance-level approvals (sirf manager-approval ke baad), warehouse/stock full CRUD, fulfillment accept+override, reports full unscoped, audit-log read — user-management nahi (sirf `customer_portal` role de sakta hai kisi pending user ko) |
| **customer_portal** | Sirf apni quotations (draft kabhi nahi dikhti), negotiate (comment/counter-discount/confirm) — koi internal route access nahi |

## Customer jiske saath portal user linked hai

- **Customer**: Acme Corp (`acme@example.com`, tier: **gold**)
- Portal user (`portal@acme.example.com`) isi customer se linked hai — Magic-link chahiye ho toh **customer ka email** (`acme@example.com`) use karo, portal-user ka email nahi (dono alag hain seed data mein) — `POST /auth/portal/request-link`.

## Seed hone wali quotations (Acme Corp ke liye) — testing ke liye already alag stages pe

| # | Lines | Risk | Status | Kyun useful hai testing ke liye |
|---|---|---|---|---|
| Q1 | Wireless Mouse ×3, 0% discount | none | `draft` | "Submit" manually try karne ke liye — portal se bilkul invisible hai (draft) |
| Q2 | Laptop Pro 14 ×1 @ 20% off | medium (score 5) | `pending_approval` (manager pending) | `sales_manager` login se Approvals page test karo |
| Q3 | Laptop Pro 14 ×2 @ 30% off | high (score 15) | `pending_approval` (manager already approved, **finance pending**) | `finance_ops` login se Approvals page test karo |
| Q4 | Laptop Pro 14 ×1 @5% + Mouse ×2 | none | `approved` + fulfilled + ek negotiation comment/counter-discount already hui | Portal negotiation aur Fulfillment page test karne ke liye |

## Naya test user banane ka tareeka

1. `/register` se koi bhi signup kare — account **hamesha `pending` role** ke saath banta hai (koi role choice nahi hai signup pe).
2. Admin (ya sales_manager/finance_ops/sales_rep, apni allowed target roles ke liye) `Users` page se us pending user ko real role assign kare.
3. `customer_portal` role assign karne pe backend khud customer record resolve/create kar deta hai (email se match) — customerId manually dena nahi padta.

Poora role-assignment matrix (`backend/README.md`'s §1.2 mein detail): `admin` → koi bhi role de sakta; `sales_manager` → `sales_rep`/`customer_portal`; `finance_ops`/`sales_rep` → sirf `customer_portal`.

## Re-seed karna ho

```bash
cd backend
npm run seed
```
Idempotent hai — dobara chalane se duplicate nahi banta (email/name se upsert), sirf jo missing hai wahi add karta hai.
