# DealFlow360 Backend — File & Function Reference

Har file ka purpose, aur uske andar har function/method kis kaam ke liye hai —
one line each. Folder order: `config/` → `middleware/` → `models/` → `modules/`
(alphabetical) → `services/` → `utils/` → `app.js`/`server.js`.

---

## config/

### `config/constants.js`
Single source of truth for numbers jo pehle 2+ jagah alag-alag hardcoded the
(auth token TTL, pagination defaults, rate limits). Sirf constants export
karta hai, koi function nahi:
- `ACCESS_TOKEN_TTL_MINUTES` / `ACCESS_TOKEN_TTL_MS` / `ACCESS_TOKEN_TTL_JWT` — access-token JWT ki expiry (15 min) — koi cookie nahi hai, sirf response body
- `REFRESH_TOKEN_TTL_DAYS` / `REFRESH_TOKEN_TTL_MS` — refresh token (DB-backed, `models/RefreshToken.js`) ki expiry (7 din) — dono apne aap expire ho jaate hain (JWT ka `exp`, refresh token row ka `expiresAt`), koi cleanup job nahi chahiye
- `BCRYPT_SALT_ROUNDS` — bcrypt ka cost factor (10), `models/User.js` ke `hashPassword()` mein use hota hai — pehle wahan hi hardcoded tha, ab yahan centralized
- `DEFAULT_PAGE_SIZE` / `MAX_PAGE_SIZE` — pagination defaults, har list endpoint isi ko use karta hai
- `AUTH_RATE_LIMIT_WINDOW_MS` / `AUTH_RATE_LIMIT_MAX` — login/signup pe brute-force limit
- `API_RATE_LIMIT_WINDOW_MS` / `API_RATE_LIMIT_MAX` — baaki poori API pe generous backstop limit

### `config/db.js`
- `connectDB()` — server start hote hi Prisma ko Postgres se connect karta hai, connect hone pe log print karta hai

### `config/permissions.js`
RBAC ka single source of truth — sirf ek object jo har `"module:action"`
permission-key ko allowed roles ke array se map karta hai (e.g. `"products:write":
["admin"]`). `role.middleware.js` isi ko read karta hai.
- `ROLE_HIERARCHY` — explicit seniority ordering (`admin > sales_manager >
  sales_rep > finance_ops > customer_portal`), Prisma enum ki declaration order
  se alag aur unrelated. **Route-gating isse use nahi karta** — RBAC.md ka
  design jaan-boojhkar flat hai (upar wale array-based `can()` checks), kyuki
  har role ke actual permissions **kism mein alag** hain, sirf degree mein nahi
  (ek sales_manager ko sales_rep-only routes senior hone ki wajah se nahi mil
  jaate). Ye ordering sirf documented reference/metadata hai — abhi kahin
  consume nahi hoti.
- `roleRank(role)` — `ROLE_HIERARCHY` mein role ka index deta hai (helper, abhi
  kahin call nahi hota, future "kya ye role X se senior hai" check ke liye available hai)
