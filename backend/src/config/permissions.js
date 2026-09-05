// Single source of truth for route-level RBAC — see RBAC.md §3.
// Referenced by key from routes (`can("quotations:create")`), never hardcoded
// role arrays scattered per file. Add a role to an endpoint = one line here.
module.exports = {
  "products:write": ["admin"],
  "products:read": ["admin", "sales_rep", "sales_manager", "finance_ops"],

  "pricelists:write": ["admin"],
  "pricelists:read": ["admin", "sales_rep", "sales_manager", "finance_ops"],

  "discount-tiers:config": ["admin", "sales_manager"],
  "warehouses:config": ["admin"],
  "subscription-plans:config": ["admin"],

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

  "fulfillment:read": ["admin", "sales_manager", "finance_ops"],
  "fulfillment:override": ["admin", "finance_ops"],

  "billing:read": ["admin", "sales_rep", "sales_manager", "finance_ops"],
  "billing:write": ["admin", "finance_ops"],

  "deal-health:read": ["admin", "sales_manager", "finance_ops"],
  "deal-health:act": ["admin", "sales_manager", "finance_ops"],

  "dashboard:read": ["admin", "sales_manager", "finance_ops"],

  "portal:own": ["customer_portal"],
};
