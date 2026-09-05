const permissions = require("../config/permissions");
const ApiError = require("../utils/ApiError");

// Encapsulates the permission map + the check itself — route files only ever
// see PermissionGuard.can(key), never the raw config object.
class PermissionGuard {
  static can(permissionKey) {
    return (req, res, next) => {
      const allowedRoles = permissions[permissionKey];
      if (!allowedRoles) throw new ApiError(500, `Unknown permission key: ${permissionKey}`);
      if (!req.user || !allowedRoles.includes(req.user.role)) {
        throw new ApiError(403, "Insufficient permissions");
      }
      next();
    };
  }
}

module.exports = PermissionGuard;
