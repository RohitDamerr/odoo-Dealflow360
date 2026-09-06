// Explicit seniority ordering (index 0 = most senior), separate from Prisma's
// enum declaration order (which is unrelated and not meant to imply rank).
// NOTE: route-level access control does NOT use this — RBAC.md's design is
// deliberately flat, explicit per-route role lists (below), not "higher rank
// auto-inherits lower rank's permissions" — a sales_manager doesn't gain
// sales_rep-only routes just by outranking them, because the actual
// permissions each role needs differ in kind, not just in degree (RBAC.md §2).
// This ordering exists as documented reference/metadata (e.g. for UI display,
// or any future "is this role at least as senior as X" check) — it doesn't
// drive any `can()` decision today.
const ROLE_HIERARCHY = ["admin", "sales_manager", "sales_rep", "finance_ops", "customer_portal"];
const roleRank = (role) => ROLE_HIERARCHY.indexOf(role);

// Who can move a PENDING self-signup into a real role (users.controller.js's
// assignRole) — a second, finer-grained layer on top of "users:assign-role"
// below (same 3-layer pattern approvals:act uses: the route-level permission
// answers "can this role ever assign anyone a role at all", this matrix
// answers "which specific target roles". `admin` deliberately can't hand out
// "admin" here either — the only paths to a new admin are
// POST /auth/bootstrap-admin (first one) and an existing admin's
// POST /auth/register.
const ROLE_ASSIGNMENT_MATRIX = {
  admin: ["sales_manager", "sales_rep", "finance_ops", "customer_portal"],
  sales_manager: ["sales_rep", "customer_portal"],
  finance_ops: ["customer_portal"],
  sales_rep: ["customer_portal"],
};

// The universe of permission keys an admin-defined CustomRole (models/
// CustomRole.js — "no-code" custom roles) can ever be granted — checked by
// roles.validation.js when a role is created/edited. Deliberately EXCLUDES
// `quotations:*`, `approvals:*`, `users:*`, `portal:own`, `approvals:admin-note`
// — those are tightly coupled to hardcoded business logic keyed to the 5
// real roles' literal names (quotationScope's repId-ownership scoping,
// approvalRouting's manager/finance level-matching, ROLE_ASSIGNMENT_MATRIX,
// CustomerScopeGuard's portal surface) that a generic custom role can't
// correctly participate in without real code. A custom role only ever gets
// generic, self-contained CRUD/read capabilities.
const CUSTOM_ROLE_ELIGIBLE_KEYS = [
  "products:read", "products:write",
  "pricelists:read", "pricelists:write",
  "customers:read", "customers:write",
  "warehouses:read", "warehouses:config",
  "fulfillment:read", "fulfillment:override",
  "upsell-rules:config",
  "discount-tiers:config",
  "deal-health:read", "deal-health:act",
  "dashboard:read",
  "audit-log:read",
];

