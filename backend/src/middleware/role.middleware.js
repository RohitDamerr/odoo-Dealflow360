const permissions = require("../config/permissions");
const CustomRole = require("../models/CustomRole");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");

// Encapsulates the permission map + the check itself — route files only ever
// see PermissionGuard.can(key), never the raw config object.
//
// Async now (was sync) — the 5 real roles' check stays a plain array
// `.includes()` (no behavior/perf change for them at all); only a
// `role: "custom_role"` user falls through to CustomRole.hasPermission(),
// which is a cache-hit Set lookup except on a cold cache (first request
// after boot, or right after an admin edits a role) — see models/CustomRole.js.
class PermissionGuard {
  static can(permissionKey) {
    return asyncHandler(async (req, res, next) => {
      const allowedRoles = permissions[permissionKey];
      if (!allowedRoles) throw new ApiError(500, `Unknown permission key: ${permissionKey}`);
      if (!req.user) throw new ApiError(403, "Insufficient permissions");

      if (allowedRoles.includes(req.user.role)) return next();
      if (req.user.role === "custom_role" && (await CustomRole.hasPermission(req.user.customRoleId, permissionKey))) {
        return next();
      }
      throw new ApiError(403, "Insufficient permissions");
    });
  }

  // For a route TWO different permission keys can both legitimately reach —
  // e.g. PATCH /users/:id: admin via the broad "users:manage", sales_manager
  // via the narrower "users:assign_role:sales_rep_only". This is still only
  // the coarse route-gate (RBAC.md's 3-layer design) — it answers "can this
  // role reach the route at all"; which key actually let them in is
  // re-derived inside the controller from req.user.role to decide how MUCH
  // they're allowed to do, not just whether they can reach it.
  static canAny(...permissionKeys) {
    return asyncHandler(async (req, res, next) => {
      const allowedRoles = new Set();
      for (const key of permissionKeys) {
        const roles = permissions[key];
        if (!roles) throw new ApiError(500, `Unknown permission key: ${key}`);
        roles.forEach((r) => allowedRoles.add(r));
      }
      if (!req.user) throw new ApiError(403, "Insufficient permissions");

      if (allowedRoles.has(req.user.role)) return next();
      if (req.user.role === "custom_role") {
        for (const key of permissionKeys) {
          if (await CustomRole.hasPermission(req.user.customRoleId, key)) return next();
        }
      }
      throw new ApiError(403, "Insufficient permissions");
    });
  }
}

module.exports = PermissionGuard;
