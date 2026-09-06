import { ROLES } from "../constants/roles";

// One entry per nav link: which of the 5 REAL roles see it (matches
// config/permissions.js on the backend — the backend re-checks everything
// regardless, this is only about which links make sense to show).
//
// `permissionKey`, when present, is the SECOND way in: a `role: "custom_role"`
// user (models/CustomRole.js — admin-defined, no-code custom roles) never
// matches any `roles` array above (those are the 5 fixed role names), so
// AppLayout.jsx also checks their `effectivePermissions` (from GET /auth/me)
// against this key. Links with no `permissionKey` (Quotations/Approvals/
// Users/portal) are for the 5 real roles only — those keys are deliberately
// outside CUSTOM_ROLE_ELIGIBLE_KEYS (config/permissions.js), so no custom
// role could ever have them anyway.
const ALL_INTERNAL = [ROLES.admin, ROLES.sales_rep, ROLES.sales_manager, ROLES.finance_ops];

export const NAV_LINKS = [
  { to: "/", label: "Dashboard", roles: ALL_INTERNAL, permissionKey: "dashboard:read" },
  { to: "/quotations", label: "Quotations", roles: ALL_INTERNAL },
  { to: "/approvals", label: "Approvals", roles: [ROLES.admin, ROLES.sales_manager, ROLES.finance_ops] },
  { to: "/fulfillment", label: "Fulfillment", roles: ALL_INTERNAL, permissionKey: "fulfillment:read" },
  { to: "/deal-health", label: "Deal Health", roles: [ROLES.admin, ROLES.sales_manager, ROLES.finance_ops], permissionKey: "deal-health:read" },
  { to: "/customers", label: "Customers", roles: ALL_INTERNAL, permissionKey: "customers:read" },
  { to: "/products", label: "Products", roles: [ROLES.admin, ROLES.sales_rep], permissionKey: "products:read" },
  { to: "/pricelists", label: "Price Lists", roles: [ROLES.admin], permissionKey: "pricelists:read" },
  { to: "/discount-tiers", label: "Discount Tiers", roles: [ROLES.admin, ROLES.sales_manager], permissionKey: "discount-tiers:config" },
  { to: "/warehouses", label: "Warehouses", roles: [ROLES.admin, ROLES.sales_manager, ROLES.finance_ops], permissionKey: "warehouses:read" },
  { to: "/upsell-rules", label: "Upsell Rules", roles: [ROLES.admin], permissionKey: "upsell-rules:config" },
  // admin + sales_manager only — sales_rep/finance_ops keep their narrow
  // backend "users:assign-role" capability (customer_portal-only, via
  // ROLE_ASSIGNMENT_MATRIX) but no longer have a nav/page path to it; for
  // them "Customers" below is the relevant link instead. No permissionKey —
  // users:* is deliberately outside CUSTOM_ROLE_ELIGIBLE_KEYS.
  { to: "/users", label: "Users", roles: [ROLES.admin, ROLES.sales_manager] },
  { to: "/roles", label: "Roles", roles: [ROLES.admin] },
  { to: "/admin/billing/dashboard", label: "Billing Admin", roles: [ROLES.admin], permissionKey: "billing:admin" },
  { to: "/audit-log", label: "Audit Log", roles: [ROLES.admin, ROLES.sales_manager, ROLES.finance_ops], permissionKey: "audit-log:read" },
  { to: "/portal/products", label: "Products", roles: [ROLES.customer_portal] },
  { to: "/portal/browse-quotations", label: "Quotations", roles: [ROLES.customer_portal] },
  { to: "/portal/quotations", label: "My Quotations", roles: [ROLES.customer_portal] },
  { to: "/portal/billing", label: "Billing", roles: [ROLES.customer_portal] },
];
