const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const {
  signupSchema,
  loginSchema,
  bootstrapAdminSchema,
  registerSchema,
  refreshSchema,
  logoutSchema,
  requestPortalLinkSchema,
  verifyPortalLinkQuerySchema,
} = require("./auth.validation");
const AuthController = require("./auth.controller");

const router = express.Router();
const controller = new AuthController();

router.post("/signup", RequestValidator.body(signupSchema), controller.signup);

// Admin-only — mints a user of any internal role (see config/permissions.js
// "users:manage", same permission POST /users uses). Unlike /signup, `role`
// is a real choice here; unlike POST /users, it returns a token pair right away.
router.post("/register", AuthGuard.verify, PermissionGuard.can("users:manage"), RequestValidator.body(registerSchema), controller.register);

router.post("/login", RequestValidator.body(loginSchema), controller.login);
router.post("/logout", RequestValidator.body(logoutSchema), controller.logout);
router.get("/me", AuthGuard.verify, controller.me);

// No AuthGuard on refresh — the whole point is renewing an EXPIRED access
// token, so requiring a valid one would be circular. Its own validity check
// (AuthService.refresh's own validity/reuse checks) is the security boundary here, not AuthGuard.
router.post("/refresh", RequestValidator.body(refreshSchema), controller.refresh);

// No AuthGuard — nothing to authenticate as until the first admin exists.
// Self-disabling after that (see AuthService.bootstrapAdmin); still behind
// RateLimiter.auth (mounted at the /api/auth router level in app.js).
router.post("/bootstrap-admin", RequestValidator.body(bootstrapAdminSchema), controller.bootstrapAdmin);

// Portal (customer) auth — magic link, no password. Same RateLimiter.auth
// limiter as signup/login applies (mounted once at the router level in app.js).
router.post("/portal/request-link", RequestValidator.body(requestPortalLinkSchema), controller.requestPortalLink);
router.get("/portal/verify", RequestValidator.query(verifyPortalLinkQuerySchema), controller.verifyPortalLink);

module.exports = router;
