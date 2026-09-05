const jwt = require("jsonwebtoken");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");

// Encapsulates "who is this" — verifies the JWT and attaches req.user = { id, role, customerId? }.
// PermissionGuard (role.middleware.js) answers "what can they touch" separately.
class AuthGuard {
  static verify = asyncHandler(async (req, res, next) => {
    const token = req.cookies?.token || req.headers.authorization?.split(" ")[1];
    if (!token) throw new ApiError(401, "Not authenticated");

    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      throw new ApiError(401, "Session expired or invalid, please log in again");
    }
    next();
  });
}

module.exports = AuthGuard;
