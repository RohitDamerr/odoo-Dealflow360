# DealFlow360 Backend — Overview (Schema + APIs + Validation + Logs + Optimization)

Ye doc `FUNCTIONS_REFERENCE.md` se alag hai — wo file-by-file/function-by-function
hai, ye doc **poora system kaise jud'a hai** samjhata hai: schema ka connection
map, har API ka validation, kaunse logs kab bante hain, kya optimize kiya hai
aur kahan, aur ek real request end-to-end kaise poore system se guzarti hai.

---

## 1. Ab tak kitna bana hai (quick status)

| # | Module | Status |
|---|---|---|
| 1 | Foundation (RBAC + Auth — pure JWT, no cookies) | ✅ Done |
| 2 | Catalog + Discount Config | ✅ Done |
| 3 | Quotation + Risk Score | ✅ Done |
| 4 | Approval Routing | ✅ Done |
| 5 | Fulfillment Split | ✅ Done |
| 6 | Portal Negotiation (magic-link) | ✅ Done |
| 7 | Deal Health + Reporting/Dashboard | ✅ Done |
| 8 | Upsell Rules | ✅ Done |
| 9 | Audit Log (read API) | ✅ Done |
| 10 | Billing / Subscriptions | ❌ Baaki (out of scope — never started) |

Sab kuch **real PostgreSQL DB ke against e2e tested** hai — koi mocking nahi,
har feature actual HTTP requests se verify kiya gaya hai.

---

## 2. Schema — sab tables aur unke connections

### 2.1 Har table kis liye hai (ek line mein)

| Table | Kis liye |
|---|---|
| `customers` | Har customer (jo quotation le raha hai) — naam, email, tier (bronze/silver/gold) |
| `users` | Internal staff (admin/sales_rep/sales_manager/finance_ops) + portal customers, ek hi table mein role se differentiate |
| `products` | Catalog ka har item — naam, category, price, subscription hai ya nahi |
| `product_variants` | Ek product ke variations (Color: Blue/Black, RAM: 4GB/8GB) |
| `price_lists` | Ek product ka price kisi specific tier+currency ke liye adjust (discount/fixed) |
| `discount_config` | **Singleton** (ek hi row) — tier ceilings + category ceilings (blended risk score ka input) |
| `approval_chain_rule` | **Singleton** (ek hi row) — kitna score aane pe Finance tak escalate karna hai |
| `quotations` | Har quotation/order — status, kis customer ka, kis rep ka, blended risk score |
| `quotation_lines` | Ek quotation ke andar har product-line (qty, price, discount) |
| `approval_requests` | Ek quotation ka approval step (manager/finance), pending/approved/rejected/returned |
| `warehouses` | Har warehouse — naam + shipping cost weight (split algorithm ke liye) |
| `stock_items` | Ek warehouse mein ek product ka stock (kitna hai, kitna reserved hai) |
| `fulfillment_splits` | Ek quotation-line ka kis warehouse se kitna fulfill hua (ya backorder) |
| `audit_logs` | Har important action ka trail — kisne, kya, kab, kyun |
| `refresh_tokens` | Har issued refresh token ka hash (sha256), expiresAt, revoked flag — access-token renewal ke liye |
| `magic_link_tokens` | Portal login ka one-time hashed token, customer se linked, 15 min TTL, single-use |
| `deal_health_alerts` | Ek at-risk quotation ka alert — type/status/nudge history |
| `upsell_rules` | Ek source-product → suggested-product pairing, promoted flag + co-purchase weight |

### 2.2 Connections (relationships) — simple bhasha mein

