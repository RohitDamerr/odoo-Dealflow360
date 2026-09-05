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
- `AUTH_TOKEN_TTL_DAYS` / `AUTH_TOKEN_TTL_MS` / `AUTH_TOKEN_TTL_JWT` — login session kitne din chalega (JWT expiry + cookie maxAge dono isi se derive hote hain)
- `DEFAULT_PAGE_SIZE` / `MAX_PAGE_SIZE` — pagination defaults, har list endpoint isi ko use karta hai
- `AUTH_RATE_LIMIT_WINDOW_MS` / `AUTH_RATE_LIMIT_MAX` — login/signup pe brute-force limit
- `API_RATE_LIMIT_WINDOW_MS` / `API_RATE_LIMIT_MAX` — baaki poori API pe generous backstop limit

### `config/db.js`
- `connectDB()` — server start hote hi Prisma ko Postgres se connect karta hai, connect hone pe log print karta hai

### `config/permissions.js`
RBAC ka single source of truth — koi function nahi, sirf ek object jo har
`"module:action"` permission-key ko allowed roles ke array se map karta hai
(e.g. `"products:write": ["admin"]`). `role.middleware.js` isi ko read karta hai.

### `config/prisma.js`
- Poore process ke liye ek hi shared `PrismaClient` instance banata hai aur export karta hai (har request pe naya client banane se connection pool exhaust ho jaata)

---

## middleware/

### `middleware/auth.middleware.js`
"Ye user kaun hai" verify karta hai (RBAC nahi karta, wo alag file mein hai).
- `AuthGuard.verify` — cookie ya `Authorization` header se JWT nikaal ke verify karta hai, valid ho toh `req.user = {id, role, customerId?}` set karta hai; token missing/invalid ho toh 401 throw karta hai

### `middleware/error.middleware.js`
Poori app ka ek hi central error handler (app.js mein sabse last mounted).
- `ErrorHandler.handle(err, req, res, next)` — har error (validation/RBAC/business/unexpected) ko ek consistent `{success:false, message, errors}` JSON response mein badalta hai; production mein stack trace log nahi karta

### `middleware/rateLimit.middleware.js`
- `RateLimiter.api` — poori `/api/*` (health chhod ke) pe generous limiter (300 req / 15 min per IP)
- `RateLimiter.auth` — sirf `/api/auth/*` pe strict limiter (20 req / 15 min per IP), `api` ke upar stack hota hai

### `middleware/role.middleware.js`
"Ye user kya kar sakta hai" check karta hai (RBAC.md ka route-gate layer).
- `PermissionGuard.can(permissionKey)` — `config/permissions.js` se us key ke allowed roles nikaal ke `req.user.role` se match karta hai; key hi na ho toh 500 (config bug), role allowed na ho toh 403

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
- `ApprovalRequest.updateStatus(id, {status, actorId, reason})` — **atomic conditional update** (`updateMany({where:{id, status:'pending'}})`) — do concurrent approve/reject clicks mein sirf ek hi succeed hota hai, race-proof (verified: 10 concurrent requests → sirf 1 succeed)
- `ApprovalRequest.LEVELS` / `ApprovalRequest.Level`, `ApprovalRequest.STATUSES` / `ApprovalRequest.Status` — Prisma enums se derive

### `models/AuditLog.js`
- `AuditLog.write({entityType, entityId, action, actorId, reason}, client?)` — ek audit-trail row insert karta hai (kaun, kya entity, kya action, kyun) — abhi write-only hai, koi read/list endpoint nahi. `client` optional param — transaction ke andar se call ho toh `tx` pass hota hai, taaki write baaki transaction ke saath atomically commit/rollback ho