// Single source of truth for route-level RBAC — see RBAC.md §3.
// Referenced by key from routes (`can("quotations:create")`), never hardcoded
// role arrays scattered per file. Add a role to an endpoint = one line here.
module.exports = {
  ROLE_HIERARCHY,
  roleRank,
  ROLE_ASSIGNMENT_MATRIX,
  CUSTOM_ROLE_ELIGIBLE_KEYS,

  // Admin-only — CRUD on CustomRole rows themselves (modules/roles/).
  "roles:manage": ["admin"],

  "products:write": ["admin"],
  "products:read": ["admin", "sales_rep", "sales_manager", "finance_ops"],

  "pricelists:write": ["admin"],
  "pricelists:read": ["admin", "sales_rep", "sales_manager", "finance_ops"],

  "discount-tiers:config": ["admin", "sales_manager"],
  // finance_ops added — warehouse/stock management is explicitly their job
  // (finance_ops workflow task): create/read/update/soft-delete warehouses +
  // set/adjust stock, not just read them. sales_manager stays read-only here
  // (unchanged, out of scope for that addition).
  "warehouses:config": ["admin", "finance_ops"],
  "warehouses:read": ["admin", "sales_manager", "finance_ops"],

  "customers:write": ["admin"],
  "customers:read": ["admin", "sales_rep", "sales_manager", "finance_ops"],

  "upsell-rules:config": ["admin"],

  "users:manage": ["admin"],
  // Coarse gate only — "can this role ever assign anyone a role at all".
  // Which SPECIFIC target role they can hand out is the fine-grained check in
  // users.controller.js's assignRole, driven by ROLE_ASSIGNMENT_MATRIX above.
  // `finance_ops` being in this list is NOT scope-creep/a leftover grant —
  // it's exactly the narrow "assign customer_portal to a pending user" power
  // requested for finance_ops from the very first role-redesign task (see
  // ROLE_ASSIGNMENT_MATRIX.finance_ops above: `["customer_portal"]` only —
  // they can never touch sales_rep/sales_manager/admin through this, and
  // this key alone doesn't grant "users:manage" (no full directory, no
  // POST/PATCH on arbitrary users). Verified (finance_ops workflow task).
  "users:assign-role": ["admin", "sales_manager", "finance_ops", "sales_rep"],
  // Narrower than "users:manage" on purpose — a DISTINCT permission, not the
  // same one with a client-side dropdown that "just happens" to show one
  // option. Route-gate only (coarse: reaches PATCH /users/:id and POST /users
  // alongside "users:manage"); the fine-grained "role must be exactly
  // sales_rep, target's CURRENT role must already be sales_rep/pending" check
  // is in users.controller.js (assertSalesRepOnlyAllowed). sales_manager
  // literally cannot reach an admin/finance_ops/customer_portal account
  // through this — this key is what lets them reach the route at all, the
  // controller decides the rest.
  "users:assign_role:sales_rep_only": ["sales_manager"],

  "quotations:create": ["admin", "sales_rep"],
  "quotations:read": ["admin", "sales_rep", "sales_manager", "finance_ops"],
  "quotations:submit": ["admin", "sales_rep"],
  // Separate from "quotations:create" on purpose — sales_manager gets ONLY
  // this (can edit a line's discount on a quotation they're reviewing, see
  // quotation.service.js's replaceLines()'s manager-review branch), never
  // general quotation creation or messaging (those stay "quotations:create",
  // admin/sales_rep only).
  "quotations:edit-lines": ["admin", "sales_rep", "sales_manager"],

  "approvals:read": ["admin", "sales_manager", "finance_ops"],
  // Route-gate only (coarse: can this role ever act on an approval at all) —
  // which SPECIFIC level they can act on is a fine-grained, per-record check
  // in approvalRouting.service.js (RBAC.md's 3-layer design), since the same
  // action URL serves both manager- and finance-level requests.
  // `admin` is DELIBERATELY not in this list — admin has full read visibility
  // (`approvals:read` above) but approve/reject/return must come from an
  // ACTUAL sales_manager/finance_ops, never admin standing in for one. This
  // is the structural guarantee behind it: admin literally cannot reach
  // ApprovalRequest.status-changing routes at all, at the permission layer,
  // not just by convention inside the service. See "approvals:admin-note"
  // below for admin's actual approval-related capability (oversight/
  // unblocking, not a substitute approval).
  "approvals:act": ["sales_manager", "finance_ops"],
  // Admin-only. A note attached to the audit trail (visible to the real
  // approver via GET /audit-log) — never flips ApprovalRequest.status. This
  // is what "admin approves" actually means in this system: unblocking a
  // stuck deal or leaving oversight context, not satisfying the manager/
  // finance requirement itself (that always needs a real sales_manager/
  // finance_ops action, see "approvals:act" above).
  "approvals:admin-note": ["admin"],

  // sales_rep needs this too — PS: "Tracks approval status and fulfillment progress"
  "fulfillment:read": ["admin", "sales_rep", "sales_manager", "finance_ops"],
  "fulfillment:override": ["admin", "finance_ops"],

  "deal-health:read": ["admin", "sales_manager", "finance_ops"],
  "deal-health:act": ["admin", "sales_manager", "finance_ops"],

  // sales_rep included per PS: "read own reports" — DashboardController
  // force-scopes repId to the caller's own id for this role (see
  // dashboard.controller.js), so a rep can never pass ?repId=<someone else>
  // and see another rep's numbers.
  "dashboard:read": ["admin", "sales_manager", "finance_ops", "sales_rep"],

  // finance_ops included — not explicitly named in that role's task text,
  // but confirmed in-scope (finance reconciliation plausibly needs to trace
  // who-approved-what for billing disputes) — verified during the finance_ops
  // workflow task, flagged there as inferred rather than explicitly requested.
  "audit-log:read": ["admin", "sales_manager", "finance_ops"],

  "portal:own": ["customer_portal"],

  // Billing & Subscription Management
  "billing:admin": ["admin"],
};

// Non-permission-map exports that a naive "every array-valued export" scan
// would otherwise wrongly treat as a permission key's role-list.
const NON_PERMISSION_ARRAY_EXPORTS = new Set(["ROLE_HIERARCHY", "CUSTOM_ROLE_ELIGIBLE_KEYS"]);

// auth.controller.js's `me` — every permission key one of the 5 REAL roles
// (never "custom_role", that's CustomRole.permissionsFor's job) actually
// has, per this same static map. Lets the frontend drive nav/route/button
// gating off real granted permissions instead of a second, hand-maintained
// per-role array (constants/roles.js's old approach) that could drift.
// Defined after module.exports is fully built above so it can scan the
// already-complete object; only ever CALLED later (request-time), by which
// point that's a non-issue either way.
module.exports.keysForRole = function keysForRole(role) {
  return Object.entries(module.exports)
    .filter(([key, value]) => Array.isArray(value) && !NON_PERMISSION_ARRAY_EXPORTS.has(key) && value.includes(role))
    .map(([key]) => key);
};
