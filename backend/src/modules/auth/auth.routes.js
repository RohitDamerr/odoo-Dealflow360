const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const RateLimiter = require("../../middleware/rateLimit.middleware");
const {
  signupSchema,
  loginSchema,
  bootstrapAdminSchema,
  registerSchema,
  refreshSchema,
  logoutSchema,
  requestPortalLinkSchema,
  verifyPortalLinkQuerySchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} = require("./auth.validation");
const AuthController = require("./auth.controller");

const router = express.Router();
const controller = new AuthController();

// RateLimiter.auth (20 req/15min per IP) is applied PER-ROUTE here, only to
// genuinely credential/spam-guessable endpoints (password login, account
// creation, email-enumeration-prone link requests) — NOT blanket on the
// whole /api/auth/* prefix anymore (that used to also throttle GET /me and
// POST /refresh, which fire on nearly every page load and every 15-min token
// expiry respectively; those share no brute-force surface, since both
// require an already-valid token, so limiting them only burned through the
// same IP's budget faster and made real usage look randomly flaky with
// multiple people testing from one IP). Non-limited routes still sit under
// app.js's generous RateLimiter.api backstop (300 req/15min).
router.post("/signup", RateLimiter.auth, RequestValidator.body(signupSchema), controller.signup);

// Admin-only — mints a user of any internal role (see config/permissions.js
// "users:manage", same permission POST /users uses). Unlike /signup, `role`
// is a real choice here; unlike POST /users, it returns a token pair right away.
router.post("/register", RateLimiter.auth, AuthGuard.verify, PermissionGuard.can("users:manage"), RequestValidator.body(registerSchema), controller.register);

router.post("/login", RateLimiter.auth, RequestValidator.body(loginSchema), controller.login);
router.post("/logout", RequestValidator.body(logoutSchema), controller.logout);
router.get("/me", AuthGuard.verify, controller.me);

// No AuthGuard on refresh — the whole point is renewing an EXPIRED access
// token, so requiring a valid one would be circular. Its own validity check
// (AuthService.refresh's own validity/reuse checks) is the security boundary here, not AuthGuard.
router.post("/refresh", RequestValidator.body(refreshSchema), controller.refresh);

// No AuthGuard — nothing to authenticate as until the first admin exists.
// Self-disabling after that (see AuthService.bootstrapAdmin).
router.post("/bootstrap-admin", RateLimiter.auth, RequestValidator.body(bootstrapAdminSchema), controller.bootstrapAdmin);

// Portal (customer) auth — magic link, no password. request-link is
// email-enumeration/spam-prone (stays limited); verify just redeems an
// already-issued single-use token (MagicLinkToken.consume invalidates it on
// first use regardless), no brute-force surface worth throttling.
router.post("/portal/request-link", RateLimiter.auth, RequestValidator.body(requestPortalLinkSchema), controller.requestPortalLink);
router.get("/portal/verify", RequestValidator.query(verifyPortalLinkQuerySchema), controller.verifyPortalLink);

// Forgot/reset password — same email-enumeration-prone shape as
// portal/request-link (stays limited); reset itself redeems an already-
// issued single-use token (PasswordResetToken.consume invalidates it on
// first use regardless), no brute-force surface worth throttling.
router.post("/forgot-password", RateLimiter.auth, RequestValidator.body(forgotPasswordSchema), controller.forgotPassword);
router.post("/reset-password", RequestValidator.body(resetPasswordSchema), controller.resetPassword);

module.exports = router;
