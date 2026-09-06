// Mirrors backend prisma/schema.prisma's Role enum exactly — keep in sync by hand
// (frontend can't import Prisma's generated client across the network boundary).
export const ROLES = {
  admin: "admin",
  sales_rep: "sales_rep",
  sales_manager: "sales_manager",
  finance_ops: "finance_ops",
  customer_portal: "customer_portal",
  // Self-signup's only outcome (see Register.jsx) — no permissions map to
  // this role on the backend, so a pending account sees a "waiting for role
  // assignment" screen (App.jsx's Home()) instead of the real app.
  pending: "pending",
  // Marker only, like `pending` — the real, admin-defined permission set
  // lives on the linked CustomRole (RolesConfig.jsx), fetched at login time
  // as `effectivePermissions` (AuthContext's `user`). Never in ALL_ROLES
  // (there's no fixed picker for it — RolesConfig.jsx lists real
  // CustomRole rows dynamically, not this static enum-mirror).
  custom_role: "custom_role",
};

export const INTERNAL_ROLES = [ROLES.admin, ROLES.sales_rep, ROLES.sales_manager, ROLES.finance_ops];

// The 5 real, functional roles, in the order shown on the login role picker
// (Login.jsx) — customer last since it's the odd one out (no password
// historically, its own request-link flow still exists alongside it).
// Deliberately excludes `pending` — nobody ever selects it, it's just what a
// fresh signup lands as until someone assigns a real one.
// custom_role included too — this picker is only ever a client-side sanity
// check compared against the account's real DB role AFTER password verify
// (auth.service.js's login), and every custom-role account shares the same
// literal "custom_role" enum value regardless of which specific CustomRole
// they're linked to, so one generic option here is enough (no need to fetch
// the actual CustomRole list — that endpoint is admin-only anyway, and this
// page is reached before login).
export const ALL_ROLES = [...INTERNAL_ROLES, ROLES.customer_portal, ROLES.custom_role];

// Mirrors backend config/permissions.js's ROLE_ASSIGNMENT_MATRIX — which
// target roles a given assigner's role can hand to a pending account
// (UsersList.jsx's role-assignment picker). The backend re-checks this
// regardless; this only filters what a given caller is offered in the UI.
export const ROLE_ASSIGNMENT_MATRIX = {
  admin: [ROLES.sales_manager, ROLES.sales_rep, ROLES.finance_ops, ROLES.customer_portal],
  sales_manager: [ROLES.sales_rep, ROLES.customer_portal],
  finance_ops: [ROLES.customer_portal],
  sales_rep: [ROLES.customer_portal],
};

export const ROLE_LABELS = {
  admin: "Admin",
  sales_rep: "Sales Rep",
  sales_manager: "Sales Manager",
  finance_ops: "Finance / Ops",
  customer_portal: "Customer Portal",
  pending: "Pending Assignment",
  custom_role: "Custom Role",
};

// Shared by AppLayout.jsx (nav links) and ProtectedRoute.jsx (route gating):
// does `user` have `permissionKey`? True for any of the 5 real roles whose
// `roles` array already covers them (checked by the caller first); this is
// specifically the custom_role fallback — `effectivePermissions` comes from
// GET /auth/me (backend's keysForRole/CustomRole.permissionsFor), never
// re-derived from a hardcoded frontend list.
export function hasPermission(user, permissionKey) {
  return user.role === ROLES.custom_role && !!permissionKey && (user.effectivePermissions || []).includes(permissionKey);
}