```
Customer ──< User            (ek customer ka apna portal-login user ho sakta hai)
Customer ──< Quotation       (customer quotations place karta hai)
User     ──< Quotation       (rep quotations banata hai — "quotationsAsRep")
User     ──< ApprovalRequest (kisne approve/reject/return kiya — "approvalActions")

Product  ──< ProductVariant
Product  ──< PriceList
Product  ──< QuotationLine   (line kis product ki hai)
Product  ──< StockItem       (product ka stock kis-kis warehouse mein hai)

Quotation ──< QuotationLine
Quotation ──< ApprovalRequest
Quotation ──< FulfillmentSplit
QuotationLine ──< FulfillmentSplit   (ek line ka split multiple warehouses mein ho sakta hai)

Warehouse ──< StockItem
Warehouse ──< FulfillmentSplit

DiscountConfig / ApprovalChainRule  →  standalone singleton, kisi se FK-linked nahi
AuditLog                             →  standalone, "entityType + entityId" se kisi bhi
                                         table ki kisi bhi row ko point kar sakta hai
                                         (polymorphic — real FK nahi, flexible reference)
```

**Zaroori note**: `Quotation.customerName` aur `Quotation.customerTier` — ye
`Customer` se copy kiye hue hain (denormalized), sirf list screens ko fast
render karne ke liye. **Business logic (risk score calculation) hamesha live
`Customer.tier` dobara fetch karta hai**, is copy ko kabhi trust nahi karta —
taaki calculation hamesha sahi ho, chahe list mein purana data dikh raha ho.

---

## 3. APIs / Routes — har ek ka validation ke saath

### `auth` — pure JWT (no cookies anywhere)

Access token: 15 min JWT, response body only. Refresh token: 7 din, DB-backed
(`refresh_tokens` table), rotated on every use, reuse-of-a-rotated-token
triggers a theft response that revokes every refresh token that user holds.

| Method + Path | Permission | Validation | Response |
|---|---|---|---|
| `POST /api/auth/signup` | koi bhi (public) | `signupSchema`: name, email, password — role field accept hoti hai par sirf `sales_rep` value allowed (hamesha `sales_rep` banta hai) | `{accessToken, refreshToken, user: {id,name,email,role}}` |
| `POST /api/auth/register` | `admin` only | `registerSchema`: name, email, password, role (**required**, `customer_portal` ke alawa koi bhi) | same shape as signup — admin ke liye "kisi bhi role ka user banao + turant login karo" |
| `POST /api/auth/login` | koi bhi (public) | `loginSchema`: email, password, optional role (sanity-check only) | `{accessToken, refreshToken}` — **koi `user`/`role` nahi** |
| `POST /api/auth/refresh` | koi bhi (public) | `refreshSchema`: refreshToken | `{accessToken, refreshToken}` (login jaisa shape) |
| `POST /api/auth/logout` | koi bhi (public) | `logoutSchema`: refreshToken optional | `{success:true}` |
| `GET /api/auth/me` | logged-in | — | `{user: {id,name,email,role,createdAt,updatedAt}}` — fresh DB lookup, kabhi passwordHash nahi |
| `POST /api/auth/bootstrap-admin` | koi bhi, par sirf tab tak jab tak koi admin exist na kare | same shape as signup | poore deployment mein ek hi baar succeed hota hai |
| `POST /api/auth/portal/request-link` | koi bhi (public) | email | generic message; Customer ho par uska portal User na ho toh yahin lazily create ho jaata hai |
| `GET /api/auth/portal/verify` | koi bhi (public) | token (query) | `{accessToken, refreshToken, user}` |

### `users` — admin: kisi bhi role ka user banana

| Method + Path | Permission | Validation |
|---|---|---|
| `POST /api/users` | `admin` | `createUserSchema`: name, email, role; role=`customer_portal` ho toh password forbidden + customerId required |
| `GET /api/users` | `admin` | — (pagination hai, filter validation nahi) |

### `products` — catalog

| Method + Path | Permission | Validation |
|---|---|---|
| `POST /api/products` | `admin` | `createProductSchema`: name/category/price/unit required; subscription=true toh recurringCycle required |
| `GET /api/products` | admin/sales_rep/sales_manager/finance_ops | `listProductsQuerySchema`: page, limit, category, q (unknown filter key → 400) |
| `GET /api/products/:id` | same as read | — |
| `PATCH /api/products/:id` | `admin` | `updateProductSchema` (sab optional) |
| `DELETE /api/products/:id` | `admin` | — (soft-delete) |

