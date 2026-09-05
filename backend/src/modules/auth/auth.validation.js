const Joi = require("joi");
const User = require("../../models/User");

// customer_portal is a role like any other here — same name/email/password/role
// shape, same signup endpoint. It still never takes a customerId field
// directly (that stays server-resolved, never raw client input — see
// auth.service.js's signup(): it looks up or creates the linked Customer
// record from name+email, the same idempotent pattern
// CustomersController.invitePortal already used). What's actually different
// about customer_portal is its PERMISSIONS (portal:own, CustomerScopeGuard —
// config/permissions.js), not how the account itself gets created.
const INTERNAL_PASSWORD_ROLES = User.ROLES.filter((r) => r !== User.Role.customer_portal);

// Open, unauthenticated self-signup — `role` is a real, required choice here,
// any of the 5 roles (admin included). This is a deliberate product
// decision: anyone who can reach this API can create an admin account. There
// is no gate on it — accepted as the tradeoff for this project's scope. If
// that ever needs to change, gate this schema back down to
// `Joi.valid(User.Role.sales_rep)` and route privileged-role creation through
// an admin-authenticated flow instead (POST /auth/register still exists and
// does exactly that, unused by anything only because this is open too).
const signupSchema = Joi.object({
  name: Joi.string().min(2).max(80).required(),
  email: Joi.string().email().required(),
  password: Joi.string().min(8).required(),
  role: Joi.string().valid(...User.ROLES).required(),
});

// `role` here is NOT a trust decision — it's an optional client-side sanity
// check ("I meant to log into the admin console"). The account's real role
// (from the DB) is what actually goes into the JWT either way; a mismatch is
// checked only after the password already verified (auth.service.js), so it
// can never be used to probe whether an email/role combination exists.
const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required(),
  role: Joi.string().valid(...User.ROLES).optional(),
});

// Same shape as signup — the role isn't a field here either, it's always
// "admin" (AuthService.bootstrapAdmin decides that, not the client).
const bootstrapAdminSchema = Joi.object({
  name: Joi.string().min(2).max(80).required(),
  email: Joi.string().email().required(),
  password: Joi.string().min(8).required(),
});

// Admin-only (see auth.routes.js — gated on "users:manage", same permission
// as POST /users). Now the same role choice signup itself allows (open
// signup superseded the reason this needed a separate gated schema) — kept
// as a distinct endpoint anyway since an admin using it gets logged in as the
// new account immediately, which POST /users deliberately does not do.
const registerSchema = Joi.object({
  name: Joi.string().min(2).max(80).required(),
  email: Joi.string().email().required(),
  password: Joi.string().min(8).required(),
  role: Joi.string().valid(...INTERNAL_PASSWORD_ROLES).required(),
});

const refreshSchema = Joi.object({
  refreshToken: Joi.string().hex().min(20).required(),
});

// refreshToken optional — logout still works (just clears the cookie) even
// if the client doesn't have one to hand back (e.g. it only ever used the cookie).
const logoutSchema = Joi.object({
  refreshToken: Joi.string().hex().min(20).optional(),
});

const requestPortalLinkSchema = Joi.object({
  email: Joi.string().email().required(),
});

const verifyPortalLinkQuerySchema = Joi.object({
  token: Joi.string().hex().min(20).required(),
});

module.exports = {
  signupSchema,
  loginSchema,
  bootstrapAdminSchema,
  registerSchema,
  refreshSchema,
  logoutSchema,
  requestPortalLinkSchema,
  verifyPortalLinkQuerySchema,
};