### `models/Customer.js`
- `CustomerEntity` (constructor) — ek raw Prisma customer row ko object mein wrap karta hai
- `Customer.create({name, email, tier})` — naya customer banata hai
- `Customer.findById(id)` — id se customer dhoondhta hai
- `Customer.findByEmail(email)` — email se customer dhoondhta hai (portal-auth lookup ke liye)
- `Customer.TIERS` / `Customer.Tier` — Prisma ke `CustomerTier` enum se derive kiye gaye — hand-typed array nahi

### `models/DiscountConfig.js`
Singleton config (tier + category discount ceilings), in-process cached.
- `DiscountConfig.get()` — cached config return karta hai; na ho toh empty default bana deta hai
- `DiscountConfig.save({tierCeilings, categoryCeilings})` — naya config DB mein upsert karta hai aur cache update karta hai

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
- `Quotation._where({scope, status})` — internal helper: RBAC scope filter + status filter combine karta hai
- `Quotation.list({skip, take, scope, status})` — paginated, list-shaped (denormalized customerName/Tier use karke, join ki zaroorat nahi)
- `Quotation.count({scope, status})` — total count, same filters ke saath
- `Quotation.replaceLines(id, lines, client?)` — quotation ki saari lines replace karta hai (delete-all + create-new, ek hi nested write) — sirf draft status mein valid, ye check service layer mein hai
- `Quotation.updateAfterSubmit(id, {blendedRiskScore, riskLevel, lineRiskSnapshot, status}, client?)` — **atomic conditional update** (`updateMany({where:{id, status:'draft'}})`) — do concurrent submit clicks mein sirf ek succeed hota hai (verified: 10 concurrent requests → sirf 1 succeed), count return karta hai (record nahi, kyunki updateMany record nahi deta)
- `Quotation.updateStatus(id, status, client?)` — generic status transition (approve/reject/return-for-revision ke baad quotation ka fate set karne ke liye, `approvalRouting.service.js` use karta hai)
- `Quotation.STATUSES` / `Quotation.Status`, `Quotation.RISK_LEVELS`, `Quotation.LINE_TYPES` — Prisma enums se derive

Har mutating method ab optional `client` param leta hai (default shared `prisma`) — jab `prisma.$transaction(async (tx) => ...)` ke andar se call ho, caller `tx` pass karta hai taaki write baaki transaction ke saath atomically commit/rollback ho.

### `models/User.js`
- `UserEntity.comparePassword(plainPassword)` — instance method, given password ko stored hash se compare karta hai (portal users ke liye jinke paas hash hi nahi, hamesha `false`)
- `UserEntity.toJSON()` — `res.json()` automatically isko call karta hai, `passwordHash` field response se hata deta hai
- `User.hashPassword(plainPassword)` — bcrypt se password hash banata hai
- `User.findByEmail(email)` — login/signup lookup
- `User.findById(id)` — id se user dhoondhta hai
- `User.create({name, email, role, passwordHash, customerId})` — naya user banata hai (kisi bhi role ka)
- `User.list({skip, take})` — paginated user list (passwordHash column select hi nahi hota)
- `User.count()` — total user count
- `User.ROLES` / `User.Role` — Prisma ke `Role` enum se derive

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

### `modules/approvals/approvals.routes.js`
- Sab action routes (`approve`/`reject`/`return`) ek hi combined permission key (`approvals:act`) ke peeche hain — admin/sales_manager/finance_ops teeno route tak pahunch sakte hain; **kaunsa specific level** wo act kar sakte hain, ye check service ke andar hota hai (RBAC.md ka fine-grained layer), kyunki ek hi URL dono levels serve karta hai

### `modules/approvals/approvals.validation.js`
- `approveActionSchema` — approve ke liye reason optional
- `rejectOrReturnActionSchema` — reject/return ke liye reason **required** (kyun reject/return kiya, batana zaroori hai)
- `listApprovalsQuerySchema` — list filters (page, limit, status, level) whitelist karta hai

---

## modules/auth/

Internal login/signup (portal magic-link abhi tak nahi bana).

