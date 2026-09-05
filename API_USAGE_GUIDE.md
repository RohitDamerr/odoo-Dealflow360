# DealFlow360 API — Swagger Usage Guide

Ye doc har ek API ka **method + kya karta hai + kyun banaya gaya + exact JSON
example + params kyun (nahi) chahiye** deta hai — Swagger UI
(`http://localhost:5000/api/docs`) mein "Try it out" karte waqt yahi values
copy-paste kar sakte ho.

## Swagger UI kaise kaam karta hai
"Try it out" → fields editable ho jaate hain → "Execute" ek **real HTTP request**
bhejta hai chal rahe server ko, koi mock response nahi. Auth **pure JWT/Bearer**
hai — koi cookie kahin nahi hai. Pehle `POST /auth/login` (ya `/auth/signup`)
call karo, response se `accessToken` copy karo, aur Swagger UI ke top-right
"Authorize" button mein `Bearer <accessToken>` daal do — uske baad har request
mein wahi header automatically lagega. Access token sirf **15 minute** chalta
hai — expire hone pe `POST /auth/refresh` se naya le lo (`refreshToken` se, jo
login/signup response mein hi milta hai).

**Method ka matlab**: `GET` padhna · `POST` banana/action trigger karna · `PUT`
poora replace/upsert · `PATCH` sirf di hui fields update · `DELETE` hatana
(zyadatar soft-delete).

## Response envelope
Har response (poori API mein) `{success: boolean, ...}` shape follow karta hai:
- **Success**: `{ "success": true, "message": "...", "data": {...} }` — `message`
  bata deta hai **kya hua** (e.g. `"Login successful."`, `"Token refreshed —
  old refresh token revoked."`), sirf `data` padh ke guess nahi karna padta.
- **Error**: `{ "success": false, "errorCode": "...", "message": "...", "errors": [...] }`
  — `errorCode` ek machine-readable string hai (e.g. `INVALID_CREDENTIALS`,
  `EMAIL_TAKEN`, `REFRESH_TOKEN_INVALID`, `VALIDATION_ERROR`) jo bata deta hai
  **kyun** fail hua, `message` sirf human ke padhne ke liye hai — `errorCode` pe
  hi client-side logic (retry karo, redirect karo, wagera) base karna chahiye,
  `message` ke text pe nahi (wo kabhi bhi rewrite ho sakta hai).

## "Body/params nahi chahiye" — ek pattern, sab jagah wahi 3 wajah

Bahut saari POST/DELETE routes mein bilkul koi body nahi hai. Teen alag wajah hain,
har endpoint ke saath specifically likha hai kaunsi wajah lagu hoti hai:

1. **Sab kuch already context mein hai** — logged-in user (`req.user`, `Authorization: Bearer` JWT se)
   + path ka `{id}` (jo resource pe action karna hai) — bas itna hi chahiye,
   client ko kuch aur batane ki zaroorat nahi (e.g. `logout`, `me`, `nudge`).
2. **Jaan-boojhkar client input allow nahi kiya** — kuch actions (`submit`,
   `accept`, `scan`) explicitly server ko FRESH compute karne dete hain (risk
   score, stock availability, stalled deals). Agar client yahan koi value pass
   kar sakta, toh wahi "kabhi client price/score trust mat karo" rule toot
   jaata (jo poore project mein baar-baar follow kiya hai — pricing, risk
   score, sab jagah). Isliye body hi nahi rakha — koi override ka rasta hi
   nahi bacha.
3. **DELETE convention** — jo delete karna hai wo path ke `{id}` se poori tarah
   pata chal jaata hai, body ki zaroorat hi nahi padti.

---

## Health

### `GET /health`
**Kyun banaya**: monitoring/uptime tools (ya Docker health-check) ko ek simple,
auth-free endpoint chahiye jo bata de server zinda hai — inhe login karwana
galat hoga.
**Params kyun nahi**: sirf "up hai ya nahi" batana hai, kuch aur poochna hi nahi hai.

---

## Auth