### `pricelists`

| Method + Path | Permission | Validation |
|---|---|---|
| `PUT /api/pricelists` | `admin` | `upsertPriceListSchema`: productId/tier/currency/adjustmentType; type="none" ho toh value forbidden |
| `GET /api/pricelists` | admin/sales_rep/sales_manager/finance_ops | `listPriceListsQuerySchema` |
| `DELETE /api/pricelists/:id` | `admin` | — |

### `discount-tiers` — risk score ka config

| Method + Path | Permission | Validation |
|---|---|---|
| `GET /api/discount-tiers/config` | admin/sales_manager | — |
| `PUT /api/discount-tiers/config` | admin/sales_manager | `saveConfigSchema`: tierCeilings[], categoryCeilings[], financeEscalationThreshold |

### `quotations` — core module

| Method + Path | Permission | Validation |
|---|---|---|
| `GET /api/quotations/discount-check` | quotations:read | `discountCheckQuerySchema`: productId, customerId, discountPercent (live check, DB write nahi) |
| `POST /api/quotations` | admin/sales_rep | `createQuotationSchema`: customerId + lines[] (unitPrice client se accept hi nahi hota) |
| `GET /api/quotations` | quotations:read | `listQuotationsQuerySchema`: page, limit, status |
| `GET /api/quotations/:id` | quotations:read | — (sales_rep sirf apni dekh sakta hai) |
| `PATCH /api/quotations/:id/lines` | admin/sales_rep | `replaceLinesSchema` — sirf `draft` status mein allowed |
| `POST /api/quotations/:id/submit` | admin/sales_rep | — sirf `draft` status mein allowed |

### `approvals`

| Method + Path | Permission | Validation |
|---|---|---|
| `GET /api/approvals` | approvals:read | `listApprovalsQuerySchema`: page, limit, status, level |
| `GET /api/approvals/:id` | approvals:read | — |
| `POST /api/approvals/:id/approve` | approvals:act (level-match service mein check hota hai) | `approveActionSchema`: reason optional |
| `POST /api/approvals/:id/reject` | approvals:act | `rejectOrReturnActionSchema`: reason **required** |
| `POST /api/approvals/:id/return` | approvals:act | `rejectOrReturnActionSchema`: reason **required** |

### `warehouses`

| Method + Path | Permission | Validation |
|---|---|---|
| `POST /api/warehouses` | `admin` | `createWarehouseSchema`: name, shippingCostWeight |
| `GET /api/warehouses` | admin/sales_manager/finance_ops | — |
| `PATCH /api/warehouses/:id` | `admin` | `updateWarehouseSchema` |
| `DELETE /api/warehouses/:id` | `admin` | — (soft-delete) |
| `PUT /api/warehouses/:id/stock` | `admin` | `upsertStockSchema`: productId, quantityOnHand |
| `GET /api/warehouses/:id/stock` | admin/sales_manager/finance_ops | `listStockQuerySchema` |

### `fulfillment` (sales_rep: apni hi quotations ka read-only view, `_loadQuotation`'s ownership check se)

| Method + Path | Permission | Validation |
|---|---|---|
| `GET /api/fulfillment` | fulfillment:read | `listFulfillmentQuerySchema`: page, limit, status, warehouseId (sales_rep caller ho toh `repId` bhi auto-force hota hai) |
| `GET /api/fulfillment/:quotationId` | fulfillment:read | — (poora persisted split detail) |
| `GET /api/fulfillment/:quotationId/suggestion` | fulfillment:read | — (live preview, DB write nahi) |
| `POST /api/fulfillment/:quotationId/accept` | admin/finance_ops | — (sirf `approved` quotation, ek hi baar) |
| `POST /api/fulfillment/:quotationId/override` | admin/finance_ops | `overrideSchema`: lines[] with allocations[] |

### `customers` (+ portal-invite)

