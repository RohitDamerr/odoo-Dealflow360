// Mirrors backend prisma/schema.prisma's Role enum exactly — keep in sync by hand
// (frontend can't import Prisma's generated client across the network boundary).
export const ROLES = {
  admin: "admin",
  sales_rep: "sales_rep",
  sales_manager: "sales_manager",
  finance_ops: "finance_ops",
  customer_portal: "customer_portal",
};

export const INTERNAL_ROLES = [ROLES.admin, ROLES.sales_rep, ROLES.sales_manager, ROLES.finance_ops];

// All 5, in the order shown on the register/login role pickers — customer
// last since it's the odd one out (no password, its own request-link flow).
export const ALL_ROLES = [...INTERNAL_ROLES, ROLES.customer_portal];

export const ROLE_LABELS = {
  admin: "Admin",
  sales_rep: "Sales Rep",
  sales_manager: "Sales Manager",
  finance_ops: "Finance / Ops",
  customer_portal: "Customer Portal",
};