### `modules/auth/auth.controller.js`
HTTP-only layer — cookie set karna, response bhejna; saara business logic `auth.service.js` mein hai.
- `AuthController.signup` — service se signup karwa ke JWT cookie set karta hai, 201 response
- `AuthController.login` — service se login karwa ke JWT cookie set karta hai
- `AuthController.logout` — cookie clear kar deta hai
- `AuthController.me` — `req.user` (JWT payload) wapas bhej deta hai

### `modules/auth/auth.routes.js`
- Routes wire karta hai: `POST /signup`, `POST /login` (dono body-validated), `POST /logout`, `GET /me` (auth-guarded) — koi function nahi, sirf route definitions

### `modules/auth/auth.service.js`
- `AuthService.issueToken(user)` — JWT payload banata hai (`id, role, customerId?`), sign karta hai, safe user object return karta hai
- `AuthService.signup({name, email, password})` — email duplicate check, password hash, **hamesha `sales_rep` role** se user banata hai (koi aur role self-signup se nahi ban sakta)
- `AuthService.login({email, password})` — email se user dhoondh ke password compare karta hai; dono generic "Invalid email or password" error dete hain (user-enumeration na ho)

### `modules/auth/auth.validation.js`
- `signupSchema` — name/email/password validate karta hai (koi role field accept nahi karta — matches signup ka locked-to-sales_rep design)
- `loginSchema` — email/password validate karta hai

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

## modules/health/

### `modules/health/health.routes.js`
- `GET /` — bas `{success:true, message:"..."}` return karta hai, uptime/monitoring check ke liye (rate-limited nahi)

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
- `QuotationService.replaceLines(id, lines, actor)` — sirf `draft` status mein lines replace karne deta hai, pricing dobara resolve karta hai, update+audit-log ek transaction mein
- `QuotationService.submit(id, actor)` — blended risk score compute karta hai (`RiskScoreService` se), atomic conditional update se status save karta hai (double-submit race-proof), audit log likhta hai, **aur agar approval chahiye toh `ApprovalRoutingService.createApprovalChain()` ko isi transaction ke andar call karta hai** — quotation-update + audit-log + pehla ApprovalRequest, sab ek saath commit/rollback hote hain
- `QuotationService.checkDiscount({productId, customerId, discountPercent})` — live per-line check, koi DB write nahi — builder mein typing ke waqt turant badge dikhane ke liye

### `modules/quotations/quotations.controller.js`
- `QuotationsController.create` / `list` / `getOne` / `replaceLines` / `submit` / `checkDiscount` — sab seedhe `quotation.service.js` ke corresponding method ko call karke HTTP response banate hain (koi business logic yahan nahi)

### `modules/quotations/quotations.routes.js`
- Routes wire karta hai — `GET /discount-check` jaan-boojhkar `GET /:id` se **pehle** mounted hai (warna Express `discount-check` ko ek `:id` samajh leta)

### `modules/quotations/quotations.validation.js`
- `lineSchema` — ek quotation line ke fields validate karta hai (`unitPrice` client se accept hi nahi hota — server khud resolve karta hai)
- `createQuotationSchema` — customerId + lines array validate karta hai
- `replaceLinesSchema` — sirf lines array (quotation id URL param se aata hai)
- `listQuotationsQuerySchema` — list filters (page, limit, status) whitelist karta hai
- `discountCheckQuerySchema` — live-check ke query params validate karta hai

---

## modules/rbac-check/

### `modules/rbac-check/rbac-check.routes.js`
Diagnostic-only module (real business module nahi). `approvals` module ab real
ban chuka hai, isliye `/manager` aur `/finance` routes hata diye gaye — sirf
`GET /portal` bacha hai, jab tak `portal` module nahi bana. Portal role/permission
check karta hai aur `req.user` + `req.customerScope` wapas bhej deta hai. Ye
file poori tarah delete ho jayegi jab `portal` module ban jaayega.

---

## modules/users/

Admin: internal user management (kisi bhi role ka user banana + list karna).

