const jwt = require("jsonwebtoken");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");

// Encapsulates "who is this" — verifies the JWT and attaches req.user = { id, role, customerId? }.
// PermissionGuard (role.middleware.js) answers "what can they touch" separately.
class AuthGuard {
  static verify = asyncHandler(async (req, res, next) => {
    // Bearer-only — no cookie fallback. Pure JWT auth: client stores the
    // access token itself and sends it as `Authorization: Bearer <token>`.
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) throw new ApiError(401, "Not authenticated", undefined, "NOT_AUTHENTICATED");

    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      throw new ApiError(401, "Session expired or invalid, please log in again", undefined, "ACCESS_TOKEN_INVALID");
    }
    next();
  });
}

module.exports = AuthGuard;
