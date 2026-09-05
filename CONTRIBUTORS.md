# Team Split — Postgres Setup + RBAC/Auth Foundation

One note before the split: `prisma/schema.prisma`, `config/permissions.js`, and
`models/User.js` are each a **single shared file** covering all 5 roles together
(that's deliberate — see `RBAC.md`'s "one module, not forked per role"
principle). So the split below is by **ownership/responsibility area**, not by
separate files per person — everyone's part lives in the same files, reviewed
and driven by the person it's assigned to.

## Kanishk — PostgreSQL Setup
- Local PostgreSQL 17 install & service
- `dealflow360` database creation
- `config/prisma.js` (Prisma Client singleton), `config/db.js` (connection)
- `prisma/schema.prisma` datasource config, initial migration (`prisma migrate dev`)

## Rohit — `admin` + `sales_manager`: schema & RBAC/Auth
- `Role` enum entries: `admin`, `sales_manager`
- `config/permissions.js` keys scoped to these two roles (`users:manage`,
  `discount-tiers:config`, `warehouses:config`, `subscription-plans:config`,
  `approvals:act:manager`, and the `admin`/`sales_manager` slots in every
  shared `*:read` key)
- Auth: internal login/signup path, admin-provisioned user creation
  (`POST /api/users`) — the only way a `sales_manager` account gets created
- E2E verification: admin allowed on `/api/users`, denied correctly on
  `sales_manager`-exclusive routes and vice versa; `/rbac-check/manager` proof

## Gaurang — `sales_rep`, `finance_ops`, `customer_portal`: schema & RBAC
- `Role` enum entries: `sales_rep`, `finance_ops`, `customer_portal`
- `config/permissions.js` keys scoped to these three roles
  (`quotations:create/submit`, `approvals:act:finance`, `fulfillment:override`,
  `billing:write`, `portal:own`, and their slots in shared `*:read` keys)
- Self-signup path (locked to `sales_rep` by design), `customerId` linkage on
  `User` for `customer_portal`, `scopeToCustomer.middleware.js`
- E2E verification: self-signup defaults correctly, `finance_ops`/`customer_portal`
  denied on manager-only routes and vice versa; `/rbac-check/finance` and
  `/rbac-check/portal` proof, including the portal password-login block test

## Shared / reviewed by all three
- `middleware/auth.middleware.js`, `middleware/role.middleware.js` (the
  generic guards every role above runs through)
- `models/User.js` / `models/Customer.js` (Prisma-backed wrapper classes)