### `modules/users/users.controller.js`
- `UsersController.create` — naya internal user banata hai (koi bhi role — signup se alag, jo sirf sales_rep bana sakta hai)
- `UsersController.list` — paginated user list

### `modules/users/users.routes.js`
- `POST /`, `GET /` — dono `users:manage` (admin-only) ke peeche

### `modules/users/users.validation.js`
- `createUserSchema` — name/email/role validate karta hai; role `customer_portal` ho toh password forbidden + customerId required, warna ulta

---

## services/

Cross-cutting business logic engines — models se upar, controllers se neeche.

### `services/approvalRouting.service.js`
Approval chain ko ek level se agle level tak advance karta hai.
- `levelSequenceFor(riskLevel)` — riskLevel ("medium"/"high") ko ordered levels array mein map karta hai (`["manager"]` ya `["manager","finance"]`) — RISK_SCORE.md §6 ka decision, dobara compute nahi karta
- `ApprovalRoutingService.createApprovalChain({id, riskLevel}, actorId, client?)` — sirf **pehle** level ka `ApprovalRequest` banata hai (`quotation.service.js`'s `submit()` isi ko uski transaction ke andar call karta hai)
- `ApprovalRoutingService._assertActorCanAct(actor, request)` — fine-grained check: `sales_manager` sirf manager-level request pe, `finance_ops` sirf finance-level pe act kar sakta hai; `admin` dono pe
- `ApprovalRoutingService._loadPendingRequest(requestId, actor)` — internal helper: request dhoondhta hai, status='pending' check karta hai, actor ka level-match verify karta hai
- `ApprovalRoutingService.approve(requestId, actor)` — atomic conditional update se approve karta hai (race-proof, verified: 10 concurrent requests → sirf 1 succeed); agla level hai toh naya `ApprovalRequest` banata hai (escalate), nahi toh quotation ko `approved` set karta hai — sab ek transaction mein
- `ApprovalRoutingService.reject(requestId, actor, reason)` — request `rejected`, quotation `rejected` — ek transaction mein
- `ApprovalRoutingService.returnForRevision(requestId, actor, reason)` — request `returned`, quotation wapas `draft` (rep revise+resubmit kar sake) — ek transaction mein

### `services/pricing.service.js`
- `PricingService.resolveUnitPrice(basePrice, priceListRow)` — pricelist row ke `adjustmentType` ke hisaab se final price nikaalta hai (none/percent_off/fixed_price)
- `PricingService.priceLines(lines, tier)` — quotation ki saari lines ke liye ek hi batch query mein products+pricelists fetch karke `Map` lookup se (linear `.find()` scan nahi) har line ka `unitPrice` resolve karta hai

### `services/riskScore.service.js`
Blended discount risk score — poore project ka sabse important business rule.
- `RiskScoreService.computeLineRisk(discountPercent, category, tier, config)` — ek line ka effective ceiling (`min(tierCeiling, categoryCeiling)`) aur overage nikaalta hai
- `RiskScoreService.computeBlendedRiskScore(lines, tier)` — saari lines ka risk compute karke sabka overage **sum** karta hai (worst-line nahi)
- `RiskScoreService.determineApprovalLevel(blendedRiskScore)` — score ko approval levels mein map karta hai (none/manager/manager+finance)
- `RiskScoreService.checkLineDiscount(discountPercent, category, tier)` — live, no-DB-write single-line check

---

## utils/

### `utils/ApiError.js`
- `ApiError` (class, extends `Error`) — `statusCode` + optional `errors` array carry karta hai; poore app mein yahi ek error type throw hota hai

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
`helmet → cors → compression → morgan → json-parser → cookie-parser → health
(unrated) → RateLimiter.api → sab modules ke routes → 404 handler →
ErrorHandler.handle (sabse last)`.

### `server.js`
- Startup script — `.env` load karta hai, `connectDB()` call karta hai, phir `app.listen(PORT)` se server start karta hai
