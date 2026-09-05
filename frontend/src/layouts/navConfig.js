import { ROLES } from "../constants/roles";

// One entry per nav link: which roles see it, matches config/permissions.js
// on the backend (the backend re-checks everything regardless — this is only
// about which links make sense to show a given role).
const ALL_INTERNAL = [ROLES.admin, ROLES.sales_rep, ROLES.sales_manager, ROLES.finance_ops];

export const NAV_LINKS = [
  { to: "/", label: "Dashboard", roles: ALL_INTERNAL },
  { to: "/quotations", label: "Quotations", roles: ALL_INTERNAL },
  { to: "/approvals", label: "Approvals", roles: [ROLES.admin, ROLES.sales_manager, ROLES.finance_ops] },
  { to: "/fulfillment", label: "Fulfillment", roles: ALL_INTERNAL },
  { to: "/deal-health", label: "Deal Health", roles: [ROLES.admin, ROLES.sales_manager, ROLES.finance_ops] },
  { to: "/customers", label: "Customers", roles: ALL_INTERNAL },
  { to: "/products", label: "Products", roles: [ROLES.admin] },
  { to: "/pricelists", label: "Price Lists", roles: [ROLES.admin] },
  { to: "/discount-tiers", label: "Discount Tiers", roles: [ROLES.admin, ROLES.sales_manager] },
  { to: "/warehouses", label: "Warehouses", roles: [ROLES.admin, ROLES.sales_manager, ROLES.finance_ops] },
  { to: "/upsell-rules", label: "Upsell Rules", roles: [ROLES.admin] },
  { to: "/users", label: "Users", roles: [ROLES.admin] },
  { to: "/audit-log", label: "Audit Log", roles: [ROLES.admin, ROLES.sales_manager, ROLES.finance_ops] },
  { to: "/portal/quotations", label: "My Quotations", roles: [ROLES.customer_portal] },
];
