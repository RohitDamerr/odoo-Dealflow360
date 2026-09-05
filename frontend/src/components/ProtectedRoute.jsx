import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { hasPermission } from "../constants/roles";

// `roles` (optional array) restricts the route further — omit it for "any
// logged-in user". Route-gating here mirrors the backend's permissions.js
// (RBAC.md's 3-layer design) — this is just the first layer, client-side,
// for UX (hiding a link a role can't use); the backend re-checks everything
// itself regardless, since a client-side check is never a real security boundary.
//
// `requiredPermission` (optional) is the second way in — a `role:
// "custom_role"` user (models/CustomRole.js's admin-defined roles) never
// matches a `roles` array (those list the 5 fixed role names), so a route
// generic enough for a custom role to legitimately use (Products,
// Customers, Warehouses, ...) also names its config/permissions.js
// permission key here; `hasPermission` checks it against the user's
// `effectivePermissions` (from GET /auth/me).
export default function ProtectedRoute({ children, roles, requiredPermission }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <div className="page">Loading…</div>;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  if (roles && !roles.includes(user.role) && !hasPermission(user, requiredPermission)) return <Navigate to="/" replace />;

  return children;
}