### `POST /auth/signup`
**Kyun banaya**: koi bhi apna account bana sake — naam/email/password se, bas.
**Ab role field hai hi nahi is endpoint mein** (previously koi bhi role choose
kar sakta tha, admin bhi — vo security hole band kar diya gaya).
```json
{ "name": "Rahul Sharma", "email": "rahul@example.com", "password": "password123" }
```
Har self-signup **hamesha** `role: "pending"` ke saath banta hai — `config/
permissions.js` mein is role ke liye koi permission map nahi hai, toh account
turant login/`GET /auth/me` toh kar sakta hai, par kisi bhi protected resource
ko touch nahi kar sakta jab tak koi authorized assigner (admin/sales_manager/
finance_ops/sales_rep) usko real role assign na kare — dekho neeche `PATCH
/users/{id}/role`. Agar purana client abhi bhi `role` field bhejta hai, wo
silently ignore ho jaata hai (`validate.middleware.js`'s `stripUnknown`).

Response mein `accessToken`, `refreshToken`, aur `user` (role: "pending") milte hain:
```json
{ "success": true, "message": "Account created with role \"pending\".", "data": { "accessToken": "...", "refreshToken": "...", "user": { "id": "...", "name": "Rahul Sharma", "email": "rahul@example.com", "role": "pending" } } }
```
Koi cookie set nahi hoti — pure Bearer auth. `accessToken` ko har request pe
`Authorization: Bearer <accessToken>` header mein bhejo.

### `GET /users/pending` aur `PATCH /users/{id}/role` — role assignment
**Kyun banaya**: signup ab role choose nahi karne deta, toh kisi authorized
insaan ko baad mein wo role assign karna padta hai. `GET /users/pending`
(permission: `users:assign-role`) sabhi `role: "pending"` accounts list karta
hai — ye sirf admin ke liye nahi, balki **admin, sales_manager, finance_ops,
aur sales_rep** sabko dikhta hai, kyunki in sabke paas kisi-na-kisi role
assign karne ka adhikaar hai.

`PATCH /users/{id}/role` se assign hota hai:
```json
{ "role": "sales_rep" }
```
**Kaun kisko de sakta hai** (`config/permissions.js`'s `ROLE_ASSIGNMENT_MATRIX`,
har call pe fine-grained check hota hai, sirf route-level gate nahi):
- `admin` → `sales_manager`, `sales_rep`, `finance_ops`, `customer_portal`
- `sales_manager` → `sales_rep`, `customer_portal`
- `finance_ops` → `customer_portal` (sirf yahi)
- `sales_rep` → `customer_portal` (sirf yahi)

`admin` role kisi ko bhi is endpoint se nahi mil sakta — naya admin sirf
`POST /auth/bootstrap-admin` (pehla) ya kisi existing admin ke `POST
/auth/register` se banta hai. Target user **sirf** `role: "pending"` ho tabhi
ye kaam karta hai — kisi already-assigned user ka role badalne ke liye ye
endpoint nahi hai (409 `ROLE_ALREADY_ASSIGNED` milega), taaki compromised
sales_rep/finance_ops account ka blast radius sirf naye pending accounts tak
limited rahe.

**Role turant nahi badalta — ye ab ek invitation hai** (pehle instant tha):
```json
{ "success": true, "message": "Invitation sent — the user must accept it to receive this role.", "data": { "invitation": { "id": "...", "userId": "...", "role": "sales_rep", "customRoleId": null, "invitedById": "...", "status": "pending", "createdAt": "...", "respondedAt": null } } }
```
Target user ko khud apne header ke notification bell se ye invite **accept**
karna padta hai (`PATCH /role-invitations/{id}/accept`, neeche "Role
Invitations" section) — tabhi role actually lagta hai aur `role:
"customer_portal"` wala automatic `Customer` reuse-or-create bhi tabhi hota
hai (invite-time pe nahi, kahin decline ho jaaye toh koi orphan Customer na bane).

### `POST /auth/register` (admin-only)
**Kyun banaya**: `/auth/signup` ab sirf `role: "pending"` banata hai (upar
dekho) — agar admin ko turant, seedha ek real internal role (`sales_rep`/
`sales_manager`/`finance_ops`/`admin`) ka account chahiye, aur usko turant
logged-in bhi karna hai, ye endpoint wahi karta hai — pending-then-assign ka
extra round-trip skip karke. (`POST /users` ke ulat, jo account banata hai par
login nahi karwata.)
```json
{ "name": "Priya Finance", "email": "priya@example.com", "password": "password123", "role": "finance_ops" }
```
**Auth header chahiye**: `Authorization: Bearer <admin ka accessToken>` — bina
admin token ke `401`, admin ke alawa kisi aur role se try karo toh `403`.
**`role` yahan required hai aur real choice hai** (`admin`/`sales_rep`/
`sales_manager`/`finance_ops` mein se koi bhi) — signup jaisa hi ab, bas
admin-authenticated.
**`customerId` field yahan hai hi nahi**: `customer_portal` role isse ban hi
nahi sakta (validation `400` degi) — portal users ka password hota hi nahi
(magic-link-only login), aur unhe kisi customer se link karna hota hai. Wo
linking `POST /customers/{id}/portal-invite` karta hai (customerId **URL ke
path se** aata hai, body se nahi) — ya `POST /users` bhi customerId le sakta
hai. Isliye is naye "register + login" endpoint ko customerId janna hi nahi
padta — customer-linking ek alag, dedicated flow hai.
Response `signup` jaisa hi hai (`accessToken`, `refreshToken`, `user` role samet).

### `POST /auth/login`
**Kyun banaya**: standard credential-based session — internal staff ka har din ka entry point.
```json
{ "email": "admin@dealflow360.com", "password": "password123" }
```
**Sabse pehle ye call karo**:
```json
{ "success": true, "message": "Login successful.", "data": { "accessToken": "...", "refreshToken": "..." } }
```

**Response mein `user` object hi NAHI hota** (signup/register se yahi sabse
bada fark hai) — jis credentials se login kiya, uska role toh caller ko already
pata hai, response mein dobara batane ki zaroorat nahi (aur isse ek aur jagah
role/name/email leak hone se bach jaata hai). Internally JWT payload mein role
**hamesha** hota hai (RBAC usi se chalta hai) — sirf response body mein nahi
hai. UI ko naam/role dikhana ho toh `GET /auth/me` alag se call karo.

**`role` optional field (request mein)**: agar bhejo, ye **trust nahi hai, sirf sanity-check**
hai — "main admin console mein login karna chahta tha" jaisa client-side hint.
```json
{ "email": "admin@dealflow360.com", "password": "password123", "role": "admin" }
```
Password galat ho toh generic `401 "Invalid email or password"` milta hai (role
sahi ho ya galat — pehle password check hota hai). Password sahi ho par `role`
account ke actual role se match na kare, tabhi `403` milta hai — **kabhi bhi
password-verify se pehle role check nahi hota**, warna ek attacker "email X ka
role kya hai" pata laga sakta bina password jaane (enumeration). JWT mein jo
role jaata hai wo hamesha DB ka **actual** role hota hai, client ka bheja hua
`role` kabhi trust nahi hota.

### `POST /auth/bootstrap-admin`
**Kyun banaya**: `POST /users` aur `POST /auth/register` (jo real roles bana
sakte hain, `admin` samet) khud admin-only hain — matlab **pehla admin** kahin
se bhi normal flow se nahi ban sakta (chicken-and-egg), aur `/auth/signup` ab
sirf `pending` banata hai, `admin` kabhi nahi. Ye endpoint isi gap ko band
karta hai — unauthenticated, par sirf tab tak jab tak **koi admin exist nahi
karta** (`User.countByRole(admin)`), pehli successful call ke baad hamesha ke
liye self-disable ho jaata hai (403).
```json
{ "name": "First Admin", "email": "admin@dealflow360.com", "password": "password123" }
```

### `POST /auth/refresh`
**Kyun banaya**: access token sirf 15 minute chalta hai (`ACCESS_TOKEN_TTL_JWT`) —
uske expire hone ke baad user ko dobara password daalne ki zaroorat na pade,
isliye ek longer-lived (7 din) refresh token se naya access token mil jaata hai.
```json
{ "refreshToken": "<login/signup response se mila refreshToken>" }
```
Response `login` jaisa hi shape hai — sirf `{accessToken, refreshToken}`, koi `user` nahi:
```json
{ "success": true, "message": "Token refreshed — old refresh token revoked.", "data": { "accessToken": "...", "refreshToken": "..." } }
```
**`AuthGuard` kyun nahi lagi is route pe**: iska poora point hi ek **expired**
access token ko renew karna hai — agar valid access token maangte toh ye
circular ho jaata (jiska token expire ho chuka hai wahi toh yahan aata hai).
Security boundary yahan `AuthGuard` nahi, refresh token ki apni DB-backed
validity check hai.

**Rotation**: har successful refresh purane refresh token ko turant revoke kar
deta hai aur naya issue karta hai (response mein naya `refreshToken` milega).

**Reuse/theft detection**: agar wahi purana (already-rotated) refresh token
**dobara** bheja jaaye, ye sirf "stale" nahi maana jaata — iska matlab hai ya toh
koi stolen token replay kar raha hai, ya legitimate client ka storage kahin
clone/leak ho gaya. Aisi situation mein server is **user ke saare** refresh tokens
revoke kar deta hai (`errorCode: "REFRESH_TOKEN_REUSE_DETECTED"`) — thief ka
session bhi turant mar jaata hai, legitimate user ko bas dobara login karna
padta hai. Ye sirf **rotation**-wale revoke pe apply hota hai — ek `logout`
kiya hua token dobara bhejne pe sirf generic `REFRESH_TOKEN_INVALID` milta hai
(theft-alarm nahi), kyunki logout us row ko **delete** karta hai, revoke nahi —
verified: rotated-purana-token → theft-response + naya token bhi invalid ho gaya;
logout-wala token → plain invalid, koi family-wide revoke nahi.

### `POST /auth/logout`
**Kyun banaya**: session khatam karne ka explicit tareeka.
```json
{ "refreshToken": "<optional — agar client ke paas hai toh bhejo>" }
```
**Body optional kyun**: access token stateless JWT hai — server pe usko "clear"
karne ko kuch hai hi nahi, wo apne aap 15 min mein expire ho jaata hai. Lekin
`refreshToken` bhejo toh usse turant revoke kar diya jaata hai — warna ek leaked
refresh token "logout" ke baad bhi naye access token issue karta rehta, jo
"logout" ka matlab hi khatam kar deta. Client ki apni zimmedari hai ki wo apne
stored `accessToken`/`refreshToken` khud discard kar de.

### `GET /auth/me`
**Kyun banaya**: frontend ko page-load pe pata chalna chahiye "kaun logged in hai"
bina khud JWT decode kiye.
**Params kyun nahi**: sirf logged-in user ka pata chalna hai, kuch aur poochne ki
zaroorat nahi.
**Response fresh DB se aata hai, JWT se nahi**: agar admin ne 5 min pehle iska
naam change kiya ho, `/me` turant wahi naya naam dikhayega (JWT ke stale claims
pe depend nahi karta).
```json
{ "success": true, "message": "Current session's user profile.", "data": { "user": { "id": "...", "name": "...", "email": "...", "role": "sales_rep", "createdAt": "...", "updatedAt": "..." }, "effectivePermissions": ["dashboard:read", "quotations:create", "..."] } }
```
**`effectivePermissions`**: is exact role ko config/permissions.js se milne
waali saari permission-keys (REAL role ho toh `keysForRole(role)`, `custom_role`
ho toh us `CustomRole` row ki apni list) — frontend nav/route/button gating
isi field se hoti hai, ek doosri hand-maintained list se nahi, isliye backend
mein koi permission badle toh frontend automatically sync rehta hai.

**`customerId` field yahan (aur `GET /users` mein bhi) nahi dikhta** kisi bhi
internal role (`admin`/`sales_rep`/`sales_manager`/`finance_ops`) ke liye —
wo column sirf `customer_portal` role ke liye meaningful hai (kis customer se
account linked hai), baaki sab pe hamesha `null` hi hota, isliye ek `customer_portal`
user ke response mein hi `customerId` field aata hai, kisi aur mein bilkul nahi.

**Password kabhi nahi milta, hashed bhi nahi** — kisi legitimate client ko
password wapas chahiye hi nahi hota (login sirf ek baar hota hai, uske baad
access/refresh token se hi kaam chalta hai), aur agar response kahin leak ho
(logging, XSS, proxy) toh hash bhi offline cracking ke liye kaam ka data hota
hai. Isliye `UserEntity.toJSON()` `passwordHash` ko hamesha strip karta hai —
har response mein, sirf yahan nahi.

### `POST /auth/portal/request-link`
**Kyun banaya**: portal customers ke paas password hi nahi hota (support burden
kam karne ke liye) — inhe login karne ka alternate, no-password tareeka chahiye.
```json
{ "email": "acme@example.com" }
```
Response **hamesha same generic message** deta hai (email exist kare ya na kare)
— agar mila toh `data.link` bhi milega (demo ke liye, real email delivery nahi hai).

**Self-service account creation**: agar us email se ek `Customer` record exist
karta hai par uska koi linked `customer_portal` User abhi tak nahi bana (admin ne
`POST /customers/{id}/portal-invite` nahi chalaya), toh ye endpoint use **yahin
lazily create kar deta hai** — customer khud apna email de ke pehli baar mein
hi apna portal account activate kar sakta hai, admin invite ka wait nahi karna
padta. `customerId` client se kabhi input nahi hota (na yahan, na kahin bhi
portal account banane mein) — hamesha matched `Customer` record se hi
server-side resolve hota hai, taaki koi khud ko kisi aur customer se attach na kar sake.

### `GET /auth/portal/verify`
**Kyun banaya**: magic-link flow complete karta hai — one-time token ko session mein badalta hai.
**GET kyun, POST kyun nahi**: ye link seedha email/SMS mein click hone ke liye
bana hai (ek URL), form-submit ke liye nahi — isliye token query param mein hai, body mein nahi.
Query: `?token=<link se mila raw token>`

---

## Users (admin-only)

### `POST /users`
**Kyun banaya**: `sales_manager`/`finance_ops`/`admin` roles self-signup se nahi
ban sakte (security boundary) — kisi ko toh pehla admin account banana hi padega,
aur usके baad admin hi baaki privileged roles provision karega.
```json
{ "name": "Manager One", "email": "manager@example.com", "role": "sales_manager", "password": "password123" }
```
`role: "customer_portal"` ho toh `password` mat bhejo (portal users password se login nahi karte), iske bajaye:
```json
{ "name": "Acme Portal", "email": "acme@example.com", "role": "customer_portal", "customerId": "cmxxxxxxxxxxxxxxxxxxxxxxx" }
```
**`customer_portal` ke liye do paths hain, dono valid, alag purpose**: ye `POST /users` wahi hai jab aapke paas already `customerId` hai (jaise ek customer detail page se navigate kar rahe ho) — internal-staff-roles ke liye ye hi "real" path hai. Portal-specific onboarding ke liye `POST /customers/{id}/portal-invite` behtar hai (customerId path se aata hai, idempotent, existing portal user ke liye dobara invite nahi karta) — naya customer_portal user banate waqt usi ko prefer karo.

**`sales_manager` bhi ye endpoint hit kar sakta hai ab — par sirf `role: "sales_rep"` ke saath**:
```json
{ "name": "New Rep", "email": "newrep@example.com", "password": "password123", "role": "sales_rep" }
```
Koi aur `role` value (`sales_manager`, `finance_ops`, `admin`, `customer_portal`) bhejo toh `403 SALES_REP_ONLY` — ye ek alag, narrow permission hai (`users:assign_role:sales_rep_only`), `users:manage` ka partial-access nahi. Naya rep directly onboard karne ke liye ye hi manager ka tareeka hai (existing pending user ko promote karne ke liye `PATCH /users/{id}` neeche dekho).

### `GET /users`
**Kyun banaya**: admin ko poore staff ka overview chahiye (kaun kis role mein hai).
Query (optional): `?page=1&limit=20&role=sales_manager` — `role` se filter karke "abhi kaun manager hai" jaisa audit ho sakta hai.

### `PATCH /users/{id}`
**Kyun banaya**: admin ka **ongoing** re-provisioning tool — kisi already-created
user ko promote karna (`sales_rep` → `sales_manager`), reassign karna
(`finance_ops`), ya naam/email theek karna. `PATCH /users/{id}/role` (upar,
"role assignment" section) se alag — wo sirf `pending` (fresh self-signup) →
real-role ek-baari transition ke liye hai; ye endpoint kisi bhi **already-provisioned**
user pe kaam karta hai, aur `admin` bhi ek valid target role hai yahan (kyunki
khud endpoint hi admin-only hai).
```json
{ "role": "sales_manager" }
```
`name`/`email` bhi (alag ya saath mein) bhej sakte ho — kam-se-kam ek field
required hai. Password kabhi is endpoint se nahi badalta. `role: "custom_role"`
bhejte waqt `customRoleId` bhi chahiye (`GET /roles` se, neeche "Roles" section).

**Target user abhi `pending` hai? Ye bhi ab instant nahi, invitation banta hai**
— same jaisa `PATCH /users/{id}/role` upar karta hai (`201`, `{invitation}`,
target ko khud accept karna padta hai). Ye check role-VALUE pe nahi, target ki
**current** state pe hai — matlab is endpoint se bhi custom_role invite ho
sakta hai (Pending Queue ka simpler `PATCH /{id}/role` sirf 5 real roles tak
limited hai, custom role sirf yahin se). Baaki poora section (last-admin guard,
audit log) sirf tab lagu hota hai jab target **already** koi real/custom role
rakhta ho (pending nahi) — us case mein sab kuch neeche jaisa hi, bilkul instant.

**Last-admin guard**: agar target user abhi `admin` hai aur aap unka role kuch
aur set kar rahe ho, aur system mein **sirf ek hi** admin bacha hai, request
`409 LAST_ADMIN` deti hai — platform kabhi zero-admin state mein nahi ja
sakta (`bootstrap-admin` ke "pehla admin banane" guard ka reverse mirror).

Har real role-change `AuditLog` mein `action: "role_changed"` ke saath likha
jaata hai (`reason` mein old→new dono).

**`sales_manager` bhi ye endpoint hit kar sakta hai — bahut restricted**:
sirf `{"role": "sales_rep"}` (koi aur value → `403 SALES_REP_ONLY`), **aur**
sirf agar target user ka CURRENT role already `sales_rep` ya `pending` hai —
ek existing `admin`/`finance_ops`/`customer_portal` account ko manager touch
hi nahi kar sakta, role field ho ya `name`/`email` hi kyun na ho (`403
SALES_REP_ONLY`). Yani manager sirf "ek naya/pending user ko sales_rep
banao" ya "already sales_rep hai, uska naam/email theek karo" kar sakta hai —
kisi bhi privileged account ko chhoo nahi sakta.

---

## Role Invitations

Har logged-in user ka apna "role offer" inbox — header ke notification bell
(golden bell, olive-green circle) yahi teen routes poll/call karta hai. **In
teeno routes pe koi `PermissionGuard` nahi hai** (sirf `AuthGuard`) —
authorization boundary yahan ek role-list nahi, ownership hai: invitation
`req.user.id` ka apna hona chahiye, warna `403`. Ye jaan-boojh kar hai — ek
`role: "pending"` account ke paas config/permissions.js mein koi permission
map hoti hi nahi, phir bhi unhe apna inbox dekhna hai.

### `GET /role-invitations/mine`
**Kyun banaya**: bell ka poll target — caller ke apne saare **pending**
invitations (accepted/declined kabhi nahi aate).
```json
{ "success": true, "data": { "invitations": [ { "id": "...", "userId": "...", "role": "sales_rep", "customRoleId": null, "invitedById": "...", "status": "pending", "createdAt": "...", "respondedAt": null } ] } }
```

### `PATCH /role-invitations/{id}/accept`
**Kyun banaya**: "role milega" ka asli moment — bell mein tick click karna.
Body nahi chahiye (id URL se aata hai). DB mein role turant lagta hai
(`role: "custom_role"` ho toh `customRoleId` bhi), aur **isi user ke baaki
saare pending invites auto-`declined`** ho jaate hain (ek saath do invite bhej
diye ho toh, jo accept hua wahi jeeta).
```json
{ "success": true, "data": { "accessToken": "...", "refreshToken": "..." } }
```
**Response mein `user` nahi, sirf fresh tokens hain — ye jaan-boojh kar hai,
aur critical hai**: caller ka currently-active `accessToken` abhi bhi uska
**OLD** role carry karta hai (JWT claims trust hote hain, koi per-request DB
lookup nahi hota — dekho `GET /auth/me` ka note). Agar client naya token
turant store na kare, accept ke turant baad bhi har DOOSRA permission-gated
route agle 15 minute tak `403` deta rehta (bug jo verification ke dauraan
mila aur yahi fix se theek hua) — isliye response `login`/`refresh` jaisa hi
tokens-only shape deta hai; frontend inhe store karke phir `GET /auth/me` se
naya profile fetch karta hai.

Kisi aur ka invitation accept karne ki koshish → `403`. Already accepted/declined
invite dobara accept karne ki koshish → `409 INVITATION_ALREADY_RESOLVED`.

### `PATCH /role-invitations/{id}/decline`
**Kyun banaya**: bell mein "x" click karna — offer mana karna. Body nahi
chahiye. User row bilkul touch nahi hota, role `pending` hi rehta hai (admin
chahe toh dobara koi aur invite bhej sakta hai).
```json
{ "success": true, "data": { "invitation": { "id": "...", "status": "declined", "...": "..." } } }
```

---

## Roles (admin-only, custom-role management)

Admin ko naya role banane ke liye **coding nahi chahiye** — ek naam/label do,
existing generic permission-keys mein se checklist tick karo. Ye role kabhi
approval-chain approver (manager/finance jaisa) ya customer-portal jaisa alag
surface nahi ban sakta — wo hardcoded business logic maangte hain, generic
role sirf read/write/config-style capabilities tak simit hai.

### `POST /roles`
```json
{ "name": "auditor", "label": "Auditor", "permissions": ["audit-log:read", "dashboard:read", "products:read"] }
```
`name` — lowercase letters/digits/underscores, 2-40 chars, unique (409 warna).
`permissions` ki har entry `GET /roles`'s `eligiblePermissions` mein se hi ho
sakti hai (validation `400` degi warna) — `quotations:*`/`approvals:*`/`users:*`
yahan kabhi valid nahi (dekho `config/permissions.js`'s `CUSTOM_ROLE_ELIGIBLE_KEYS`).

### `GET /roles`
**Kyun banaya**: `RolesConfig.jsx` (admin ka "Roles" page) ek hi call mein
poori picture chahti hai.
```json
{ "success": true, "data": { "systemRoles": [ { "name": "admin", "label": "Admin", "isSystem": true }, "..." ], "customRoles": [ { "id": "...", "name": "auditor", "label": "Auditor", "permissions": ["..."], "userCount": 2 } ], "eligiblePermissions": ["products:read", "..."] } }
```
`systemRoles` — 5 fixed roles, read-only reference (khud DB rows nahi, Prisma enum hain). `customRoles` — actual manageable rows, `userCount` samet.

### `PATCH /roles/{id}`
`label` aur/ya `permissions` update — kam se kam ek required.

### `DELETE /roles/{id}`
**Koi user abhi bhi assigned ho toh `409 ROLE_IN_USE`** — pehle unhe kisi aur
role mein move karo (`PATCH /users/{id}`), phir delete karo.

---

## Products

### `POST /products`
**Kyun banaya**: quotation banane se pehle catalog ka exist karna zaroori hai —
ye poori catalog ki entry point hai.
```json
{
  "name": "Laptop Pro 14", "category": "hardware", "price": 1200, "unit": "each",
  "taxPercent": 15, "description": "14-inch business laptop",
  "isSubscription": false, "quantityOnHand": 40,
  "variants": [
    { "attribute": "Color", "value": "Blue", "extraPrice": 0 },
    { "attribute": "Color", "value": "Black", "extraPrice": 0 }
  ]
}
```
Subscription product ho toh `isSubscription: true` ke saath `recurringCycle` **zaroori** (`monthly`|`quarterly`|`yearly`):
```json
{ "name": "Care Plan 2yr", "category": "services", "price": 46, "unit": "each", "isSubscription": true, "recurringCycle": "monthly" }
```

### `GET /products`
**Kyun banaya**: rep ko quotation banate waqt catalog browse/search karna hota hai.
Query (sab optional): `?page=1&limit=20&category=hardware&q=laptop`

### `GET /products/{id}`
**Kyun banaya**: list view mein sirf summary fields hote hain (ARCHITECTURE.md §8.3
ka list-shaped projection rule) — variants/pricelists ki full detail chahiye toh
ye alag endpoint hai.
**Body kyun nahi**: `{id}` hi poora batata hai kaunsa product chahiye.

### `PATCH /products/{id}`
**Kyun banaya**: price/tax/description waqt-waqt pe badalte hain — poori product
dobara bhejni na pade, isliye partial update.
```json
{ "price": 1250, "taxPercent": 18 }
```

### `DELETE /products/{id}`
**Kyun banaya**: discontinued product ko catalog se hatana hai.
**Soft-delete kyun (hard-delete nahi)**: ye product purani quotations mein
already reference ho sakta hai (FK) — hard-delete se history/audit trail toot
jaata. Isliye `isActive=false`.
**Body kyun nahi**: `{id}` + action (delete) — bas itna hi chahiye.

---

## Pricelists

### `PUT /pricelists`
**Kyun banaya**: har tier/currency ke liye product ka price alag ho sakta hai (discount/override).
**PUT kyun, POST kyun nahi**: (productId, tier, currency) combination naturally
unique hai — same combo dobara bhejna admin ke liye "is tier ka price update
karo" jaisa lagta hai, "naya duplicate row banao" jaisa nahi — isliye upsert semantics.
```json
{ "productId": "cmxxxxxxxxxxxxxxxxxxxxxxx", "tier": "gold", "currency": "USD", "adjustmentType": "percent_off", "adjustmentValue": 10 }
```
(`adjustmentType: "none"` ho toh `adjustmentValue` mat bhejo, warna required hai)

### `GET /pricelists`
**Kyun banaya**: admin ko existing overrides audit/verify karne hote hain.
Query: `?page=1&limit=20&productId=cmxxx...&tier=gold`

### `DELETE /pricelists/{id}`
**Kyun banaya**: ek tier-specific override hataana hai — hatne ke baad base
`Product.price` wapas apply hoga.
**Body kyun nahi**: `{id}` kaafi hai.

---

## Discount Tiers (risk-score config)

### `GET /discount-tiers/config`
**Kyun banaya**: admin/manager ko edit karne se pehle current thresholds dekhne hote hain.
**Body kyun nahi**: ye singleton config hai, poori API mein sirf ek hi row hai — kuch filter karne ki zaroorat nahi.

### `PUT /discount-tiers/config`
**Kyun banaya**: poora blended-risk-score engine isi config pe depend karta hai.
**Ek hi endpoint dono tables ke liye kyun**: tier ceilings, category ceilings,
aur escalation threshold — teeno admin ke liye **ek hi logical decision**
("discount policy set karna") hain, mockup mein bhi ek hi "Save configuration"
button hai — do alag API calls se inconsistent state ban sakta tha (ek save ho
jaaye, doosra fail ho jaaye).
```json
{
  "tierCeilings": [
    { "tier": "bronze", "maxDiscount": 5 }, { "tier": "silver", "maxDiscount": 10 }, { "tier": "gold", "maxDiscount": 15 }
  ],
  "categoryCeilings": [
    { "category": "hardware", "maxDiscount": 15 }, { "category": "services", "maxDiscount": 10 }
  ],
  "financeEscalationThreshold": 5
}
```

---

## Quotations

### `GET /quotations/discount-check`
**Kyun banaya**: rep discount type kar raha ho tabhi turant batana hai "OK hai
ya OVER hai" — poori quotation banane/save karne ka wait nahi karna chahiye.
Isliye ye alag, DB-write-free endpoint hai (RISK_SCORE.md ka "live check" design).
Query: `?productId=cmxxx&customerId=cmxxx&discountPercent=18`

### `POST /quotations`
**Kyun banaya**: poore deal ka starting point.
```json
{
  "customerId": "cmxxxxxxxxxxxxxxxxxxxxxxx",
  "lines": [
    { "productId": "cmxxxxxxxxxxxxxxxxxxxxxxx", "qty": 2, "discountPercent": 12 },
    { "productId": "cmyyyyyyyyyyyyyyyyyyyyyyy", "qty": 1, "discountPercent": 18 }
  ]
}
```
**`unitPrice` field kyun nahi hai**: jaan-boojhkar — server khud `Product.price`
+ `PriceList` se resolve karta hai. Client agar price bhej sakta, toh discount
validation hi bekaar ho jaati (galat price pe discount check karne ka koi
matlab nahi) — isliye ye field schema mein hai hi nahi.

Subscription line: `{ "productId": "cmxxx...", "qty": 1, "lineType": "subscription", "subscriptionPlanId": "cmzzz..." }`

### `GET /quotations`
**Kyun banaya**: rep/manager ko apna pipeline/kanban dekhna hota hai.
Query: `?page=1&limit=20&status=pending_approval`

### `GET /quotations/{id}`
**Kyun banaya**: full detail (lines, risk snapshot) chahiye — list mein sirf summary hoti hai.

### `GET /quotations/{id}/upsell-suggestions`
**Kyun alag endpoint hai** (quotation detail ke andar embed nahi kiya): ye ek
alag concern hai (recommendation engine) jo cart badalte hi dobara compute
karna padta hai — agar quotation detail ke response mein hi bake hota, toh har
quotation fetch pe upsell bhi recompute hota chahe zaroorat ho ya na ho.

### `GET /quotations/{id}/messages`
**Kyun banaya**: PS — "Sales Rep responds to customer negotiation requests".
Ye wahi `NegotiationMessage` thread hai jo portal customer likhta hai — rep ka
side, taaki dekh sake customer ne kya poocha/counter kiya.
**Body kyun nahi**: `{id}` hi poora batata hai kaunsi quotation ka thread chahiye.

### `POST /quotations/{id}/messages`
**Kyun banaya**: sirf padhna kaafi nahi — rep ko actually **respond** karna hai.
```json
{ "comment": "I can offer 5% more if you commit to 2 units" }
```
(`quotationLineId` optional — specific line pe reply karna ho toh)

### `PATCH /quotations/{id}/lines`
**Kyun banaya**: rep ko submit se pehle lines revise karni hoti hain (qty/discount badalna, product add/remove) — poori quotation dobara banani na pade.
```json
{ "lines": [ { "productId": "cmxxx...", "qty": 3, "discountPercent": 8 } ] }
```
`draft` mein chalta hai (normal build-the-quote case), **aur bhi** `approved`/`sent`/`negotiation` mein — ye renegotiation case hai: customer ke comment/counter-discount ke jawab mein rep line badalta hai. In teeno mein se kisi mein edit karo toh quotation **wapas `draft` mein reset ho jaata hai** isi call mein — taaki `POST /submit` (bina kisi change ke) poora risk+approval engine dobara chalaye, ek dedicated "resubmit" ya alag "renegotiation approval" path ki zaroorat hi nahi. `pending_approval`/`rejected`/`confirmed` mein edit allowed nahi (409) — approval mein atki ya already-confirmed quotation chupke se nahi badal sakte (rep/admin ke liye).

**`sales_manager` ke liye bilkul alag rule hai**: sirf `pending_approval` mein chalta hai (baaki sab statuses mein 409) — **aur** sirf agar us quotation ke liye ek pending manager-level `ApprovalRequest` exist karta ho (unki apni review queue mein hai). Ye "approve/reject karne se pehle discount thoda adjust karo" wala case hai — status `pending_approval` hi rehta hai (draft mein reset nahi hota, ApprovalRequest bhi wahi rehta hai), sirf lines badalti hain aur **risk score turant dobara compute hota hai** (`blendedRiskScore`/`riskLevel`/`lineRiskSnapshot` refresh). Agar manager ka edit risk ko high band mein le jaaye, koi turant naya finance-level `ApprovalRequest` nahi banta — par jab manager apne is (ab bhi wahi) pending request pe `approve` karega, us waqt ka `riskLevel` live padha jaata hai, toh escalation apne aap sahi ho jaata hai.

### `POST /quotations/{id}/submit`
**Kyun banaya**: risk-score compute + approval-routing ek explicit action hai — rep pehle draft banaye, discount-check se test kare, phir jab ready ho tabhi submit kare.
**Body kyun nahi**: ye "compute karo aur route karo" trigger hai — quotation mein
already saari lines/customer info hai jo chahiye. Client ko kuch pass karne ki
zaroorat nahi (aur allow bhi nahi kiya — nahi toh koi apna risk score khud bhej sakta tha).

---

## Approvals

**Admin ka role yahan pe**: `GET /approvals`/`GET /approvals/{id}` admin ke liye bhi khule hain (unscoped — poori queue dikhti hai, sirf apni assigned nahi), oversight/audit ke liye. Par `approve`/`reject`/`return` teeno **admin ke liye 403** hain — admin ki approval sirf real `sales_manager`/`finance_ops` ka substitute kabhi nahi ban sakti (neeche `admin-note` dekho, wahi hai admin ka asli approval-related action).

**Sequencing + mutual-exclusion, dono directions live-verified** (finance_ops
workflow task): `sales_manager` sirf `level: "manager"` rows pe act kar sakta
hai (finance-level pe 403), `finance_ops` sirf `level: "finance"` pe (manager-level
pe 403). "Finance manager-approval se pehle apni row pe act nahi kar sakta" ke
liye koi runtime check nahi hai — usse bhi strong guarantee hai: finance-level
`ApprovalRequest` row khud hi tab tak exist nahi karti jab tak manager apni
row approve na kare, toh act karne ko kuch hai hi nahi.

### `GET /approvals`
**Kyun banaya**: manager/finance ko apni pending queue dekhni hoti hai.
Query: `?page=1&limit=20&status=pending&level=manager`

### `GET /approvals/{id}`
**Kyun banaya**: decide karne se pehle poora context chahiye (risk breakdown, kis line ne limit toda, audit history).

### `POST /approvals/{id}/approve`
**Kyun 3 alag endpoints (approve/reject/return), ek generic "act" nahi**: teeno
ka **alag effect** hota hai (escalate-ya-finalize vs quotation reject vs wapas
draft mein bhejna) aur **alag validation** (reject/return mein reason zaroori,
approve mein optional) — ek hi endpoint mein `action` field se ye sab karna
confusing aur error-prone hota (galat action string bhejne pe kya hoga?).
```json
{ "reason": "Looks fine, approved" }
```
(`reason` yahan optional)

### `POST /approvals/{id}/reject`
```json
{ "reason": "Discount way above policy for this customer" }
```
(`reason` **required** — PS: "har rejection traceable hona chahiye")

**Do alag outcomes, ek hi endpoint se**: agar ye quotation **pehle kabhi approved nahi hui** (ye uska pehla-hi submission tha), reject deal ko poora kill kar deta hai — status `rejected`, response `{"rolledBack": false}`. Agar ye ek **renegotiation resubmit** ka reject hai (quotation pehle kisi round mein approved ho chuki thi, phir rep/customer ne kuch badla aur dobara approval chain se guzri), toh iski jagah quotation **wapas us pehle-approved state pe roll back** ho jaata hai — lines + status dono, `status: "approved"` (customer abhi bhi dekh/negotiate/confirm kar sakta hai), response `{"rolledBack": true}`. Ek declined renegotiation ask se poora deal nahi marta.

### `POST /approvals/{id}/return`
```json
{ "reason": "Please add a justification note for the discount" }
```
(`reason` **required**)

### `POST /approvals/{id}/admin-note` (admin-only)
**Kyun banaya**: admin ko approval queue mein "kuch karna" hai — par jaan-boojhkar
`approve`/`reject`/`return` nahi, kyunki admin ka action never manager/finance ki
real approval ka substitute nahi ban sakta (dual-approval governance ka poora
point hi ye hai ki koi ek super-role akele dono levels satisfy na kar sake).
Ye endpoint admin ko sirf ek **note** chhodne deta hai — deal ko unblock karne
ya context dene ke liye ("customer long-standing hai, mujhe theek lagta hai,
please proceed") — jo `AuditLog` mein likha jaata hai aur real approver ko
`GET /audit-log?entityType=ApprovalRequest&entityId=...` se dikhta hai.
```json
{ "note": "Reviewed — long-standing gold account, looks fine. Please proceed." }
```
`ApprovalRequest.status` **kabhi** nahi badalta — kisi bhi status (pending ya
already resolved) pe chal sakta hai, kyunki ye sirf ek audit-trail entry hai,
state transition nahi.

---

## Warehouses
**`admin` aur `finance_ops` dono ke paas full CRUD + stock hai** (`warehouses:config`
— finance_ops add kiya gaya, warehouse/inventory management explicitly unka
kaam hai). `sales_manager` sirf read-only (`warehouses:read`) hai.

### `POST /warehouses`
**Kyun banaya**: fulfillment split algorithm ko kaam karne ke liye pehle physical
locations + unki cost-weighting configure honi chahiye.
```json
{ "name": "Main Warehouse", "shippingCostWeight": 2 }
```

### `GET /warehouses`
**Kyun banaya**: admin ko sab warehouses ka overview chahiye. Chhota, bounded collection hai — pagination nahi (poora fetch hota hai).

### `PATCH /warehouses/{id}`
```json
{ "shippingCostWeight": 3.5 }
```

### `DELETE /warehouses/{id}`
Soft-delete — purani fulfillment history preserve rehti hai.

### `PUT /warehouses/{id}/stock`
**Kyun alag endpoint hai warehouse CRUD se**: stock ek (warehouse × product)
many-to-many relationship hai jo warehouse ki apni metadata (naam, cost-weight)
se **kahin zyada baar** badalta hai — isliye apna alag sub-resource.
```json
{ "productId": "cmxxxxxxxxxxxxxxxxxxxxxxx", "quantityOnHand": 40 }
```

### `GET /warehouses/{id}/stock`
Query: `?page=1&limit=20&productId=cmxxx...`

---

## Fulfillment
PS: sales_rep sirf apni hi quotations ka fulfillment status **padh** sakta hai
(override nahi) — `GET /fulfillment` mein rep ke liye `repId` server force karta
hai (query mein kuch bhejo ya na bhejo, koi fark nahi padta), aur
`GET /fulfillment/{quotationId}` + `/suggestion` dono quotation ka `repId` caller
se match karte hain, warna `403`.

### `GET /fulfillment`
Query: `?page=1&limit=20&status=backorder&warehouseId=cmxxx...`

### `GET /fulfillment/{quotationId}`
**Kyun banaya**: poora persisted split detail (kaunsa warehouse, kitna backorder) dekhna hai.

### `GET /fulfillment/{quotationId}/suggestion`
**Kyun `accept` se alag endpoint hai**: mockup mein "Accept Suggested Split" aur
"Manual Override" do alag buttons hain — user ko pehle algorithm ka suggestion
**dekhna** hai bina kuch commit kiye (koi stock reserve na ho sirf preview
dekhne se). Isliye ye GET hai (koi DB write nahi), `accept` alag POST hai.
Sirf `approved` status waali quotation pe kaam karta hai.

### `POST /fulfillment/{quotationId}/accept`
**Body kyun nahi**: jo suggestion abhi dikhi thi wahi persist karni hai — client
ko kuch specify karne ki zaroorat nahi (aur jaan-boojhkar allow nahi kiya —
server suggestion **dobara fresh compute** karta hai, client-echoed value trust
nahi karta, taaki koi purani/galat allocation na commit ho jaaye).

### `POST /fulfillment/{quotationId}/override`
**Kyun banaya**: PS explicitly manual override maangta hai — real duniya mein
algorithm ka suggestion hamesha sahi nahi hota (manager ko pata ho sakta hai ki
consolidation better hoga).
```json
{
  "lines": [
    { "quotationLineId": "cmxxxxxxxxxxxxxxxxxxxxxxx", "allocations": [
      { "warehouseId": "cmyyyyyyyyyyyyyyyyyyyyyyy", "qty": 10 },
      { "warehouseId": "cmzzzzzzzzzzzzzzzzzzzzzzz", "qty": 5 }
    ] }
  ]
}
```
Allocations ka total line-qty se kam ho toh baaki apne aap backorder ban jaata hai.

---

## Customers

### `POST /customers`
```json
{ "name": "Acme Corp", "email": "acme@example.com", "tier": "gold" }
```

### `GET /customers`
Query: `?page=1&limit=20&q=acme`

### `GET /customers/{id}`
### `PATCH /customers/{id}`
```json
{ "tier": "gold" }
```

### `POST /customers/{id}/portal-invite`
**Kyun alag endpoint hai** (`POST /users` reuse nahi kiya): ye do cheezein ek
saath karta hai — `customer_portal` User banana AUR turant pehla magic link
issue karna — aur **idempotent** hai (dobara call karo toh naya User nahi
banega, bas naya link mil jayega). Generic `POST /users` isse alag, simpler
contract rakhta hai (bas ek User banana).
**Body kyun nahi**: `{id}` (customer) hi poora context hai — customer ka
name/email already DB mein hai, dobara bhejne ki zaroorat nahi.

---

## Portal (sirf `customer_portal` role, apna login use karo)

**Poora module kyun alag hai** (internal `quotations` endpoints reuse nahi kiye):
trust boundary alag hai — external customer, internal staff nahi. Har route
`CustomerScopeGuard` se forcibly apne `customerId` tak scoped hai (client kuch
bhi bheje, apni quotation ke alawa kuch dikhega hi nahi).

**"My Quotations" portal page pe PDF/Excel export buttons — investigated
(customer_portal workflow task), koi security issue nahi**: ye internal
`/dashboard/reports/export.*` endpoints ko hit **nahi** karte — `frontend/src/
utils/export.js`'s `exportRowsToPdf`/`exportRowsToXlsx` poori tarah **client-side**
hain (`jsPDF`/`ExcelJS` browser mein), aur `GET /portal/quotations` se already-
fetched, already-scoped rows pe kaam karte hain. Koi extra network call hi
nahi hoti export button dabane pe. Ye ek alag, legitimate feature hai ("apni
quote list apne records ke liye export karo") — reports-access rule
("customer_portal ko dashboard/reports pe access nahi") se koi conflict nahi.

### `GET /portal/quotations`
Query: `?page=1&limit=20&status=negotiation`

**`draft` kabhi is list mein nahi aati** (customer_portal workflow task) —
rep abhi bhi numbers badal sakta hai jab tak quotation `draft` mein hai, toh
customer ko ye dikhana galat hoga. Bina filter ke list se automatically
excluded hai; `?status=draft` explicitly bhejo toh bhi khaali result milega
(error nahi — same "exist karta hai ya nahi, confirm/deny mat karo" spirit
jo cross-customer 404 mein hai).

Response ka har row **internal-only fields se saaf** hai — `repId`,
`blendedRiskScore`, `riskLevel` kabhi nahi aate (neeche detail endpoint mein
poori list dekho, wahi fields wahan bhi nahi hote).

### `GET /portal/quotations/{id}`
**Body kyun nahi**: `{id}` + apna already-known `customerId` (JWT se) — bas itna kaafi hai.

**Full line-item detail deta hai** — har line mein `product.name`, `qty`,
`unitPrice`, `discountPercent` (`Quotation.findById` ki same `include` internal
side jitni hi, kabhi summary-only nahi tha).

**Kya-kya kabhi is response mein nahi hota** (internal-only, customer_portal
workflow task mein explicitly strip kiya gaya): `repId` (kaun sa internal rep),
`blendedRiskScore`/`riskLevel`/`lineRiskSnapshot` (discount ceiling/overage —
customer ko pata chal jaata ki policy se kitna zyada maanga tha, negotiation
mein unfair leverage), `lastApprovedSnapshot` (internal rollback mechanism).
Internal `GET /quotations/{id}` (rep/manager/finance/admin ke liye) mein ye
saare fields abhi bhi hain — sirf portal response se nikalte hain.

**Do cases mein 404 (never 403, taaki existence confirm/deny na ho)**:
(1) quotation kisi **doosre** customer ki hai — verified. (2) quotation abhi
**`draft`** status mein hai (rep abhi bana raha hai, bheja nahi) — dono cases
ek jaisa 404 dete hain, caller distinguish nahi kar sakta "exist karta hai par
galat customer ka" vs "abhi visible nahi hai".

### `GET /portal/quotations/{id}/messages`
Same draft/cross-customer guard jo detail endpoint use karta hai.

### `POST /portal/quotations/{id}/comment`
```json
{ "comment": "Can we get a better price on the setup service?" }
```
(`quotationLineId` optional — specific line pe comment)

### `POST /portal/quotations/{id}/counter-discount`
```json
{ "quotationLineId": "cmxxxxxxxxxxxxxxxxxxxxxxx", "discountPercent": 18, "comment": "Need 18% please" }
```

### `POST /portal/quotations/{id}/confirm`
**Kyun `comment`/`counter-discount` se alag action hai**: ye teeno alag-alag
side-effects karte hain — comment sirf informational hai, counter-discount line
mutate karta hai, confirm **poora risk-score dobara chalata hai** aur zaroorat
pade toh approval chain bana deta hai. Ek hi endpoint mein sab milaana ambiguous
ho jaata (client kaise bataye "sirf comment karna hai ya confirm bhi")।
**Body kyun nahi**: current lines pe hi risk dobara check hota hai — kuch naya
input chahiye hi nahi.

**"dobara risk-score chalata hai" ek nuance ke saath**: agar current lines
bilkul wahi hain jo manager+finance ne already approve ki thi (koi
`counter-discount` ke baad se badla hi nahi), risk dobara compute nahi hota —
seedha `confirmed`. Warna (matlab `counter-discount` se lines badli hain)
poora risk+routing check chalta hai, zaroorat pade toh approval mein wapas
(`pending_approval`). Ye zaroori hai: warna koi genuinely high-risk (par
legitimately approved) quotation kabhi bhi seedha confirm nahi ho paata —
har confirm call pe wahi purana discount phir se threshold cross kar ke
approval mein wapas bhej deta.

---

## Upsell Rules (admin config)

### `POST /upsell-rules`
**Kyun banaya**: PS explicitly ek admin-configurable co-purchase rule maangta
hai — product khud "apne saath kya bikta hai" nahi jaanta, ye ek business
decision hai jo admin set/tune karta hai (promotions waghera).
```json
{ "sourceProductId": "cmxxxxxxxxxxxxxxxxxxxxxxx", "suggestedProductId": "cmyyyyyyyyyyyyyyyyyyyyyyy", "coPurchaseWeight": 5, "promoted": true, "minMarginThreshold": 20 }
```

### `GET /upsell-rules`
Query: `?page=1&limit=20&sourceProductId=cmxxx...`

### `DELETE /upsell-rules/{id}`

---

## Deal Health

### `POST /deal-health/scan`
**Kyun POST-triggered hai, automatic kyun nahi**: is backend mein koi
cron/scheduler infrastructure nahi hai (jaan-boojhkar skip kiya, DEAL_HEALTH
section mein documented). Isliye scan ko explicitly trigger karna padta hai —
ye endpoint isi wajah se bana hai, taaki abhi manually chala sako, aur baad mein
isi endpoint ko ek cron job se hit karke automate kar sako, detection logic
badle bina.
**Body kyun nahi**: scan poori DB pe chalta hai — client ko kuch filter/specify
karne ki zaroorat nahi.

### `GET /deal-health/alerts`
Query: `?page=1&limit=20&status=open`

### `POST /deal-health/alerts/{id}/nudge`
### `POST /deal-health/alerts/{id}/escalate`
### `POST /deal-health/alerts/{id}/resolve`
**Kyun 3 alag endpoints**: teeno ek hi alert pe **alag management decision**
hain, aur har ek apna audit-log action likhta hai (kisne nudge kiya vs kisne
escalate kiya) — traceability ke liye alag hona zaroori tha.
**Body kyun nahi**: `{id}` (alert) + kaun action le raha hai (`req.user`) — bas itna hi chahiye.

---

## Dashboard
PS: sales_rep bhi ye endpoints hit kar sakta hai (**apni hi** reports ke liye) —
manager/finance/admin ke alawa `sales_rep` bhi `dashboard:read` mein hai.

**Poora access matrix (confirmed, koi code change nahi lagi is baar)**:
`admin`/`finance_ops` — full, unscoped (sab reps/teams/products). `sales_manager`
— unscoped bhi (sab reps) — "team-scoped" maanga gaya tha, par schema mein
`teamId`/team-grouping ka koi concept hai hi nahi, toh ye graceful degradation
hai jab tak koi real team concept add na ho (naya `Team` model is task ke liye
nahi banaya gaya). `sales_rep` — apne `repId` tak strictly scoped (upar
dekho). `customer_portal` — `dashboard:read` mein hai hi nahi, **`403`**
teeno endpoints (JSON/PDF/XLSX) pe, aur `GET /audit-log` pe bhi.

### `GET /dashboard/reports`
**Kyun 3 alag endpoints hain isi data ke liye (JSON/PDF/XLSX)**: teeno ka
Content-Type aur use-case fundamentally alag hai — JSON live in-app dashboard ke
liye, PDF/XLSX bahar bhejne/share karne ke liye. Andar teeno **same**
`ReportingService.getSummary()` reuse karte hain — koi logic duplicate nahi hai,
sirf output format alag hai.
Query (sab optional): `?periodDays=30&repId=cmxxx...&status=approved&productId=cmyyy...`
**`repId` sales_rep ke liye ignore/override hota hai**: agar caller `sales_rep`
hai, server `repId` ko hamesha unke apne `user.id` pe force kar deta hai, chahe
query mein kuch bhi (ya kisi aur ka id) bheja ho — isse koi rep kisi doosre rep
ke numbers nahi dekh sakta. Manager/finance/admin ke liye `repId` optional filter
hai (na do toh saare reps ka combined data).

Response mein ab ek `scopedToSelf` boolean bhi hota hai (`true` sirf sales_rep
ke liye) — frontend ka "Your own quotations" vs "Across the whole pipeline"
label isi field se aata hai, khud se `user.role` check nahi karta (single
source of truth — `dashboard.controller.js`'s `isScopedToSelf()`).
**Verified**: `finance_ops` ka response `admin` ke bilkul same query pe
**exactly** same numbers deta hai (genuinely unscoped) — coincidence nahi.

### `GET /dashboard/reports/export.pdf`
Same query params — response ek **PDF file download** hai.

### `GET /dashboard/reports/export.xlsx`
Same query params — response ek **Excel file download** hai.

---

## Audit Log

### `GET /audit-log`
**Kyun banaya**: PS explicitly maangta hai "har approval/rejection/edit
traceable ho" — writes toh har module khud karta hai (`AuditLog.write()`), ye
endpoint sirf **read side** hai jo us data ko actually usable banata hai
(warna sirf likha hi jaata, kabhi dekha nahi ja sakta).
Query: `?page=1&limit=20&entityType=Quotation&entityId=cmxxx...`

---

## Quick real-world sequence (test karne ke liye)

Har step ke baad us response ka `accessToken` copy karke agli sab requests mein
`Authorization: Bearer <accessToken>` header mein daalna hai (koi cookie nahi hai).

1. `POST /auth/login` → `admin@dealflow360.com` / `password123` (seed data se)
2. `GET /customers` → ek customer ka `id` copy karo
3. `GET /products` → ek product ka `id` copy karo
4. `POST /auth/logout`, phir `POST /auth/login` → `rep@dealflow360.com` / `password123` (naya `accessToken` use karo ab yahan se)
5. `POST /quotations` → upar wale customerId+productId se ek quotation banao
6. `POST /quotations/{id}/submit` → response mein `id` copy karo
7. Agar `requiresApproval:true` mila → wapas admin/manager se login karke `GET /approvals` → `POST /approvals/{id}/approve`
8. `GET /fulfillment/{quotationId}/suggestion` → phir `POST /fulfillment/{quotationId}/accept`
