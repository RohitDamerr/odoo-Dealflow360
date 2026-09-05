const permissions = require("../config/permissions");
const ApiError = require("../utils/ApiError");

// Route gate — coarse check: can this role even hit this endpoint?
// Usage: router.post("/", auth, can("quotations:create"), asyncHandler(controller.create))
const can = (permissionKey) => (req, res, next) => {
  const allowedRoles = permissions[permissionKey];
  if (!allowedRoles) throw new ApiError(500, `Unknown permission key: ${permissionKey}`);
  if (!req.user || !allowedRoles.includes(req.user.role)) {
    throw new ApiError(403, "Insufficient permissions");
  }
  next();
};

module.exports = can;