| Method + Path | Permission | Validation |
|---|---|---|
| `POST /api/customers` | `admin` | `createCustomerSchema`: name/email/tier |
| `GET /api/customers` | admin/sales_rep/sales_manager/finance_ops | `listCustomersQuerySchema`: page, limit, q |
| `GET /api/customers/:id` | same as read | — |
| `PATCH /api/customers/:id` | `admin` | `updateCustomerSchema` |
| `POST /api/customers/:id/portal-invite` | `admin` | — idempotent: pehle se customer_portal User ho toh reuse, warna create + magic link issue |

### `portal` — customer-only, hamesha `customerId` se scoped

| Method + Path | Permission | Validation |
|---|---|---|
| `GET /api/portal/quotations` | portal:own | `listMyQuotationsQuerySchema` |
| `GET /api/portal/quotations/:id` | portal:own | — |
| `GET /api/portal/quotations/:id/messages` | portal:own | — |
| `POST /api/portal/quotations/:id/comment` | portal:own | `commentSchema` |
| `POST /api/portal/quotations/:id/counter-discount` | portal:own | `counterDiscountSchema` |
| `POST /api/portal/quotations/:id/confirm` | portal:own | — |

Har route `CustomerScopeGuard.apply` se guzarta hai (`PermissionGuard.can` ke
baad) — `req.customerScope = req.user.customerId` set karta hai, taaki client
kabhi bhi kisi aur customer ka data na dekh sake, chahe woh `{id}` mein kuch bhi bheje.

### `upsell-rules`

| Method + Path | Permission | Validation |
|---|---|---|
| `POST /api/upsell-rules` | `admin` | `createUpsellRuleSchema` |
| `GET /api/upsell-rules` | `admin` | `listUpsellRulesQuerySchema` |
| `DELETE /api/upsell-rules/:id` | `admin` | — |

Sales_rep viewing suggestions is via `GET /api/quotations/:id/upsell-suggestions` (quotations:read), not this config module.

### `deal-health`

| Method + Path | Permission | Validation |
|---|---|---|
| `POST /api/deal-health/scan` | deal-health:act | — no cron in this scope, triggered manually or by an external scheduler hitting this same endpoint |
| `GET /api/deal-health/alerts` | deal-health:read | `listAlertsQuerySchema` |
| `POST /api/deal-health/alerts/:id/nudge` | deal-health:act | — |
| `POST /api/deal-health/alerts/:id/escalate` | deal-health:act | — |
| `POST /api/deal-health/alerts/:id/resolve` | deal-health:act | — |

### `dashboard` — aggregate reports + export

