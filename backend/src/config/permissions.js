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

// Single source of truth for route-level RBAC — see RBAC.md §3.
// Referenced by key from routes (`can("quotations:create")`), never hardcoded
// role arrays scattered per file. Add a role to an endpoint = one line here.
module.exports = {
  ROLE_HIERARCHY,
  roleRank,
  "products:write": ["admin"],
  "products:read": ["admin", "sales_rep", "sales_manager", "finance_ops"],

  "pricelists:write": ["admin"],
  "pricelists:read": ["admin", "sales_rep", "sales_manager", "finance_ops"],

  "discount-tiers:config": ["admin", "sales_manager"],
  "warehouses:config": ["admin"],
  "warehouses:read": ["admin", "sales_manager", "finance_ops"],

  "customers:write": ["admin"],
  "customers:read": ["admin", "sales_rep", "sales_manager", "finance_ops"],

  "upsell-rules:config": ["admin"],

  "users:manage": ["admin"],

  "quotations:create": ["admin", "sales_rep"],
  "quotations:read": ["admin", "sales_rep", "sales_manager", "finance_ops"],
  "quotations:submit": ["admin", "sales_rep"],

  "approvals:read": ["admin", "sales_manager", "finance_ops"],
  // Route-gate only (coarse: can this role ever act on an approval at all) —
  // which SPECIFIC level they can act on is a fine-grained, per-record check
  // in approvalRouting.service.js (RBAC.md's 3-layer design), since the same
  // action URL serves both manager- and finance-level requests.
  "approvals:act": ["admin", "sales_manager", "finance_ops"],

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

  "audit-log:read": ["admin", "sales_manager", "finance_ops"],

  "portal:own": ["customer_portal"],
};