- **Poora role→capability matrix ek baar rebuild kiya gaya** (patch nahi) — do dead permission keys hataye: `billing:read`/`billing:write` aur `subscription-plans:config`, jinhe koi route reference hi nahi karta tha (Billing/Subscriptions module abhi tak bana hi nahi hai — dekho `BACKEND_OVERVIEW.md`). `dashboard:read` mein `sales_rep` add kiya gaya (PS: "read own reports") — `dashboard.controller.js` sales_rep ke liye `repId` ko force apne hi id pe scope kar deta hai, chahe query mein kuch bhi bheja ho, taaki koi rep dusre rep ke reports na dekh paaye
- **Admin ke liye ek literal "wildcard bypass" jaan-boojhkar NAHI banaya** (e.g. `if (role === "admin") return next()` `role.middleware.js` mein) — kyunki `portal:own` sirf `customer_portal` ke liye hai, aur admin ke paas `customerId` hota hi nahi; ek blanket bypass admin ko `/portal/*` routes mein ghusa deta (jahan `CustomerScopeGuard.apply` `req.user.customerId` ko `undefined` set kar deta, jo Prisma mein "is field pe filter hi mat karo" jaisa treat hota — sab customers ka data leak ho sakta tha). Admin ki "wildcard" capability isliye har real (non-portal) permission array mein explicitly `"admin"` likh ke hi satisfy ki gayi hai, code-level bypass se nahi
- `"users:assign-role"` — coarse route-gate (`admin`, `sales_manager`, `finance_ops`, `sales_rep`) for `GET /users/pending` + `PATCH /users/:id/role` — kaun kis SPECIFIC target role ko assign kar sakta hai wo yahan nahi, `ROLE_ASSIGNMENT_MATRIX` mein hai (fine-grained, `users.controller.js`'s `assignRole` check karta hai)
- `ROLE_ASSIGNMENT_MATRIX` — `{admin: [sales_manager, sales_rep, finance_ops, customer_portal], sales_manager: [sales_rep, customer_portal], finance_ops: [customer_portal], sales_rep: [customer_portal]}` — sirf `role: "pending"` accounts pe apply hota hai (kisi already-assigned user ka role badalne ka general mechanism nahi hai — wo `PATCH /users/:id`, admin-only, koi target-role restriction nahi), aur `admin` kabhi kisi ka bhi assign-target nahi ban sakta yahan se (naya admin sirf bootstrap-admin/register se, ya `PATCH /users/:id` se)
- `"approvals:act": ["sales_manager", "finance_ops"]` — **`admin` yahan jaan-boojhkar NAHI hai** (Option A — dekho `modules/approvals/`'s "Admin's approval semantics" note) — admin `approve`/`reject`/`return` route-level pe hi 403 pe atak jaata hai, service tak pahunchta hi nahi. `"approvals:admin-note": ["admin"]` iski jagah — sirf audit-trail note, `ApprovalRequest.status` kabhi nahi badalta
- `"users:assign_role:sales_rep_only": ["sales_manager"]` — `users:manage` se jaan-boojhkar alag key hai (reuse nahi kiya, ek client-side dropdown se "sirf ek option dikhta hai" wala pattern nahi) — coarse route-gate, fine-grained "sirf sales_rep, sirf sales_rep/pending accounts pe" check `users.controller.js`'s `assertSalesRepOnlyAllowed` mein hai
- `"quotations:edit-lines": ["admin", "sales_rep", "sales_manager"]` — `"quotations:create"` se alag jaan-boojhkar (sales_manager sirf isko paata hai — quotation banana/message karna abhi bhi `quotations:create`-only hai)
- `"warehouses:config": ["admin", "finance_ops"]` — finance_ops add kiya gaya (finance_ops workflow task) — warehouse/stock management explicitly unka kaam hai (create/read/update/soft-delete + stock set/adjust), sirf `warehouses:read` kaafi nahi tha. `sales_manager` abhi bhi read-only hai yahan (unchanged)
- **finance_ops ka `users:*` access audit (finance_ops workflow task)** — `GET /users` (full directory), `POST /users`, `PATCH /users/:id` (general re-provisioning) teeno mein finance_ops **hai hi nahi** (`users:manage`-only, admin/sales_manager-only jahan applicable). Jo hai wo sirf `"users:assign-role"` — aur `ROLE_ASSIGNMENT_MATRIX.finance_ops = ["customer_portal"]` ke through sirf pending user ko `customer_portal` assign karne tak scoped hai (sales_rep/sales_manager/admin kabhi nahi) — ye **task 1 (register/role redesign) mein explicitly requested tha**, koi accidental scope-creep nahi. Verified: finance_ops `403` GET/POST/PATCH /users pe, `403` `PATCH /users/:id/role` `{role:"sales_rep"}` pe, `200` sirf `{role:"customer_portal"}` pe
- `CUSTOM_ROLE_ELIGIBLE_KEYS` — admin-defined `CustomRole` (custom-roles feature) kabhi bhi in ~16 generic read/write/config keys se zyada nahi maang sakta (products/pricelists/customers/warehouses/fulfillment/upsell-rules/discount-tiers/deal-health/dashboard/audit-log) — `quotations:*`/`approvals:*`/`users:*`/`portal:own` jaan-boojhkar exclude hain, wo hardcoded business logic (rep-ownership scoping, approval-chain level-matching, ROLE_ASSIGNMENT_MATRIX, portal scoping) se tightly coupled hain, generic role unme sahi se kaam nahi karega bina real coding ke
- `"roles:manage": ["admin"]` — `CustomRole` rows ka CRUD (`modules/roles/`), admin-only, `CUSTOM_ROLE_ELIGIBLE_KEYS` mein khud absent (koi custom role kabhi khud ye permission nahi paa sakta)
- `keysForRole(role)` — ek REAL role (`custom_role` nahi) ke liye poori granted-permission-key list return karta hai — poore object ko scan karke jin keys ke array mein ye role ho unhe collect karta hai (`ROLE_HIERARCHY`/`CUSTOM_ROLE_ELIGIBLE_KEYS` skip karta hai, wo permission-key nahi hain). `auth.controller.js`'s `me` isse frontend ke liye `effectivePermissions` banata hai — dusra, hand-maintained per-role array (jo drift kar sakta tha) rakhne ki jagah

### `config/prisma.js`
- Poore process ke liye ek hi shared `PrismaClient` instance banata hai aur export karta hai (har request pe naya client banane se connection pool exhaust ho jaata)

---

## middleware/

### `middleware/auth.middleware.js`
"Ye user kaun hai" verify karta hai (RBAC nahi karta, wo alag file mein hai).
- `AuthGuard.verify` — `Authorization: Bearer <token>` header se JWT nikaal ke verify karta hai (koi cookie fallback nahi — pure Bearer auth), valid ho toh `req.user = {id, role, customerId?}` set karta hai; token missing/invalid ho toh 401 throw karta hai

### `middleware/error.middleware.js`
Poori app ka ek hi central error handler (app.js mein sabse last mounted).
- `ErrorHandler.handle(err, req, res, next)` — har error (validation/RBAC/business/unexpected) ko ek consistent `{success:false, errorCode, message, errors}` JSON response mein badalta hai; production mein stack trace log nahi karta
- `DEFAULT_ERROR_CODES` — statusCode → generic errorCode fallback map (400→`VALIDATION_ERROR`, 401→`UNAUTHENTICATED`, 403→`FORBIDDEN`, 404→`NOT_FOUND`, 409→`CONFLICT`, 500→`INTERNAL_ERROR`), tabhi use hota hai jab thrown `ApiError` khud ek zyada specific `code` na de (e.g. `"REFRESH_TOKEN_INVALID"`, `"EMAIL_TAKEN"` — auth.service.js mein dekho)

### `middleware/rateLimit.middleware.js`
- `RateLimiter.api` — poori `/api/*` (health chhod ke) pe generous limiter (300 req / 15 min per IP)
- `RateLimiter.auth` — sirf `/api/auth/*` pe strict limiter (20 req / 15 min per IP), `api` ke upar stack hota hai

### `middleware/role.middleware.js`
"Ye user kya kar sakta hai" check karta hai (RBAC.md ka route-gate layer). **Dono methods ab async hain** (custom-roles feature se pehle sync the) — 5 REAL roles ka path abhi bhi same-speed fast hai (cache-hit array `.includes()`), sirf `role === "custom_role"` ke liye ek extra async fallback path lagta hai.
- `PermissionGuard.can(permissionKey)` — `config/permissions.js` se us key ke allowed roles nikaal ke `req.user.role` se match karta hai; role wahan na mile **aur** `req.user.role === "custom_role"` ho toh `CustomRole.hasPermission(req.user.customRoleId, permissionKey)` se fallback-check karta hai (cache-hit Set lookup); key hi na ho config mein toh 500 (config bug), kahin se bhi allowed na ho toh 403
- `PermissionGuard.canAny(...permissionKeys)` — jab ek route DO alag permission keys se legitimately pahuncha jaa sakta ho (e.g. `PATCH /users/:id` — admin `users:manage` se, sales_manager narrower `users:assign_role:sales_rep_only` se) — sab keys ke allowed-roles union karke check karta hai (same custom-role fallback `can()` jaisa). Sirf coarse route-gate hai (kaunsi key se pahuncha, wo fine-grained check controller ke andar re-derive karta hai `req.user.role` se)

### `middleware/scopeToCustomer.middleware.js`
- `CustomerScopeGuard.apply` — `customer_portal` role ke liye `req.customerScope = req.user.customerId` set karta hai, taaki downstream service query isi se forcibly scope ho (portal user sirf apna data dekh sake)

### `middleware/validate.middleware.js`
Joi validation ko route middleware banata hai.
- `RequestValidator.body(schema)` — `req.body` validate karta hai, invalid ho toh 400; valid ho toh coerced/cleaned value se `req.body` replace kar deta hai (unknown keys silently strip ho jaate hain)
- `RequestValidator.query(schema)` — `req.query` validate karta hai; Express 5 mein `req.query` ko dobara likha nahi ja sakta (getter-only, har access pe fresh recompute hota hai), isliye validated/coerced result ko `req.validatedQuery` pe rakhta hai — controllers ko yahi property padhni hoti hai, `req.query` nahi. Unknown filter key yahan **reject** hoti hai (strip nahi), taaki typo'd/unindexed field query tak na pahunche

---

## models/

Har model class Prisma ke upar ek thin OOP wrapper hai — same static/instance
method surface jo pehle Mongoose version mein tha, taaki upar ka code (services/
controllers) kam se kam badle.

### `models/ApprovalChainRule.js`
Singleton config (blended-score-to-approval-level cutoff), in-process cached.
- `ApprovalChainRule.get()` — cached config return karta hai; pehli baar ho toh DB se fetch/create karta hai (default threshold=5), cache mein rakh leta hai
- `ApprovalChainRule.save({financeEscalationThreshold})` — naya threshold DB mein upsert karta hai aur cache invalidate/update karta hai

### `models/ApprovalRequest.js`
Ek row per approval **step** (poori quotation ke liye ek nahi) — "high" risk quotation ke liye pehle manager-level row banti hai, finance-level row sirf tab jab manager wali approve ho jaaye.
- `ApprovalRequest.create({quotationId, level})` — naya approval step banata hai (status hamesha `pending` se start)
- `ApprovalRequest.findById(id)` — full detail (quotation ke denormalized fields ke saath — riskLevel, blendedRiskScore, waghera)
- `ApprovalRequest._where({status, level})` — internal helper, list/count dono ke liye filter banata hai
- `ApprovalRequest.list({skip, take, status, level})` — paginated approvals list (Approvals List screen ke liye)
- `ApprovalRequest.count({status, level})` — total count, list ke saath
- `ApprovalRequest.findPending(quotationId, level)` — "kya is quotation ke liye is level pe koi pending request hai" — `quotation.service.js`'s `_managerReviewEditLines` isi se check karta hai ki manager ki apni queue mein hai ya nahi
- `ApprovalRequest.updateStatus(id, {status, actorId, reason})` — **atomic conditional update** (`updateMany({where:{id, status:'pending'}})`) — do concurrent approve/reject clicks mein sirf ek hi succeed hota hai, race-proof (verified: 10 concurrent requests → sirf 1 succeed)
- `ApprovalRequest.LEVELS` / `ApprovalRequest.Level`, `ApprovalRequest.STATUSES` / `ApprovalRequest.Status` — Prisma enums se derive

### `models/AuditLog.js`
- `AuditLog.write({entityType, entityId, action, actorId, reason}, client?)` — ek audit-trail row insert karta hai (kaun, kya entity, kya action, kyun); `client` optional param — transaction ke andar se `tx` pass hota hai
- `AuditLog._where({entityType, entityId})` — internal helper
- `AuditLog.list({skip, take, entityType, entityId})` — **read side** (ab bana hua hai) — ek entity ka poora trail, ya global feed
- `AuditLog.count({entityType, entityId})` — total count, list ke saath

### `models/Customer.js`
- `CustomerEntity` (constructor) — ek raw Prisma customer row ko object mein wrap karta hai
- `Customer.create({name, email, tier})` — naya customer banata hai
- `Customer.findById(id)` — id se customer dhoondhta hai
- `Customer.findByEmail(email)` — email se customer dhoondhta hai (portal-auth lookup ke liye)
- `Customer._where({q})` — internal helper: name/email search filter
- `Customer.list({skip, take, q})` — paginated, searchable customer list
- `Customer.count({q})` — total count, list ke saath
- `Customer.update(id, data)` — customer fields (tier waghera) update karta hai
- `Customer.hasPortalUser(id)` — check karta hai ki is customer ke liye pehle se `customer_portal` User bana hua hai ya nahi (invite-idempotency ke liye)
- `Customer.TIERS` / `Customer.Tier` — Prisma ke `CustomerTier` enum se derive kiye gaye — hand-typed array nahi

### `models/CustomRole.js`
Admin-defined, permission-checklist-only role (`roles` module ka backing store) — `DiscountConfig.js` jaisa in-process cache (yahan `Map<id, Set<permissionKey>>`, changes rarely — admin editing a role — invalidated on every write).
- `CustomRole.create({name, label, permissions})` — naya role banata hai, cache invalidate karta hai
- `CustomRole.findById(id)` / `.findByName(name)` — lookup
- `CustomRole.list()` — chhota, bounded, admin-managed collection — poora fetch, pagination nahi
- `CustomRole.countUsers(id)` — kitne users abhi is role pe hain (`roles.controller.js`'s delete-guard ke liye)
- `CustomRole.update(id, {label, permissions})` / `.delete(id)` — dono cache invalidate karte hain
- `CustomRole.hasPermission(customRoleId, permissionKey)` — `role.middleware.js`'s `PermissionGuard` ka custom-role fallback isse call karta hai (cache-hit = plain Set lookup)
- `CustomRole.permissionsFor(customRoleId)` — poori granted-permission list, `auth.controller.js`'s `me` response ke `effectivePermissions` field ke liye

### `models/DealHealthAlert.js`
- `DealHealthAlert.create({quotationId, type, detail})` — naya alert banata hai
- `DealHealthAlert.findOpenFor(quotationId, type)` — de-dup check: is quotation ka isi type ka koi already-open (non-resolved) alert hai kya
- `DealHealthAlert._where({status})` — internal helper
- `DealHealthAlert.list({skip, take, status})` — paginated alerts (quotation ke customerName/repId/status ke saath)
- `DealHealthAlert.count({status})` — total count, list ke saath
- `DealHealthAlert.updateStatus(id, status)` — nudge/escalate/resolve transitions
- `DealHealthAlert.TYPES` / `.Type`, `.STATUSES` / `.Status` — Prisma enums se derive

### `models/DiscountConfig.js`
Singleton config (tier + category discount ceilings), in-process cached.
- `DiscountConfig.get()` — cached config return karta hai; na ho toh empty default bana deta hai
- `DiscountConfig.save({tierCeilings, categoryCeilings})` — naya config DB mein upsert karta hai aur cache update karta hai

### `models/FulfillmentSplit.js`
Ek row per (quotation line, warehouse) allocation — embedded nahi (Postgres mein embedding hoti hi nahi), normal FK'd table, aur `DATA_LAYER.md`'s rule ke hisaab se bhi sahi hai kyunki ye cross-order query hoti hai (warehouse ke hisaab se "orders awaiting fulfillment").
- `FulfillmentSplit.create({quotationId, quotationLineId, warehouseId, qty, shipmentCost, status}, client?)` — ek allocation row banata hai (`warehouseId=null` matlab backorder)
- `FulfillmentSplit.findByQuotationId(quotationId)` — ek order ka poora split detail (warehouse + product names ke saath)
- `FulfillmentSplit._where({status, warehouseId, repId})` — internal helper; `repId` ek nested `{quotation: {repId}}` filter hai (FulfillmentSplit ka apna repId column nahi hai, sirf quotationId FK) — sirf sales_rep caller ke liye controller isse populate karta hai, "apni hi quotations ka fulfillment dekh sakta hai" enforce karne ke liye
- `FulfillmentSplit.list({skip, take, status, warehouseId, repId})` — paginated raw split rows, filterable
- `FulfillmentSplit.count({status, warehouseId, repId})` — total count, list ke saath
- `FulfillmentSplit.STATUSES` / `FulfillmentSplit.Status` — Prisma ke `FulfillmentStatus` enum se derive

### `models/MagicLinkToken.js`
Single-use, 15-min portal login link (AUTH.md §3). Raw token kabhi store nahi hota, sirf uska sha256 hash.
- `MagicLinkToken.issue(customerId)` — naya token banata hai (DB mein hash store), raw token return karta hai (link banane ke liye)
- `MagicLinkToken.consume(rawToken)` — token verify karta hai; valid/unused/non-expired ho toh usi call mein `used=true` mark kar deta hai (single-use guaranteed) aur record return karta hai, warna `null`

### `models/NegotiationMessage.js`
Ek quotation ka poora negotiation thread — ordered, kabhi standalone query nahi hoti.
- `NegotiationMessage.create({quotationId, quotationLineId, type, comment, counterDiscountPercent}, client?)` — ek message/counter-offer row banata hai
- `NegotiationMessage.findByQuotationId(quotationId)` — poora thread, createdAt order mein
- `NegotiationMessage.TYPES` / `.Type` — Prisma ke `NegotiationMessageType` enum se derive

### `models/PriceList.js`
- `PriceList.upsert({productId, tier, currency, adjustmentType, adjustmentValue})` — same (product,tier,currency) dobara save karo toh update, nahi toh create
- `PriceList.findManyFor(productIds, tier, currency)` — quotation-line pricing ke liye ek hi query mein multiple products ke pricelist rows nikaalta hai
- `PriceList._where({productId, tier})` — internal helper, list/count dono ke liye same filter object banata hai
- `PriceList.list({skip, take, productId, tier})` — paginated pricelist rows (product ka naam bhi saath mein)
- `PriceList.count({productId, tier})` — total count, list ke saath pagination meta ke liye
- `PriceList.delete(id)` — ek pricelist row hata deta hai
- `PriceList.ADJUSTMENT_TYPES` / `PriceList.AdjustmentType` — Prisma ke `PriceAdjustmentType` enum se derive kiye gaye

### `models/Product.js`
- `Product.create({variants, ...data})` — naya product banata hai, variants array diya ho toh usi request mein nested create ho jaate hain
- `Product.findById(id)` — full detail (variants + priceLists ke saath)
- `Product.findManyByIds(ids)` — quotation pricing ke liye batch lookup (N products ek hi query mein)
- `Product._where({category, q})` — internal helper: active filter + category filter + name/description search filter banata hai
- `Product.list({skip, take, category, q})` — paginated, list-shaped (variants/priceLists ke bina) product list
- `Product.count({category, q})` — total count, same filters ke saath
- `Product.update(id, {variants, ...data})` — product fields update karta hai; variants diya ho toh purane sab delete karke naye create kar deta hai (poora replace, diff nahi)
- `Product.deactivate(id)` — soft-delete (`isActive=false`)
- `Product.RECURRING_CYCLES` / `Product.RecurringCycle` — Prisma ke `RecurringCycle` enum se derive

### `models/Quotation.js`
- `Quotation.create({customerId, repId, customerName, customerTier, lines}, client?)` — naya quotation banata hai, lines nested create ho jaati hain
- `Quotation.findById(id)` — full detail (lines + har line ka product info ke saath)
- `Quotation._where({scope, status, excludeStatuses})` — internal helper: RBAC scope filter + status filter combine karta hai. `excludeStatuses` sirf tab lagu hota hai jab explicit `status` na diya ho (`status: {notIn: excludeStatuses}`) — `portal.controller.js`'s `listMyQuotations` isse `draft` ko customer ki list se hamesha hata deta hai, internal callers (jo `excludeStatuses` kabhi pass hi nahi karte) bilkul unaffected
- `Quotation.list({skip, take, scope, status, excludeStatuses})` — paginated, list-shaped (denormalized customerName/Tier use karke, join ki zaroorat nahi)
- `Quotation.count({scope, status})` — total count, same filters ke saath
- `Quotation.replaceLines(id, lines, client?)` — quotation ki saari lines replace karta hai (delete-all + create-new, ek hi nested write) — draft **ya** renegotiation states (approved/sent/negotiation) mein valid, ye check service layer mein hai
- `Quotation.toLineInput(lines)` — fetched lines (id/quotationId/createdAt/nested product samet) ko sirf create-input shape mein strip karta hai (productId/qty/unitPrice/discountPercent/lineType/subscriptionPlanId) — `lastApprovedSnapshot` mein yahi shape store/restore hoti hai
- `Quotation.updateAfterSubmit(id, {blendedRiskScore, riskLevel, lineRiskSnapshot, status, approvedLinesSnapshot}, client?)` — **atomic conditional update** (`updateMany({where:{id, status:'draft'}})`) — do concurrent submit clicks mein sirf ek succeed hota hai (verified: 10 concurrent requests → sirf 1 succeed), count return karta hai (record nahi, kyunki updateMany record nahi deta). `status:'approved'` ho (auto-approve, risk 0) toh `approvedLinesSnapshot` ko `lastApprovedSnapshot` mein bhi save karta hai
- `Quotation.updateStatus(id, status, client?)` — generic status transition (return-for-revision ke baad quotation ka fate set karne ke liye, `approvalRouting.service.js` use karta hai)
- `Quotation.markApproved(id, lastApprovedSnapshot, client?)` — `approvalRouting.service.js`'s `approve()` ke finalize branch ke liye — status `approved` + current lines ko `lastApprovedSnapshot` mein freeze, ek hi write mein
- `Quotation.rollbackToLastApproved(id, client?)` — `approvalRouting.service.js`'s `reject()` ke liye — agar `lastApprovedSnapshot` exist karta hai, lines usi se restore karta hai aur status `approved` set karta hai (renegotiation reject rollback); snapshot na ho toh `null` return karta hai (caller isko "ye real, first-ever rejection tha" ke signal ki tarah use karta hai)
- `Quotation.updateRiskFields(id, {blendedRiskScore, riskLevel, lineRiskSnapshot}, client?)` — `quotation.service.js`'s `_managerReviewEditLines` ke liye — **sirf** ye teen fields update karta hai, `status` ya `ApprovalRequest` kuch nahi chhuta (quotation `pending_approval` mein hi rehti hai, manager ki queue mein)
- `Quotation.STATUSES` / `Quotation.Status`, `Quotation.RISK_LEVELS`, `Quotation.LINE_TYPES` — Prisma enums se derive

Har mutating method ab optional `client` param leta hai (default shared `prisma`) — jab `prisma.$transaction(async (tx) => ...)` ke andar se call ho, caller `tx` pass karta hai taaki write baaki transaction ke saath atomically commit/rollback ho.

### `models/RefreshToken.js`
Long-lived credential jo password ke bina naya access token deta hai — rotated hota hai har use pe (purana revoke, naya issue), taaki ek leak-ho-chuka token replay na ho sake ek legitimate refresh ke baad. Reuse-detection (theft signal) bhi isi model ke upar bana hai — dekho `AuthService.refresh()`.
- `RefreshToken.issue(userId)` — naya token banata hai, raw token return karta hai
- `RefreshToken.findByRawToken(rawToken)` — revoked/expiresAt pe **filter nahi karta jaan-boojhkar** — caller (`AuthService.refresh`) ko "kabhi exist hi nahi kiya" vs "already revoked (reuse — theft signal)" vs "expired" teeno alag-alag distinguish karna hota hai, jo ek hi filtered query se possible nahi
- `RefreshToken.revoke(id)` — ek specific row **soft-revoke** karta hai (`revoked: true`) — sirf rotation ke waqt use hota hai
- `RefreshToken.revokeByRawToken(rawToken)` — logout ke waqt use hota hai; ye row ko **delete karta hai** (soft-revoke nahi) — jaan-boojhkar alag rakha hai `revoke()` se: agar ye bhi `revoked:true` set karta, toh logout ke baad wahi (stale) token dobara try karna aur genuine rotation-reuse (theft) identical dikhte, aur ek innocent user ka apna hi logout kisi aur device ki active session ko galat-se nuke kar deta. Delete karne se logged-out token dobara aane pe seedha "not found" milta hai — plain 401, koi theft-alarm nahi
- `RefreshToken.revokeAllForUser(userId)` — theft-detection response: ek **revoked** token dobara present ho (rotation ke baad wala — logout wala nahi, wo delete hota hai) toh is user ke saare active refresh tokens ek saath revoke kar deta hai, taaki thief ka session bhi turant mar jaaye

### `models/RoleInvitation.js`
Ek row per role offer kiya gaya pending user ko — `users.controller.js`'s `assignRole`/`updateUser` ab ye row banate hain instant `User.update` ki jagah, jab target abhi `pending` ho (`roleInvitations` module ka backing store). Koi caching nahi (`CustomRole.js`/`DiscountConfig.js` ke ulat) — per-user, frequently-changing row hai, cache sirf staleness risk add karta.
- `RoleInvitation.create({userId, role, customRoleId, invitedById})` — naya invite banata hai (status `pending`)
- `RoleInvitation.findById(id)` — lookup, ownership-check (`invitation.userId === req.user.id`) ke liye caller khud karta hai
- `RoleInvitation.findPendingForUser(userId)` — ek user ka poora inbox (bell ke liye), newest-first
- `RoleInvitation.findPendingForUsers(userIds)` — batch form, `users.controller.js`'s `list`/`listPending` ek hi query mein saari pending rows ka "already invited" flag attach karne ke liye use karte hain
- `RoleInvitation.markAccepted(id, userId)` — ek transaction: is row ko `accepted` karta hai **aur** same `userId` ke baaki saare abhi-bhi-`pending` invites ko `declined` kar deta hai (agar admin ne galti se do invites bhej diye, jo accept hua wahi jeetega, baaki auto-clean ho jaate hain — koi dangling duplicate nahi rehta)
- `RoleInvitation.markDeclined(id)` — is ek row ko `declined` karta hai

### `models/StockItem.js`
Ek row per (warehouse, product) — live quantity + kitna already reserved hai (available = quantityOnHand - reserved). DB level pe ek `CHECK` constraint bhi hai (`reserved <= quantityOnHand`) jo application code galti kare toh bhi oversell rokta hai.
- `StockItem.upsert({warehouseId, productId, quantityOnHand})` — same (warehouse,product) dobara save karo toh update, nahi toh create
- `StockItem._where({warehouseId, productId})` — internal helper
- `StockItem.list({skip, take, warehouseId, productId})` — paginated stock rows (warehouse+product names ke saath)
- `StockItem.count({warehouseId, productId})` — total count, list ke saath
- `StockItem.findForProductByCost(productId)` — ek product ke liye har warehouse ka stock, **cheapest-shipping warehouse pehle** (sorted by `warehouse.shippingCostWeight`) — split algorithm ko exactly isi order mein chahiye
- `StockItem.reserve(id, qty, client?)` — atomic increment (`reserved: {increment: qty}`) — DB CHECK constraint isse backstop karta hai

### `models/UpsellRule.js`
Admin-configured product pairing (source → suggested).
- `UpsellRule.create({sourceProductId, suggestedProductId, coPurchaseWeight, promoted, minMarginThreshold})` — nayi pairing banata hai
- `UpsellRule.list({skip, take, sourceProductId})` — paginated pairings (suggested product ki detail ke saath)
- `UpsellRule.count({sourceProductId})` — total count, list ke saath
- `UpsellRule.delete(id)` — ek pairing hata deta hai
- `UpsellRule.findForSourceProducts(sourceProductIds)` — cart ke products se match hone waali saari rules, **promoted-first phir co-purchase-weight-desc** order mein — `upsell.service.js` isi order pe depend karta hai

### `models/User.js`
- `UserEntity.comparePassword(plainPassword)` — instance method, given password ko stored hash se compare karta hai (portal users ke liye jinke paas hash hi nahi, hamesha `false`)
- `UserEntity.toJSON()` — `res.json()` automatically isko call karta hai; `passwordHash` **hamesha** hata deta hai, `customerId` hata deta hai **jab tak role `customer_portal` na ho**, aur `customRoleId` hata deta hai **jab tak role `custom_role` na ho** — dono field sirf apne-apne matching role ke liye meaningful hain, same reasoning dono ke liye
- `User.hashPassword(plainPassword)` — bcrypt (bcryptjs) se password hash banata hai, cost factor `config/constants.js`'s `BCRYPT_SALT_ROUNDS` se aata hai (10) — pehle `User.js` mein hi hardcoded tha, ab centralized. Role hash ke andar **encode nahi hota** — bcrypt ek one-way hash hai, output se input ka koi hissa bhi wapas nikaalna cryptographically possible nahi (yahi toh point hai hashing ka); role hamesha ek alag, plain DB column rehta hai, jo hi RBAC ke liye actual source of truth hai
- `User.findByEmail(email)` — login/signup lookup
- `User.findById(id)` — id se user dhoondhta hai
- `User.create({name, email, role, passwordHash, customerId, customRoleId})` — naya user banata hai (kisi bhi role ka)
- `User.list({skip, take, role})` — paginated user list (passwordHash column select hi nahi hota); raw Prisma rows hain (UserEntity instances nahi), isliye `customerId`/`customRoleId` yahan bhi manually filter hote hain — apne matching role ke alawa hata diye jaate hain, same rule jo `toJSON()` follow karta hai. Optional `role` filter (`UsersController.listPending`'s `role: "pending"` isi se banta hai)
- `User.count({role})` — total user count, ya optional `role` se filtered
- `User.countByRole(role)` — sirf ek role ka count (bootstrap-admin flow ke liye — "koi admin exist karta hai kya" check)
- `User.update(id, {name, email, role, customerId, customRoleId})` — generic partial update. Ab is DIRECTLY sirf do jagah se call hota hai: `updateUser` (already-active target) aur `roleInvitations.controller.js`'s `accept` (jab target abhi pending tha) — `assignRole`/`updateUser` ka pending-target path ab is call se pehle `RoleInvitation.create` pe rukta hai (dekho `modules/users/` section, "role-assignment ab invitation-based hai"). `customerId`/`customRoleId` dono `!== undefined` (truthy nahi) pe check hote hain taaki caller inhe explicitly `null` bhi set kar sake — sirf skip hota hai jab bilkul pass hi nahi kiya gaya
- `User.ROLES` / `User.Role` — Prisma ke `Role` enum se derive

### `models/Warehouse.js`
- `Warehouse.create({name, shippingCostWeight})` — naya warehouse banata hai
- `Warehouse.findById(id)` — id se warehouse dhoondhta hai
- `Warehouse.list()` — sab active warehouses (chhota, bounded, admin-managed collection — poora fetch hota hai, pagination nahi)
- `Warehouse.update(id, data)` — warehouse fields update karta hai
- `Warehouse.deactivate(id)` — soft-delete (`isActive=false`)

---

## modules/approvals/

Manager/Finance approval chain — `quotation.service.js`'s `submit()` jo `levels`
decide karta hai, usi pe hook karta hai.

### `modules/approvals/approvals.controller.js`
- `ApprovalsController.list` — paginated approvals list, `status`/`level` se filter kar sakte ho
- `ApprovalsController.getOne` — ek approval request ka full detail (404 agar na mile)
- `ApprovalsController.approve` — `approvalRouting.service.js`'s `approve()` call karta hai
- `ApprovalsController.reject` — `reject()` call karta hai
- `ApprovalsController.returnForRevision` — `returnForRevision()` call karta hai
- `ApprovalsController.adminNote` — `POST /approvals/:id/admin-note` (admin-only, `approvals:admin-note` — **`approvals:act` nahi**) — `addAdminNote()` call karta hai, sirf `AuditLog` mein likhta hai, `ApprovalRequest.status` kabhi touch nahi karta

### `modules/approvals/approvals.routes.js`
- `approve`/`reject`/`return` ek hi combined permission key (`approvals:act`) ke peeche hain — **sirf `sales_manager` aur `finance_ops`**, `admin` deliberately isme nahi hai (neeche dekho). **Kaunsa specific level** wo act kar sakte hain, ye check service ke andar hota hai (RBAC.md ka fine-grained layer), kyunki ek hi URL dono levels serve karta hai
- `POST /:id/admin-note` — alag permission key `approvals:admin-note` (admin-only) — jaan-boojhkar `approvals:act` se alag, taaki admin `approve`/`reject`/`return` routes tak pahunch hi na paaye

### `modules/approvals/approvals.validation.js`
- `approveActionSchema` — approve ke liye reason optional
- `rejectOrReturnActionSchema` — reject/return ke liye reason **required** (kyun reject/return kiya, batana zaroori hai)
- `listApprovalsQuerySchema` — list filters (page, limit, status, level) whitelist karta hai
- `adminNoteSchema` — `note` required (khali note ka koi matlab nahi, real approver ko padhne ke liye kuch toh ho)

### Admin's approval semantics — "oversight, substitute nahi" (Option A)
**Bug jo fix hui**: pehle `approvals:act` mein `admin` bhi tha, matlab admin seedha `POST /approvals/:id/approve` call karke kisi bhi level (manager ya finance) ka `ApprovalRequest.status` khud `approved` kar sakta tha — agar admin dono rows (manager + finance) pe khud act kar deta, poori quotation admin akele se approve ho jaati, bina kisi REAL sales_manager/finance_ops ke — jo is system ka poora point hi tod deta (dual-approval governance).
**Fix (Option A, jaan-boojhkar chosen taaki rule HAR scenario mein structurally guaranteed rahe)**: `admin` ko `approvals:act` se hata diya — ab `POST /approvals/:id/approve|reject|return` admin ke liye seedha route-level pe hi `403` deta hai, service ke andar tak pahunchta hi nahi. Iski jagah admin ke paas alag permission (`approvals:admin-note`) aur alag endpoint (`POST /approvals/:id/admin-note`) hai — sirf `AuditLog` mein ek note likhta hai (`action: "admin_note"`, `GET /audit-log?entityType=ApprovalRequest&entityId=...` se real approver ko dikhta hai), `ApprovalRequest.status` kabhi nahi badalta, kisi bhi status (pending ya already resolved) pe chal sakta hai. Matlab admin ki approval-related power sirf "stuck deal ko unblock karna / oversight ke liye note chhodna" hai — quotation ka approval khud kabhi admin se satisfy nahi hota, hamesha ek real `sales_manager` (aur high-risk mein `finance_ops` bhi) ka apna action chahiye.
`approvals:read` mein `admin` abhi bhi hai (poori queue dekh sakta hai, unscoped) — sirf **act** karna block hua hai, **dekhna** nahi.

---

## modules/audit-log/

Read side of `audit_logs` — sirf list/filter, koi write nahi (writes har jagah se `AuditLog.write()` seedhe hote hain).

### `modules/audit-log/audit-log.controller.js`
- `AuditLogController.list` — paginated audit trail, `entityType`/`entityId` se filter kar sakte ho

### `modules/audit-log/audit-log.routes.js`
- `GET /` — `audit-log:read` (admin/sales_manager/finance_ops) ke peeche

### `modules/audit-log/audit-log.validation.js`
- `listAuditLogQuerySchema` — list filters whitelist karta hai

---

## modules/auth/

Internal login/signup + customer portal magic-link (dono ab bane hue hain).

### `modules/auth/auth.controller.js`
HTTP-only layer, response bhejna; saara business logic services mein hai. **Pure JWT/Bearer auth — koi cookie kahin nahi hai**, client khud `accessToken`/`refreshToken` store karta hai aur `Authorization: Bearer <accessToken>` bhejta hai. Har success response mein ab ek human-readable `message` bhi hota hai (e.g. `"Login successful."`) — sirf yaad rakhne ke liye ki kya hua, `data` shape khud nahi badla.
- `AuthController.signup` — service se signup karwa ke `{accessToken, refreshToken, user}` deta hai (201) — **open/unauthenticated, par `role` client ka choice hai hi nahi ab** — har self-signup `role: "pending"` banta hai (dekho `auth.validation.js`'s `signupSchema`, jisme `role` field hai hi nahi); real role baad mein `PATCH /users/{id}/role` se assign hota hai (`users.controller.js`'s `assignRole`)
- `AuthController.register` — admin-only; kisi bhi real internal role (`admin` samet) ka user banata hai, same shape (200), turant login bhi karwata hai — signup ab sirf `pending` banata hai, isliye ye endpoint hi ek admin ke liye "turant real-role account" banane ka seedha tareeka hai
- `AuthController.login` — response mein sirf `{accessToken, refreshToken}` — koi `user` object hi nahi. Caller ko apne hi credentials ka role already pata hai; UI ke liye chahiye ho toh `GET /me` alag se call karo
- `AuthController.bootstrapAdmin` — poore deployment mein **sirf ek baar** kaam karta hai (pehla admin banane ke liye)
- `AuthController.refresh` — refresh token se naya access+refresh pair issue karta hai, login jaisa hi shape (`{accessToken, refreshToken}`, koi `user` nahi)
- `AuthController.logout` — agar client `refreshToken` bheje toh usse revoke kar deta hai (access token stateless hai, khud hi 15 min mein expire ho jaata — server pe clear karne ko kuch nahi hai)
- `AuthController.me` — `req.user.id` se **fresh DB lookup** karta hai (JWT ke stale claims trust nahi karta), pura safe user object deta hai (`passwordHash` kabhi nahi — `UserEntity.toJSON()` automatically hata deta hai), **plus `effectivePermissions: string[]`** — REAL role ho toh `permissions.js`'s `keysForRole(role)`, `custom_role` ho toh `CustomRole.permissionsFor(user.customRoleId)` — frontend nav/route/button gating isi field se hota hai (`hasPermission(user, key)` helper), ek doosri hand-maintained per-role array ki jagah
- `AuthController.requestPortalLink` — magic link request karta hai; response **hamesha same generic message** deta hai chahe email exist kare ya na kare (no enumeration) — link sirf demo ke liye response mein aata hai (real email delivery nahi hai)
- `AuthController.verifyPortalLink` — link verify karke `{accessToken, refreshToken, user}` deta hai

### `modules/auth/auth.routes.js`
- `POST /signup`, `POST /login`, `POST /logout`, `GET /me`, `POST /refresh`, `POST /register`, `POST /bootstrap-admin`, `POST /portal/request-link`, `GET /portal/verify` — sab `RateLimiter.auth` (app.js mein router-level pe) ke peeche
- `POST /register` — `AuthGuard.verify` + `PermissionGuard.can("users:manage")` ke peeche (admin-only, `POST /users` jaisi hi permission) — `signup` se fark ye hai ki yahan `role` ek real, required choice hai (koi bhi internal password-based role, `admin` samet), aur response mein turant token pair milta hai (`POST /users` sirf account banata hai, login nahi karwata)
- `bootstrap-admin` aur `refresh` dono ke aage `AuthGuard` nahi hai — `bootstrap-admin` isliye ki koi admin abhi exist hi nahi karta; `refresh` isliye ki iska poora point hi ek **expired** access token renew karna hai (agar valid token maangte toh circular ho jaata) — security boundary yahan `AuthGuard` nahi, refresh token ki apni validity check hai

### `modules/auth/auth.service.js`
- `AuthService.issueAccessToken(user)` — sirf JWT banata hai (`id, role, customerId?, customRoleId?`, 15 min expiry — `ACCESS_TOKEN_TTL_JWT`), internal helper. **`role.middleware.js`'s `PermissionGuard` iske claims trust karta hai directly (koi per-request DB lookup nahi)** — matlab agar kisi already-logged-in user ka role DB mein badal jaaye (role-invitation accept, ya admin ka "Change role"), unka currently-active token **purana** role hi carry karta rehta hai jab tak naya token na mile (`roleInvitations.controller.js`'s `accept` isi liye `issueTokenPair` call karta hai turant naya pair dene ke liye — dekho `modules/roleInvitations/`)
- `AuthService.issueTokenPair(user)` — access token + DB-backed refresh token (`RefreshToken.issue`, 7 din expiry) dono issue karta hai, `{accessToken, refreshToken, user}` return karta hai — **har** successful auth path (signup/register/login/bootstrap/magic-link) isi ek function se guzarta hai. JWT payload mein role **hamesha** hota hai (RBAC isi se check hota hai) chahe response body kuch bhi dikhaye — sirf `login()` apna khud ka `user` field discard kar deta hai return karne se pehle (neeche dekho)
- `AuthService.signup({name, email, password})` — email duplicate check, password hash, role **hamesha** `User.Role.pending` (client se aata hi nahi ab) — koi permission map nahi hai is role ke liye, toh account bin sakta hai par kuch touch nahi kar sakta jab tak assign na ho
- `AuthService.register({name, email, password, role})` — admin-only (route-gated); `role` yahan admin ka real choice hai (koi bhi internal password-based role, `admin` samet) — `POST /users` ke ulat turant token pair issue karta hai, isi wajah se alag endpoint ke roop mein rakha hai
- `AuthService.login({email, password, role})` — password verify karta hai; `role` diya ho toh **password verify hone ke BAAD** account ke actual role se match check karta hai (client kabhi role decide nahi karta, sirf sanity-check karta hai) — dono generic "Invalid email or password" error dete hain agar credentials galat hon (user-enumeration na ho); `issueTokenPair()` se `user` field nikaal ke sirf `{accessToken, refreshToken}` return karta hai
- `AuthService.bootstrapAdmin({name, email, password})` — check karta hai "koi admin exist karta hai kya" (`User.countByRole`) — agar haan, `403`; agar nahi, admin bana deta hai. Ye ab bhi zaroori hai — pehla admin `signup` se ab kabhi nahi ban sakta (signup sirf `pending` banata hai), aur `POST /auth/register`/`POST /users` khud admin-only hain — isi chicken-and-egg ko ye endpoint band karta hai
- `AuthService.refresh(rawRefreshToken)` — `RefreshToken.findByRawToken()` se record uthata hai (filter kiye bina), phir teen cases handle karta hai: **not found** → generic 401; **`revoked:true`** (matlab ek already-rotated token dobara present ho raha hai — reuse/theft signal) → `RefreshToken.revokeAllForUser()` call karke is user ke saare refresh tokens revoke kar deta hai, phir 401; **expired** → generic 401. Sab teeno paas ho jaayein tabhi rotation (revoke + naya issue) hota hai. Verified: rotated-purana-token dobara bhejne pe theft-response mila, uske baad naya token bhi invalid ho gaya (poora family revoke), jabki sirf logout-wala token dobara bhejne pe generic 401 mila (theft-alarm NAHI — `revokeByRawToken` delete karta hai, revoke nahi, isliye ye do cases confuse nahi hote)

### `modules/auth/portal-auth.service.js`
`auth.service.js` ki duplicate nahi — ek chhota companion, sirf "magic link se prove karo ki tum ho" ka logic, phir wahi `issueTokenPair()` reuse karta hai.
- `PortalAuthService.requestLink(email)` — customer dhoondhta hai (na mile toh `null`, taaki caller identical response de sake). Agar customer mile par uska koi linked `customer_portal` User na ho, **yahin lazily create kar deta hai** (`CustomersController.invitePortal` jaisa hi idempotent create-if-missing pattern) — matlab admin ka `POST /customers/{id}/portal-invite` chalana zaroori nahi, customer khud apna email de ke seedha yahi se apna portal account activate kar sakta hai. `customerId` client se kabhi accept nahi hota — hamesha matched `Customer` record se hi server-side resolve hota hai. Phir `MagicLinkToken.issue()` se raw token leta hai, link banata hai
- `PortalAuthService.verifyLink(rawToken)` — `MagicLinkToken.consume()` se token verify karta hai, linked `customer_portal` User dhoondhta hai (`requestLink` already guarantee kar chuka hota hai ki ye exist karta hai — 404 branch ab sirf ek defensive fallback hai, normal path nahi), `issueTokenPair()` call karta hai

### `modules/auth/auth.validation.js`
- `signupSchema` — sirf name/email/password validate karta hai — `role` field hai hi nahi (purana client bheje bhi toh `validate.middleware.js`'s `stripUnknown` se silently drop ho jaata hai)
- `registerSchema` — name/email/password/`role` sab required; `role` yahan `customer_portal` aur `pending` ke alawa baaki roles mein se koi bhi ho sakta hai (`INTERNAL_PASSWORD_ROLES = User.ROLES.filter(r => r !== customer_portal && r !== pending)`) — `customer_portal` isliye excluded hai kyuki uska na password hota hai (magic link only), na hi ye endpoint `customerId` accept karta hai; `pending` isliye excluded hai kyuki wo signup ka landing state hai, kisi admin ka direct-mint target nahi
- `loginSchema` — email/password + optional `role` (sanity-check, trust nahi) validate karta hai
- `bootstrapAdminSchema` — same shape signup jaisa (yahan bhi role field nahi hai — role hamesha `admin` service decide karta hai)
- `refreshSchema` — refreshToken (hex string) validate karta hai
- `logoutSchema` — refreshToken **optional** validate karta hai (client ke paas na ho toh bhi logout kaam karta hai)
- `requestPortalLinkSchema` — email validate karta hai
- `verifyPortalLinkQuerySchema` — token (hex string) validate karta hai

---

## modules/customers/

Admin: customers CRUD + portal-invite (`customer_portal` User provision karna).

### `modules/customers/customers.controller.js`
- `CustomersController.create` — naya customer banata hai
- `CustomersController.list` — paginated, searchable customer list
- `CustomersController.getOne` — ek customer ka detail
- `CustomersController.update` — customer fields (tier waghera) update karta hai
- `CustomersController.invitePortal` — idempotent: agar `customer_portal` User pehle se nahi hai toh banata hai, phir turant pehla magic link bhi issue kar deta hai

### `modules/customers/customers.routes.js`
- Write routes `customers:write` (admin), read routes `customers:read` (admin/sales_rep/sales_manager/finance_ops) ke peeche

### `modules/customers/customers.validation.js`
- `createCustomerSchema` / `updateCustomerSchema` — name/email/tier validate karta hai
- `listCustomersQuerySchema` — list filters whitelist karta hai

---

## modules/dashboard/

Aggregate sales metrics + PDF/Excel export.

### `modules/dashboard/dashboard.controller.js`
- `isScopedToSelf(user)` — **poora "kaun scoped hai" decision ek hi jagah** (finance_ops workflow task mein consolidate kiya): sirf `user.role === "sales_rep"` ke liye `true`. `reportScope()` isi se query scope karta hai; teeno response (JSON/PDF/XLSX) isi se ek `scopedToSelf` boolean (ya "Scope: ..." line) return karte hain — pehle frontend (`Dashboard.jsx`) apna khud ka `user.role === ROLES.sales_rep` check karta tha "Your own quotations" vs "Across the whole pipeline" label ke liye, ek doosri, independent copy jo silently drift kar sakti thi (e.g. agar kabhi sales_manager team-scoped ho jaaye, par frontend ka apna check update na ho). Ab frontend `summary.scopedToSelf` hi padhta hai — backend se aayi data, dobara-derive nahi
- `reportScope(user, query)` — module-level helper (class ke bahar), **teeno** endpoints (`reports`/`exportPdf`/`exportXlsx`) isi ek function ko reuse karte hain (JSON/PDF/XLSX kabhi "kaun kya dekhta hai" pe drift nahi kar sakte): `isScopedToSelf(user)` true ho toh query mein jo bhi `repId` ho usse **override** karke apna khud ka `user.id` force kar deta hai (PS: "read own reports") — koi aur role touch nahi hota, unka jo bhi filter ho (ya koi na ho, all-scope) wahi rehta hai. **Confirmed (koi code change nahi lagi is logic mein)**: `sales_manager` ke liye "team-scoped" reporting maanga gaya tha, par schema mein `teamId`/team-grouping ka koi concept hai hi nahi (`User` model mein sirf `customerId` hai) — is function ka current behavior hi sahi graceful-degradation hai: sales_manager unscoped (**sab reps**) dekhta hai, jab tak koi real team concept add na ho. `customer_portal` `dashboard:read` mein hai hi nahi (permissions.js) — `GET /dashboard/reports*` aur `GET /audit-log` dono 403 dete hain isko, verified. `finance_ops` ke liye bhi verified: unscoped, aur numbers **exactly** admin ke jaise hi same query pe (genuinely unscoped, coincidence nahi)
- `DashboardController.reports` — `ReportingService.getSummary(reportScope(req.user, req.validatedQuery))` ka JSON response, `scopedToSelf` field ke saath
- `DashboardController.exportPdf` — same summary (scoped), `pdfkit` se PDF stream mein likh ke bhej deta hai, "Scope: ..." line ke saath (`isScopedToSelf` se)
- `DashboardController.exportXlsx` — same summary (scoped), `exceljs` se ek worksheet bana ke bhej deta hai, ek "Scope" row ke saath

### `modules/dashboard/dashboard.routes.js`
- `GET /reports`, `GET /reports/export.pdf`, `GET /reports/export.xlsx` — sab `dashboard:read` (admin/sales_manager/finance_ops/**sales_rep**) ke peeche — sales_rep ke liye data-scope layer (`reportScope`) forces own-only

### `modules/dashboard/dashboard.validation.js`
- `reportsQuerySchema` — periodDays/repId/status/productId filters whitelist karta hai

---

## modules/deal-health/

Stalled-deal + discount-anomaly detection (query-driven, koi cron nahi — manually `/scan` trigger karna hota hai).

### `modules/deal-health/deal-health.controller.js`
- `DealHealthController.scan` — `DealHealthService.scanAll()` call karta hai
- `DealHealthController.list` — paginated alerts, status se filter
- `DealHealthController.nudge` / `.escalate` / `.resolve` — alert status transitions

### `modules/deal-health/deal-health.routes.js`
- `POST /scan`, action routes (`nudge`/`escalate`/`resolve`) — `deal-health:act`; `GET /alerts` — `deal-health:read`

### `modules/deal-health/deal-health.validation.js`
- `listAlertsQuerySchema` — list filters whitelist karta hai

---

## modules/discount-tiers/

Admin config screen — tier ceilings + category ceilings + approval-escalation threshold, ek hi save mein.

### `modules/discount-tiers/discount-tiers.controller.js`
- `toConfigDTO(discountConfig, approvalChainRule)` — do alag Prisma models (`DiscountConfig`, `ApprovalChainRule`) ko ek combined response shape mein jodta hai
- `DiscountTiersController.getConfig` — dono config fetch karke combined DTO return karta hai
- `DiscountTiersController.saveConfig` — dono config ek saath save karta hai (ek "Save configuration" button ka backend equivalent)

### `modules/discount-tiers/discount-tiers.routes.js`
- `GET /config` aur `PUT /config`, dono `discount-tiers:config` permission (admin + sales_manager) ke peeche

### `modules/discount-tiers/discount-tiers.validation.js`
- `saveConfigSchema` — tierCeilings array (tier + maxDiscount), categoryCeilings array (category + maxDiscount), financeEscalationThreshold — teeno ek hi request mein validate karta hai

---

## modules/fulfillment/

Warehouse split — approved quotation ke one-time lines ko warehouses ke beech
split karna (`fulfillmentSplit.service.js` ka thin HTTP wrapper).

### `modules/fulfillment/fulfillment.controller.js`
- `FulfillmentController._loadQuotation(id, user)` — internal helper, quotation dhoondhta hai ya 404; **sales_rep ke liye ownership check bhi karta hai** (`quotation.repId !== user.id` ho toh 403) — PS: "read fulfillment status for own quotations (read-only)". Har read route (`suggestion`/`accept`/`override`/`detail`) isi ek helper se guzarta hai, taaki koi route ye check missed na kare
- `FulfillmentController.suggestion` — `FulfillmentSplitService.suggest()` call karta hai, koi DB write nahi (preview)
- `FulfillmentController.accept` — suggestion ko as-is persist karta hai (stock reserve + split rows) — route-gate khud hi sales_rep ko exclude karta hai (`fulfillment:override` mein sales_rep nahi hai), par ownership check bhi defense-in-depth ke liye lagi hai
- `FulfillmentController.override` — rep-provided manual allocation persist karta hai
- `FulfillmentController.detail` — ek quotation ka poora persisted split detail, ownership-checked
- `FulfillmentController.list` — paginated raw split rows, status/warehouseId se filter; sales_rep caller ho toh `repId: req.user.id` bhi pass karta hai (`FulfillmentSplit.list`'s nested `quotation.repId` filter) — baaki sab roles unfiltered dekhte hain

### `modules/fulfillment/fulfillment.routes.js`
- `GET /:quotationId/suggestion` `GET /:quotationId` se **pehle** nahi, baad mein 2-segment path hai (`/:id/suggestion`), isliye Express mein koi collision nahi — `/discount-check` wale case se alag
- **Confirmed (koi code change nahi lagi — finance_ops workflow task)**: `POST /:quotationId/accept` aur `POST /:quotationId/override` dono ek hi permission (`fulfillment:override`: `admin`, `finance_ops`) ke peeche hain — finance_ops "as-is accept" aur "manual override" dono kar sakta hai, sirf override tak limited nahi. Original architecture doc ("Manages warehouse fulfillment splits and backorder decisions") ke baad kisi refactor ne ise admin-only nahi kar diya — verified live

### `modules/fulfillment/fulfillment.validation.js`
- `overrideSchema` — manual override ke lines+allocations validate karta hai
- `listFulfillmentQuerySchema` — list filters (page, limit, status, warehouseId) whitelist karta hai

---

## modules/health/

### `modules/health/health.routes.js`
- `GET /` — bas `{success:true, message:"..."}` return karta hai, uptime/monitoring check ke liye (rate-limited nahi)

---

## modules/portal/

Customer-facing negotiation screen — `customer_portal` role only, har route `CustomerScopeGuard` se `req.customerScope` ke hisaab se forcibly scoped hai.

### `modules/portal/portal.controller.js`
- `INTERNAL_ONLY_FIELDS` / `toCustomerFacing(quotation)` — (customer_portal workflow task) `repId`, `blendedRiskScore`, `riskLevel`, `lineRiskSnapshot`, `lastApprovedSnapshot` **kabhi** customer ko nahi jaate — inme se koi bhi field bata deta ki internal discount ceiling/overage kitna hai, ya kaunsa internal user linked hai. Pehle ye sab leak ho rahi thi (`Quotation.findById`/`Quotation.list` internal aur portal dono ke liye same shape return karte hain, koi stripping nahi thi) — ab sirf is controller ke response se nikalte waqt strip hota hai, internal `quotations.controller.js` (rep/manager/finance/admin) bilkul unaffected, wahi full data dekhte hain jaisa pehle
- `loadOwnVisibleQuotation(id, customerId)` — (customer_portal workflow task) `getMyQuotation` aur `messages` dono ka shared guard: quotation na mile, ya kisi aur customer ki ho, ya **`draft` status mein ho** — teeno cases mein null (404), taaki caller kabhi "dusre customer ki hai" aur "abhi draft hai" mein distinguish na kar sake (dono ek jaisa 404). `draft` explicitly isliye add kiya gaya kyunki rep abhi bhi numbers badal sakta hai us par (`quotation.service.js`'s `EDITABLE_STATUSES`) — customer ko abhi kuch dikhana galat hota
- `PortalController.listMyQuotations` — sirf apni quotations (paginated, status-filterable), `toCustomerFacing` se map hoke jaati hain. `?status=draft` explicitly maango toh khaali result (error nahi) — default (bina filter) list mein bhi draft kabhi nahi aati (`excludeStatuses: ["draft"]`)
- `PortalController.getMyQuotation` — ek apni quotation ka **full line-item detail** (product name/qty/unitPrice/discountPercent — `Quotation.findById`'s `LINE_INCLUDE` se already aata hai, kabhi summary-only nahi tha) — dusre customer ki ho ya draft ho toh 404, dono cases mein
- `PortalController.messages` — negotiation thread, same `loadOwnVisibleQuotation` guard
- `PortalController.comment` / `.counterDiscount` / `.confirm` — seedhe `portalNegotiation.service.js` ke corresponding method ko call karte hain — inka apna guard (`NEGOTIABLE_STATUSES`) draft ko already exclude karta tha, koi change nahi lagi

### `modules/portal/portal.routes.js`
- Har route: `AuthGuard.verify` → `PermissionGuard.can("portal:own")` → `CustomerScopeGuard.apply` — teeno hamesha isi order mein

### `modules/portal/portal.validation.js`
- `commentSchema` — comment (+ optional line reference) validate karta hai
- `counterDiscountSchema` — quotationLineId + naya discountPercent validate karta hai
- `listMyQuotationsQuerySchema` — list filters whitelist karta hai

---

## modules/pricelists/

### `modules/pricelists/pricelists.controller.js`
- `PriceListsController.upsert` — ek pricelist row save karta hai (PUT — same combination dobara bhejo toh update ho jaata hai, duplicate nahi banta)
- `PriceListsController.list` — paginated pricelist rows, `productId`/`tier` se filter kar sakte ho
- `PriceListsController.remove` — ek pricelist row delete karta hai

### `modules/pricelists/pricelists.routes.js`
- `PUT /`, `GET /` (dono `pricelists:*` permission ke peeche), `DELETE /:id` — koi function nahi, route wiring

### `modules/pricelists/pricelists.validation.js`
- `upsertPriceListSchema` — productId/tier/currency/adjustmentType/adjustmentValue validate karta hai (adjustmentType "none" ho toh value forbidden, warna required)
- `listPriceListsQuerySchema` — list filters (page, limit, productId, tier) whitelist karta hai

---

## modules/products/

### `modules/products/products.controller.js`
- `ProductsController.create` — naya product (variants ke saath) banata hai
- `ProductsController.list` — paginated, category/search-filterable product list
- `ProductsController.getOne` — ek product ka full detail (404 agar na mile)
- `ProductsController.update` — product fields (aur optionally saari variants) update karta hai
- `ProductsController.deactivate` — product ko soft-delete karta hai (`isActive=false`)

### `modules/products/products.routes.js`
- `POST /`, `GET /`, `GET /:id`, `PATCH /:id`, `DELETE /:id` — write routes admin-only, read routes sabhi internal roles ke liye

### `modules/products/products.validation.js`
- `createProductSchema` — naya product ke saare fields validate karta hai (subscription true ho toh recurringCycle required, warna forbidden)
- `updateProductSchema` — same schema but har field optional (PATCH sirf jo badla wahi bhejta hai)
- `listProductsQuerySchema` — list filters (page, limit, category, q) whitelist karta hai

---

## modules/quotations/

Poore project ka sabse critical module — quotation banana, blended risk score compute karna, submit karna.

### `modules/quotations/quotation.service.js`
- `quotationScope(user)` — RBAC data-scope helper: `sales_rep` ko sirf apni quotations dikhata hai (`{repId: user.id}`), baaki roles ko sab
- `QuotationService.create({customerId, repId, lines})` — customer dhoondhta hai, lines ki pricing resolve karta hai (`PricingService` se), quotation + audit-log write ek `prisma.$transaction` mein atomic karta hai
- `QuotationService.getOne(id, user)` — quotation dhoondhta hai, `sales_rep` ho aur uski apni na ho toh 403
- `QuotationService.list(user, {page, limit, status})` — role-scoped, status-filtered, paginated list
- `QuotationService.replaceLines(id, lines, actor)` — `actor.role === "sales_manager"` ho toh completely alag path (`_managerReviewEditLines`, neeche) — baaki sabke liye: `draft` **ya** renegotiation-eligible states (`approved`/`sent`/`negotiation`) mein lines replace karne deta hai (`pending_approval`/`rejected`/`confirmed` mein nahi), pricing dobara resolve karta hai; agar status draft nahi tha (ye ek rep-driven renegotiation edit hai, customer comment ke jawab mein), status ko wapas `draft` pe reset kar deta hai isi write mein — taaki `submit()` (unmodified, dobara call hone pe) poora risk+approval engine se dobara guzre, koi parallel "renegotiation approval" path nahi
- `QuotationService._managerReviewEditLines(quotation, lines, actor)` — sales_manager apni review ke dauraan discount adjust kar sakta hai, sirf jab quotation `pending_approval` ho **aur** us quotation ke liye ek pending manager-level `ApprovalRequest` exist kare (`ApprovalRequest.findPending` se check) — schema mein per-manager assignment ka koi concept nahi hai, ye "unki queue mein hai" ka sabse close proxy hai. Status/ApprovalRequest kuch bhi nahi chhuta — sirf lines replace hoti hain aur `Quotation.updateRiskFields` se `blendedRiskScore`/`riskLevel`/`lineRiskSnapshot` dobara compute-store hote hain. Ye kaafi hai kyunki `approvalRouting.service.js`'s `approve()` `quotation.riskLevel` ko **live** (approval ke waqt) padhta hai — agar manager ka edit risk ko high band mein le jaaye, manager ka apna baad ka `approve()` call khud-ba-khud finance-level row create kar dega, koi extra escalation logic yahan nahi chahiye. `AuditLog` mein `action: "manager_adjusted_lines"` likhta hai
- `QuotationService.submit(id, actor)` — blended risk score compute karta hai (`RiskScoreService` se), atomic conditional update se status save karta hai (double-submit race-proof), audit log likhta hai, **aur agar approval chahiye toh `ApprovalRoutingService.createApprovalChain()` ko isi transaction ke andar call karta hai** — quotation-update + audit-log + pehla ApprovalRequest, sab ek saath commit/rollback hote hain. Risk score 0 (auto-approve, koi human step nahi) ho toh current lines ko `Quotation.toLineInput()` se `lastApprovedSnapshot` mein bhi freeze kar deta hai — baad mein agar ye quotation renegotiate ho ke reject ho jaaye, isi snapshot pe rollback hota hai
- `QuotationService.checkDiscount({productId, customerId, discountPercent})` — live per-line check, koi DB write nahi — builder mein typing ke waqt turant badge dikhane ke liye
- `QuotationService.getMessages(id, actor)` / `.postMessage(id, actor, {quotationLineId, comment})` — PS: "Sales Rep responds to customer negotiation requests" — isi `NegotiationMessage` thread ka **internal side** hai, portal customer wahi thread `portalNegotiation.service.js` se likhta hai — ek hi thread, do writers

### `modules/quotations/quotations.controller.js`
- `QuotationsController.create` / `list` / `getOne` / `replaceLines` / `submit` / `checkDiscount` — sab seedhe `quotation.service.js` ke corresponding method ko call karke HTTP response banate hain (koi business logic yahan nahi)
- `QuotationsController.upsellSuggestions` — quotation ki lines se distinct product ids nikaalta hai, `UpsellService.suggest()` ko deta hai
- `QuotationsController.messages` / `.postMessage` — negotiation thread padhna/likhna (rep ka side)

### `modules/quotations/quotations.routes.js`
- Routes wire karta hai — `GET /discount-check` jaan-boojhkar `GET /:id` se **pehle** mounted hai (warna Express `discount-check` ko ek `:id` samajh leta)
- `GET /:id/messages` / `POST /:id/messages` — dono `quotations:read`/`quotations:create` ke peeche (jo already sales_rep ko allow karte hain)

### `modules/quotations/quotations.validation.js`
- `lineSchema` — ek quotation line ke fields validate karta hai (`unitPrice` client se accept hi nahi hota — server khud resolve karta hai)
- `createQuotationSchema` — customerId + lines array validate karta hai
- `replaceLinesSchema` — sirf lines array (quotation id URL param se aata hai)
- `listQuotationsQuerySchema` — list filters (page, limit, status) whitelist karta hai
- `discountCheckQuerySchema` — live-check ke query params validate karta hai
- `postMessageSchema` — comment (+ optional line reference) validate karta hai, portal ke `commentSchema` jaisa hi shape

---

## modules/upsell-rules/

Admin: product pairing config (source → suggested).

### `modules/upsell-rules/upsell-rules.controller.js`
- `UpsellRulesController.create` — nayi pairing banata hai
- `UpsellRulesController.list` — paginated pairings
- `UpsellRulesController.remove` — ek pairing delete karta hai

### `modules/upsell-rules/upsell-rules.routes.js`
- Sab routes `upsell-rules:config` (admin-only) ke peeche

### `modules/upsell-rules/upsell-rules.validation.js`
- `createUpsellRuleSchema` — sourceProductId/suggestedProductId/coPurchaseWeight/promoted/minMarginThreshold validate karta hai
- `listUpsellRulesQuerySchema` — list filters whitelist karta hai

---

## modules/users/

Admin: internal user management — kisi bhi role ka user seedha banana + list karna + ONGOING re-provisioning (`PATCH /:id` se promote/reassign/rename, admin-only). Plus role-assignment: pending self-signups ko real role dena (`PATCH /:id/role`) — ye hissa admin-only nahi, sales_manager/finance_ops/sales_rep bhi (apne allowed target roles ke liye) use karte hain (par **frontend nav** ab sirf admin+sales_manager ko "Users" dikhata hai — dekho neeche). `POST /` aur `PATCH /:id` dono **sales_manager ke liye bhi khule hain ab** — par ek bilkul alag, narrow permission (`users:assign_role:sales_rep_only`) se, `users:manage` reuse karke nahi — sirf `role: "sales_rep"` allowed hai, aur sirf un accounts pe jo already `sales_rep`/`pending` hain (neeche `assertSalesRepOnlyAllowed` dekho).

**Role-assignment ab invitation-based hai** (pehle instant thi): jab target abhi `pending` ho aur role actually badal raha ho, `assignRole` aur `updateUser` dono ab ek `RoleInvitation` row banate hain (`modules/roleInvitations/` — accept/decline). Jis target ki role already koi real/custom role hai (pending nahi), dono endpoints bilkul pehle jaisa **instant** rehte hain. Common customerId/customRoleId-resolution logic (jo pehle `assignRole`/`updateUser` dono mein alag-alag inline thi) ab `roleSideEffects.js`'s `resolveRoleSideEffects()` mein hai — `updateUser` (already-active path) aur `roleInvitations.controller.js`'s `accept` dono isi ek function ko use karte hain.

### `modules/users/roleSideEffects.js`
- `resolveRoleSideEffects(target, {role, email, name, customRoleId})` — `{customerId, resolvedCustomRoleId}` return karta hai: role `customer_portal` ki taraf badal raha ho toh `Customer.findByEmail`/`Customer.create` se reuse-or-create, door jaate waqt `null`; role `custom_role` ho toh `customRoleId` ek real `CustomRole` row ko point karta hai confirm karta hai (404 warna), door jaate waqt `null`. `undefined` matlab "column ko as-is chhod do" — sirf `updateUser` (already-active target) aur `roleInvitations.controller.js`'s `accept` isko call karte hain

### `modules/users/users.controller.js`
- `withPendingInvitations(users)` — module-level helper, `list`/`listPending` dono use karte hain — har `role:"pending"` row pe `pendingInvitation: {role, customRoleId, createdAt} | null` attach karta hai (`RoleInvitation.findPendingForUsers` se, ek hi batch query), Users.jsx's Pending Queue "already invited" indicator ke liye — non-pending rows ke liye hamesha `null`
- `assertSalesRepOnlyAllowed(actor, targetRole, targetCurrentRole)` — module-level helper, `create` aur `updateUser` dono use karte hain. `admin` (`users:manage`) ke liye turant return karta hai (unrestricted). `sales_manager` ke liye: (1) `targetRole` **exactly** `"sales_rep"` na ho toh `403 SALES_REP_ONLY`; (2) `targetCurrentRole` diya gaya ho (updateUser ke case mein, create mein `undefined` hota hai) aur wo `sales_rep`/`pending` ke alawa kuch ho (matlab target account abhi admin/finance_ops/customer_portal hai) toh bhi `403 SALES_REP_ONLY` — account **poori tarah** off-limits hai, sirf role field nahi
- `UsersController.create` — naya internal user banata hai (koi bhi role, seedha — signup se alag, jo ab sirf `pending` banata hai). `role: "custom_role"` ho toh `customRoleId` ek real `CustomRole` ko point karta hai confirm karta hai. `assertSalesRepOnlyAllowed(req.user, role)` call karta hai sabse pehle
- `UsersController.list` — paginated, saare users, admin-only (`users:manage`) — `withPendingInvitations` se enriched
- `UsersController.listPending` — `GET /users/pending` — sirf `role: "pending"` users, `users:assign-role` permission ke peeche (admin ke alawa sales_manager/finance_ops/sales_rep bhi hit kar sakte hain) — `withPendingInvitations` se enriched
- `UsersController.assignRole` — `PATCH /users/{id}/role` — do-layer check: (1) `role.middleware.js`'s route-gate (`users:assign-role`, coarse), (2) `req.user.role` ke against `config/permissions.js`'s `ROLE_ASSIGNMENT_MATRIX[req.user.role]` mein target `role` hai ya nahi (fine-grained, `approvals:act`'s per-level check jaisa hi pattern). Target user **sirf** `role: "pending"` ho tabhi kaam karta hai (409 `ROLE_ALREADY_ASSIGNED` warna) — general "kisi ka bhi role badlo" endpoint nahi hai, jaan-boojhkar. **Ab role turant nahi badalta** — sirf ek `RoleInvitation.create({userId, role, invitedById})` karta hai (`201`, `{invitation}`) aur `AuditLog` mein `action: "role_invitation_sent"` likhta hai — target khud accept kare tabhi role lagu hota hai (`roleInvitations.controller.js`)
- `UsersController.updateUser` — `PATCH /users/{id}` — admin (`users:manage`) **ya** sales_manager (`users:assign_role:sales_rep_only`), `PermissionGuard.canAny(...)` se dono route tak pahunchte hain. `assertSalesRepOnlyAllowed(req.user, role ?? target.role, target.role)` sabse pehle call hota hai — admin ke liye no-op (koi target-role restriction nahi, `admin` bhi ek valid target hai). **Naya early branch**: `roleChanging && target.role === "pending"` ho toh (custom_role ho toh CustomRole exist-check) seedha `RoleInvitation.create(...)` karke `201 {invitation}` return kar deta hai — baaki poora function (last-admin guard, `resolveRoleSideEffects`, `User.update`) sirf tab chalta hai jab target already-active ho (ya sirf name/email edit ho raha ho, role change nahi) — is tarah "All Users" -> "Change role" bhi invite-flow bypass nahi kar sakta agar target abhi pending hai. **Last-admin guard**: agar target abhi `admin` hai aur naya role kuch aur hai, `User.countByRole("admin") <= 1` ho toh `409 LAST_ADMIN`. Role actually badle tabhi (instant path pe) `AuditLog.write({entityType:"User", action:"role_changed", ...})` likhta hai — password kabhi touch nahi karta

### `modules/users/users.routes.js`
- `GET /` (full directory) — `users:manage` (admin-only)
- `POST /`, `PATCH /:id` — `PermissionGuard.canAny("users:manage", "users:assign_role:sales_rep_only")` — admin YA sales_manager route tak pahunch sakte hain; kaunsi permission se pahunche, wo controller ke andar `assertSalesRepOnlyAllowed` re-derive karta hai (kitna karne diya jaaye, sirf pahunchne diya jaaye ye nahi)
- `GET /pending`, `PATCH /:id/role` — dono `users:assign-role` ke peeche (admin + sales_manager + finance_ops + sales_rep) — **backend permission list yahan jaan-boojhkar nahi badla** jab frontend nav ne "Users" ko sales_rep/finance_ops se hata diya (neeche dekho); ye do roles ke paas ab UI-path nahi hai is capability tak, par backend route khud abhi bhi unhe technically allow karta hai

### `modules/users/users.validation.js`
- `createUserSchema` — name/email/role validate karta hai; role `customer_portal` ho toh password forbidden + customerId required; role `custom_role` ho toh `customRoleId` required, warna forbidden
- `assignRoleSchema` — sirf `role` validate karta hai, `Joi.valid(sales_manager, sales_rep, finance_ops, customer_portal)` — `admin`, `pending`, aur `custom_role` yahan valid values hi nahi hain (kaun kis role ko is universe mein se assign kar sakta hai, wo further `ROLE_ASSIGNMENT_MATRIX` se check hota hai controller mein) — Pending Queue se custom role invite nahi ho sakta, sirf "All Users" -> "Change role" (`updateUser`) se
- `listUsersQuerySchema` — `page`/`limit`/optional `role` (koi bhi `User.ROLES` value) — admin ke "who's currently a sales_manager" style audit ke liye
- `updateUserSchema` — `name`/`email`/`role`/`customRoleId` sab optional (kam-se-kam ek required, `.min(1)`) — `role` yahan `pending` ke alawa koi bhi value ho sakta hai (`admin` samet); `custom_role` ho toh `customRoleId` required

**Frontend nav-visibility** (`navConfig.js`, `App.jsx`): "Users" link/route ab sirf `[admin, sales_manager]` ko dikhta/reachable hai (pehle `ALL_INTERNAL` — sab 4 internal roles). sales_rep/finance_ops ke liye "Customers" hi unka relevant link rehta hai — ye sirf frontend visibility hai, upar wali backend `users:assign-role` permission list jaan-boojhkar untouched hai.

---

## modules/roleInvitations/

Ek pending user ke pehle role ko **invite + accept** banata hai — admin/sales_manager role "offer" karte hain (`users` module se), target user khud header ke notification bell se accept/decline karta hai. Koi generic notification system nahi — bell abhi sirf yahi padhta hai.

### `modules/roleInvitations/roleInvitations.controller.js`
- `loadOwnPendingInvitation(req)` — module-level helper, `accept`/`decline` dono use karte hain: invitation dhoondhta hai (404 warna), `invitation.userId !== req.user.id` pe **403** (is route pe koi role-gate nahi hai — dekho routes file — ye ownership check hi ekmatra authorization boundary hai), status `pending` nahi hai toh `409 INVITATION_ALREADY_RESOLVED`
- `RoleInvitationsController.listMine` — `GET /mine` — caller ka poora pending inbox
- `RoleInvitationsController.accept` — `roleSideEffects.js`'s `resolveRoleSideEffects` + `User.update` se role actually lagata hai, `RoleInvitation.markAccepted` (sibling invites auto-decline), `AuditLog` likhta hai. **Fir `AuthService.issueTokenPair(updated)` call karke ek fresh `{accessToken, refreshToken}` return karta hai** — caller ka currently-active access token abhi bhi OLD role carry karta hai (`AuthGuard.verify` JWT claims trust karta hai, koi per-request DB lookup nahi — `auth.middleware.js`), isliye fresh token pair ke bina accept ke baad bhi har doosra permission-gated route 15 min tak 403 karta rehta (verified bug, fix se pehle live pakda gaya) — response shape `login()` jaisa hi hai (tokens only, `user` nahi, caller `GET /auth/me` se re-fetch karta hai)
- `RoleInvitationsController.decline` — `RoleInvitation.markDeclined`, `AuditLog` likhta hai — User row bilkul touch nahi hota, role `pending` hi rehta hai

### `modules/roleInvitations/roleInvitations.routes.js`
- `GET /mine`, `PATCH /:id/accept`, `PATCH /:id/decline` — teeno **sirf** `AuthGuard.verify` (koi `PermissionGuard` nahi) — jaan-boojh kar: ye har logged-in user ka apna inbox hai, ek `pending` role account ke paas koi aur permission hoti hi nahi (`config/permissions.js` mein "pending" kahin map nahi hota), phir bhi unhe ye route chahiye

---

## modules/roles/

Admin: naya "custom role" banana bina coding ke — ek permission-checklist (`config/permissions.js`'s `CUSTOM_ROLE_ELIGIBLE_KEYS` se bounded), jo `users` module se kisi bhi user ko assign ho sakta hai. Ye role kabhi approval-chain approver ya customer-portal-style account nahi ban sakta — wo hardcoded business logic maangte hain.

### `modules/roles/roles.controller.js`
- `SYSTEM_ROLES` — module-level constant, 5 real roles ka read-only reference list (`RolesConfig.jsx` mein "System roles" card ke liye) — ye khud DB rows nahi hain, fixed Prisma enum hain
- `RolesController.create` — naam-uniqueness check (409 warna), `CustomRole.create`, `AuditLog` likhta hai
- `RolesController.list` — `{systemRoles, customRoles (userCount ke saath), eligiblePermissions}` — ek hi call mein poori picture (chhota, bounded, admin-managed collection, pagination nahi)
- `RolesController.update` — label/permissions update, `AuditLog` likhta hai
- `RolesController.remove` — **koi user abhi bhi assigned ho toh 409 `ROLE_IN_USE`** (`CustomRole.countUsers`) — hard delete hai (CustomRole row ka koi soft-delete flag nahi), unused role ka koi ongoing meaning nahi

### `modules/roles/roles.routes.js`
- Saare 4 routes (`POST /`, `GET /`, `PATCH /:id`, `DELETE /:id`) admin-only (`roles:manage`) — ye ek platform-config action hai, kisi custom role ko khud ye permission kabhi nahi mil sakti (`CUSTOM_ROLE_ELIGIBLE_KEYS` mein deliberately absent)

### `modules/roles/roles.validation.js`
- `createRoleSchema` — `name` (lowercase letters/digits/underscores, 2-40 chars), `label`, `permissions` (array, har item `CUSTOM_ROLE_ELIGIBLE_KEYS` mein se hi ho sakta hai)
- `updateRoleSchema` — `label`/`permissions` dono optional (kam-se-kam ek required)

---

## modules/warehouses/

Admin: warehouses banana/manage karna + stock levels set karna.

### `modules/warehouses/warehouses.controller.js`
- `WarehousesController.create` — naya warehouse banata hai
- `WarehousesController.list` — sab active warehouses (chhota collection, pagination nahi)
- `WarehousesController.update` — warehouse fields update karta hai
- `WarehousesController.deactivate` — soft-delete
- `WarehousesController.upsertStock` — ek (warehouse,product) ka stock level set/update karta hai
- `WarehousesController.listStock` — paginated stock rows, `productId` se filter kar sakte ho

### `modules/warehouses/warehouses.routes.js`
- Write routes (`create`/`update`/`deactivate`/`upsertStock`) `warehouses:config` (**admin + finance_ops** — finance_ops workflow task mein add kiya, pehle admin-only tha) ke peeche, read routes `warehouses:read` (admin/sales_manager/finance_ops)

### `modules/warehouses/warehouses.validation.js`
- `createWarehouseSchema` / `updateWarehouseSchema` — name + shippingCostWeight validate karta hai
- `upsertStockSchema` — productId + quantityOnHand validate karta hai
- `listStockQuerySchema` — list filters whitelist karta hai

---

## services/

Cross-cutting business logic engines — models se upar, controllers se neeche.

### `services/approvalRouting.service.js`
Approval chain ko ek level se agle level tak advance karta hai.
- `levelSequenceFor(riskLevel)` — riskLevel ("medium"/"high") ko ordered levels array mein map karta hai (`["manager"]` ya `["manager","finance"]`) — RISK_SCORE.md §6 ka decision, dobara compute nahi karta
- `ApprovalRoutingService.createApprovalChain({id, riskLevel}, actorId, client?)` — sirf **pehle** level ka `ApprovalRequest` banata hai (`quotation.service.js`'s `submit()` isi ko uski transaction ke andar call karta hai)
- `ApprovalRoutingService._assertActorCanAct(actor, request)` — fine-grained check: `sales_manager` sirf manager-level request pe, `finance_ops` sirf finance-level pe act kar sakta hai (mutual exclusion, dono directions live-tested — finance_ops workflow task). `admin` ab is function tak pahunchta hi nahi (`approvals:act` se hata diya gaya hai, dekho permissions.js note) — is check ka `admin` case ab dead/unreachable hai, defense-in-depth ke roop mein harmless chhod diya. **Sequencing guard** (finance_ops manager-approval se pehle apni finance-level row pe act nahi kar sakta) koi separate check nahi hai — structurally guaranteed hai kyunki finance-level `ApprovalRequest` row khud tab tak exist hi nahi karti jab tak manager approve na kare (`approve()`'s escalation branch, neeche) — jo runtime check se bhi strong guarantee hai, verified
- `ApprovalRoutingService._loadPendingRequest(requestId, actor)` — internal helper: request dhoondhta hai, status='pending' check karta hai, actor ka level-match verify karta hai
- `ApprovalRoutingService.approve(requestId, actor)` — atomic conditional update se approve karta hai (race-proof, verified: 10 concurrent requests → sirf 1 succeed); agla level hai toh naya `ApprovalRequest` banata hai (escalate), nahi toh `Quotation.markApproved()` se quotation `approved` set karta hai **aur** current lines ko `lastApprovedSnapshot` mein freeze karta hai — sab ek transaction mein
- `ApprovalRoutingService.addAdminNote(requestId, actor, note)` — admin's oversight action (`config/permissions.js`'s `approvals:admin-note`, `approvals:act` nahi) — `AuditLog` mein likhta hai, `ApprovalRequest.status` kabhi nahi chhuta, kisi bhi status pe kaam karta hai
- `ApprovalRoutingService.reject(requestId, actor, reason)` — pehle `Quotation.rollbackToLastApproved()` try karta hai: agar is quotation ka pehle se koi `lastApprovedSnapshot` hai (matlab ye ek RENEGOTIATION resubmit tha, kabhi pehle approved ho chuka tha), toh lines + status usi snapshot pe wapas roll ho jaate hain (`approved`, customer ke liye still negotiable/confirmable — ek declined ask se poora deal nahi marta) — `reject_renegotiation_rollback` audit action. Agar koi snapshot nahi hai (ye pehli-baar ka submission tha, kabhi approved nahi hua), toh purana behavior hi: quotation `rejected` (`fully_rejected` audit action). Response mein `rolledBack: true/false` se caller ko pata chalta hai kaunsa hua
- `ApprovalRoutingService.returnForRevision(requestId, actor, reason)` — request `returned`, quotation wapas `draft` (rep revise+resubmit kar sake) — ek transaction mein

### `services/dealHealth.service.js`
Query-driven (no cron) — `POST /api/deal-health/scan` trigger karta hai.
- `DealHealthService.scanStalledDeals(thresholdDays)` — draft/pending_approval/sent/negotiation status waali quotations jo N din se `updatedAt` update nahi hui, unke liye alert (de-dup guard ke saath — already-open alert dobara nahi banta)
- `DealHealthService.scanDiscountAnomalies()` — har rep ka apna historical average blended-risk-score compute karta hai (`groupBy`), jo quotation us average se `1.5x` zyada hai usko flag karta hai — **fixed global cutoff nahi, per-rep relative** (PS ka exact wording)
- `DealHealthService.scanAll()` — dono scans parallel chalata hai
- `DealHealthService.nudge` / `.escalate` / `.resolve` — alert status transition + audit log
- **Deliberately skipped**: "delivery-promise slippage" — schema mein koi promised-delivery-date field hi nahi hai abhi (Billing module ka hissa hoga), isliye implement nahi kiya, bug nahi hai

### `services/fulfillmentSplit.service.js`
Ek approved quotation ke one-time lines ko warehouses ke beech split karta hai — **cheapest-shipping warehouse pehle poora bharo, phir agle pe jao** (greedy), jo shipment count minimize karta hai jaisa PS ne manga tha.
- `FulfillmentSplitService._assertApproved(quotation)` — internal guard: quotation `approved` status mein hi fulfillment ho sakta hai
- `FulfillmentSplitService._assertNotAlreadyFulfilled(quotationId)` — internal guard: ek quotation dobara fulfill nahi ho sakta
- `FulfillmentSplitService._suggestForLine(productId, qtyNeeded)` — ek line ke liye greedy allocation compute karta hai; stock kam pade toh bacha hua `backorder` ban jaata hai
- `FulfillmentSplitService.suggest(quotation)` — sirf `one_time` lines ke liye (subscription lines physically fulfill nahi hoti) poori suggestion compute karta hai — koi DB write nahi, sirf preview
- `FulfillmentSplitService.accept(quotation, actor)` — suggestion **dobara fresh compute** karke (client-echoed value trust nahi karta) as-is persist karta hai
- `FulfillmentSplitService.override(quotation, overrideLines, actor)` — rep-provided manual allocation persist karta hai; line qty se zyada allocate ho toh 400, shortfall khud-ba-khud backorder ban jaata hai
- `FulfillmentSplitService._persist(...)` — stock reserve karta hai (`StockItem.reserve`) + `FulfillmentSplit` rows banata hai + audit log likhta hai, sab ek `prisma.$transaction` mein; DB ka `CHECK` constraint (`reserved <= quantityOnHand`) violate ho jaaye (concurrent oversell) toh clean `409` mein translate karta hai (verified: real Postgres error triggered aur correctly caught)

### `services/portalNegotiation.service.js`
Customer comment/counter-discount/confirm — confirm pe wahi risk-score + approval-routing logic dobara chalta hai jo `quotation.service.js`'s `submit()` use karta hai (negotiation ka re-approval "special case" nahi hai, wahi rule dobara apply hota hai).
- `PortalNegotiationService._loadOwnNegotiableQuotation(quotationId, customerId)` — internal guard: apni quotation ho, aur status `approved`/`sent`/`negotiation` mein se ek ho
- `PortalNegotiationService.comment(quotationId, customerId, {quotationLineId, comment})` — comment likhta hai
- `PortalNegotiationService.counterDiscount(...)` — line ka `discountPercent` turant update karta hai + message likhta hai + quotation ko `negotiation` status mein daalta hai — sab ek transaction mein
- `PortalNegotiationService.confirm(quotationId, customerId, actorId)` — pehle current lines ko `quotation.lastApprovedSnapshot` se compare karta hai (order-independent, `linesMatch()` helper): agar bilkul same hain (kuch renegotiate nahi hua approval ke baad se), seedha `confirmed` kar deta hai, koi risk recompute nahi — **ye zaroori hai**: warna koi bhi genuinely high-risk (par legitimately approved) quotation har confirm() call pe dobara threshold cross karke wapas approval mein chala jaata, kabhi `confirmed` ho hi nahi paata. Sirf jab lines alag hon (customer ne `counterDiscount` se kuch badla ho) tabhi risk score dobara compute hota hai — threshold cross ho toh approval mein wapas, warna `confirmed`

### `services/pricing.service.js`
- `PricingService.resolveUnitPrice(basePrice, priceListRow)` — pricelist row ke `adjustmentType` ke hisaab se final price nikaalta hai (none/percent_off/fixed_price)
- `PricingService.priceLines(lines, tier)` — quotation ki saari lines ke liye ek hi batch query mein products+pricelists fetch karke `Map` lookup se (linear `.find()` scan nahi) har line ka `unitPrice` resolve karta hai

### `services/reporting.service.js`
- `ReportingService._where({periodDays, repId, status, productId})` — internal helper: dashboard filters ko Prisma `where` clause mein badalta hai
- `ReportingService.getSummary(filters)` — quotesCreated, status-wise breakdown, avg blended risk score, top-discounted-product — sab ek hi batch (`Promise.all`) mein aggregation queries se, kabhi fetch-then-reduce nahi

### `services/riskScore.service.js`
Blended discount risk score — poore project ka sabse important business rule.
- `RiskScoreService.computeLineRisk(discountPercent, category, tier, config)` — ek line ka effective ceiling (`min(tierCeiling, categoryCeiling)`) aur overage nikaalta hai
- `RiskScoreService.computeBlendedRiskScore(lines, tier)` — saari lines ka risk compute karke sabka overage **sum** karta hai (worst-line nahi)
- `RiskScoreService.determineApprovalLevel(blendedRiskScore)` — score ko approval levels mein map karta hai (none/manager/manager+finance)
- `RiskScoreService.checkLineDiscount(discountPercent, category, tier)` — live, no-DB-write single-line check

### `services/upsell.service.js`
- `UpsellService._marginPercent(product)` — `(price - cost) / price * 100`
- `UpsellService.suggest(cartProductIds)` — cart ke products se match hone waali rules dhoondhta hai, already-in-cart aur duplicate suggestions hata deta hai, `minMarginThreshold` se kam margin waali suggestions filter kar deta hai — baaki `promoted`-first, phir `coPurchaseWeight`-desc order mein aati hain

---

## utils/

### `utils/ApiError.js`
- `ApiError` (class, extends `Error`) — `statusCode` + optional `errors` array + optional `code` (machine-readable errorCode, jab generic per-statusCode default kaafi specific na ho) carry karta hai; poore app mein yahi ek error type throw hota hai

### `utils/asyncHandler.js`
- `asyncHandler(fn)` — async route/middleware ko wrap karta hai taaki rejected promise `next(err)` tak pahunche, har controller mein try/catch na likhna pade

### `utils/pagination.js`
- `parsePagination(query)` — `page`/`limit` query params ko parse+clamp karta hai, `{page, limit, skip, take}` return karta hai
- `buildPageMeta({page, limit}, totalCount)` — response ke `meta` object ke liye `totalPages`/`totalCount` add karta hai

### `utils/validators.js`
- `cuidId` — ek reusable Joi schema fragment, Prisma ke `cuid()` id format validate karne ke liye (har module isi ko customerId/productId/etc. ke liye reuse karta hai)

---

## Top level

### `app.js`
Express app assemble karta hai — koi business logic nahi. Middleware order:
`helmet → cors (credentials:false — koi cookie hai hi nahi) → compression →
morgan → json-parser → health + docs (unrated) → RateLimiter.api → sab modules
ke routes → 404 handler → ErrorHandler.handle (sabse last)`.

### `docs/swagger.js`
Hand-built OpenAPI 3.0 spec — ek compact `ROUTES` table (method, path, tag, summary, auth-required) se poori spec generate karta hai. Har route ka summary-level entry hai, full per-field request/response schema nahi (wo `*.validation.js` files mein hai). `/api/docs` pe browsable.
- `buildPaths()` — `ROUTES` array ko OpenAPI `paths` object mein badalta hai

### `seed.js`
`npm run seed` — 4 users (admin/rep/manager/finance), discount config, customer, 3 products, 1 upsell rule, 2 warehouses + stock. Idempotent — email/name se dhoondhta hai, custom hand-picked IDs nahi deta (warna real cuid-format validation se match nahi karte).
- `findOrCreateProduct(data)` / `findOrCreateWarehouse(data)` — internal helpers, naam se dhoondhte hain (in models pe koi unique-name constraint nahi hai, sirf seed script ki apni idempotency ke liye)

### `server.js`
- Startup script — `.env` load karta hai, `connectDB()` call karta hai, phir `app.listen(PORT)` se server start karta hai