| Method + Path | Permission | Validation |
|---|---|---|
| `GET /api/dashboard/reports` | dashboard:read (admin/sales_manager/finance_ops/**sales_rep**) | `reportsQuerySchema`: periodDays, repId, status, productId — sales_rep ka `repId` hamesha apne id pe force hota hai |
| `GET /api/dashboard/reports/export.pdf` | same | same |
| `GET /api/dashboard/reports/export.xlsx` | same | same |

### `audit-log` — read-only trail

| Method + Path | Permission | Validation |
|---|---|---|
| `GET /api/audit-log` | audit-log:read (admin/sales_manager/finance_ops) | `listAuditLogQuerySchema` |

---

## 4. Logs — `audit_logs` table mein kya kya record hota hai

Har row: `entityType`, `entityId`, `action`, `actorId`, `reason`, `createdAt`.
Abhi ye **actions** generate hote hain:

| Kahan se | `entityType` | `action` | Kab |
|---|---|---|---|
| Quotation create | Quotation | `create` | naya quotation banate waqt |
| Quotation replaceLines | Quotation | `update_lines` | draft quotation ki lines edit hone pe |
| Quotation submit | Quotation | `submit` | submit hote waqt, `reason` mein blended score+level (e.g. "blended risk score 8 (high)") |
| Approval routing | ApprovalRequest | `route` | naya approval-step banne pe (`reason`: "routed to manager" / "escalated to finance") |
| Approval approve | ApprovalRequest | `approve` | manager/finance approve kare |
| Approval fully-approved | Quotation | `fully_approved` | jab last level bhi approve ho jaaye |
| Approval reject | ApprovalRequest | `reject` | reject kare (`reason` mandatory) |
| Approval return | ApprovalRequest | `return` | return-for-revision (`reason` mandatory) |
| Fulfillment accept | Quotation | `accept_suggested_split` | suggested split accept hone pe |
| Fulfillment override | Quotation | `override_split` | manual override hone pe |

**Abhi koi `GET /api/audit-log` endpoint nahi hai** — sirf likha ja raha hai,
padhne ka UI/API abhi tak nahi bana (jis screen ko sabse pehle audit trail
dikhana hai, uske saath banega).

---

## 5. Optimization techniques — kahan kya use kiya hai

| Technique | Kahan | Kyun |
|---|---|---|
| **Minimal but purposeful indexes** | Har table mein sirf wahi index jo ek real query serve karta ho (`Quotation{status,createdAt}`, `{repId,createdAt}`, `ApprovalRequest{status,level,createdAt}`, `FulfillmentSplit{warehouseId,status}`, `Product{category,name}`, waghera) | Extra index = slow writes, bina fayde ke. Sab `ARCHITECTURE.md §4b` ke usi plan se hain |
| **Denormalization (display-only)** | `Quotation.customerName`/`customerTier` | List screens fast render ho, bina Customer table join kiye — par business logic isse kabhi nahi padhti |
| **In-process caching** | `DiscountConfig.get()`, `ApprovalChainRule.get()` | Har quotation submit pe padha jaata hai, badalta rarely hai — cache + save pe invalidate |
| **Pagination (shared helper)** | `utils/pagination.js` — har list endpoint | Ek jagah se limit clamp (max 100), consistent response shape |
| **Query whitelisting** | `RequestValidator.query()` | Unknown filter key **400 se reject** hoti hai, silently ignore nahi — koi typo'd/unindexed field query tak nahi pahunchta |
| **Batch queries (N+1 avoid)** | `PricingService.priceLines()` | Quotation ki saari lines ke products+pricelists **ek hi query mein** (2 queries total, line-count se independent) |
| **Map lookups (not `.find()`)** | `pricing.service.js` | O(1) match products/pricelists to lines, O(n) linear scan nahi |
| **Server-side price resolution** | `pricing.service.js` | Client kabhi price nahi bhejta — server `Product.price` + `PriceList` adjustment se khud resolve karta hai, phir line pe snapshot ho jaata hai |
| **Atomic conditional updates (race-guards)** | `Quotation.updateAfterSubmit`, `ApprovalRequest.updateStatus` (`updateMany` + status check) | Do concurrent clicks mein sirf ek succeed — **verified**: 10 parallel requests bhejke, sirf 1 pass hui baaki 409 |
| **DB transactions** | Har multi-step write (`prisma.$transaction`) — create+audit-log, submit+audit-log+approval-chain, approve+audit-log+escalate, fulfillment reserve+split+audit-log | Sab ek saath commit ya sab rollback — beech mein crash ho toh inconsistent state nahi banega |
| **DB-level CHECK constraint** | `stock_items.reserved <= quantity_on_hand` | Application code galti kare bhi toh Postgres khud oversell rokta hai — **verified real error trigger karke** |
| **Derived enums (no hardcoding)** | `User.ROLES`, `Customer.TIERS`, `Product.RECURRING_CYCLES`, etc. — sab `Object.values(PrismaEnum)` se | Ek hi jagah (schema.prisma) define, kahin bhi hand-typed duplicate array nahi |
| **Rate limiting (layered)** | General API 300/15min + Auth routes 20/15min (dono stack hote hain) | Brute-force auth pe strict, baaki API pe generous backstop |
| **Soft deletes** | `Product.isActive`, `Warehouse.isActive` | Hard delete nahi — history/references preserve hoti hain |
| **List-shaped projections** | Har `list()` method sirf zaroori fields select karta hai | Poora nested object sirf detail (`GET /:id`) pe milta hai |

---

## 6. Poora End-to-End Flow — ek real example ke saath

Ye example dikhata hai ki ek quotation ka safar **kaunsi tables ko kis order
mein touch karta hai**:

```
1. Admin login karta hai
   → users table read (findByEmail + password compare)

2. Admin discount config save karta hai
   → discount_config + approval_chain_rule (singleton rows upsert)

3. Admin ek Product banata hai (category="services")
   → products table insert

4. Admin 2 Warehouses banata hai + stock set karta hai
   → warehouses insert, stock_items insert

5. Sales rep ek Quotation banata hai (customer + lines)
   → customers table read (tier lookup)
   → products + price_lists read (PricingService price resolve karta hai)
   → quotations insert + quotation_lines insert   [1 transaction]
   → audit_logs insert (action: "create")

6. Rep quotation Submit karta hai
   → discount_config + approval_chain_rule read (cached, no DB hit after first time)
   → quotation_lines + products read (risk score compute karne ke liye)
   → quotations UPDATE (blendedRiskScore, riskLevel, status)   [atomic, race-guarded]
   → agar approval chahiye: approval_requests insert (level="manager")
   → audit_logs insert (action: "submit", phir "route")         [sab ek transaction mein]

7. Sales Manager approve karta hai
   → approval_requests UPDATE (status="approved")   [atomic, race-guarded]
   → agar Finance bhi chahiye: approval_requests insert (level="finance")
   → warna: quotations UPDATE (status="approved")
   → audit_logs insert (action: "approve", phir "route"/"fully_approved")  [ek transaction]

8. Finance approve karta hai (agar zaroorat thi)
   → same pattern — approval_requests UPDATE + quotations UPDATE (status="approved")

9. Fulfillment suggest hota hai (quotation approved hone ke baad)
   → quotation_lines + products + stock_items + warehouses read
     (FulfillmentSplitService cheapest-warehouse-first split compute karta hai)
   → koi DB write nahi (sirf preview)

10. Fulfillment accept hota hai
    → stock_items UPDATE (reserved += qty) — DB CHECK constraint backstop
    → fulfillment_splits insert (per warehouse/backorder)
    → audit_logs insert (action: "accept_suggested_split")      [ek transaction]
```

Har step **actual curl requests se verify kiya gaya hai** real Postgres ke
against — koi step "sirf design pe hai, tested nahi" wala nahi hai.

---

## 7. Kya kaam kar raha hai, kya nahi (honest summary)

**Poori tarah kaam kar raha hai:**
- RBAC (5 roles), pure JWT auth (no cookies — access 15 min, refresh 7 din with rotation + reuse/theft detection), rate limiting
- Product/PriceList/DiscountConfig catalog CRUD
- Quotation creation + server-side pricing + blended risk score
- Manager → Finance approval escalation (reject/return-for-revision sahit)
- Warehouse fulfillment split (greedy cheapest-first + backorder handling), sales_rep own-only read scope
- Portal negotiation (magic-link, self-service lazy account creation ya admin-invite dono)
- Deal health alerts, aggregate dashboard reporting (+ PDF/XLSX export), upsell suggestions, audit log read API
- Race-condition protection (submit, approve, stock-reserve — sab verified)

**Jaan-boojhkar simplify/skip kiya gaya** (documented tradeoffs, bugs nahi):
- Single default currency (USD) — multi-currency PS mein "bonus" tha, required nahi
- Product search `ILIKE` use karta hai, koi GIN/trigram index nahi (hackathon-scale ke liye fine)
- "Consolidate backorder when stock arrives" wala auto-trigger nahi bana (manual re-check chahiye hoga)
- Refresh-token theft-response revokes the WHOLE user (not a per-device "family" id) — simpler for this scope, means a genuine theft forces every device to re-login, not just the compromised one

**Abhi baaki hai**: Billing/Subscriptions module (explicitly out of scope for this task — permission keys for it were removed since no route ever used them; add them back when the module is actually built).
