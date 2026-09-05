import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

// `roles` (optional array) restricts the route further — omit it for "any
// logged-in user". Route-gating here mirrors the backend's permissions.js
// (RBAC.md's 3-layer design) — this is just the first layer, client-side,
// for UX (hiding a link a role can't use); the backend re-checks everything
// itself regardless, since a client-side check is never a real security boundary.
export default function ProtectedRoute({ children, roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <div className="page">Loading…</div>;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;

  return children;
}
