const Joi = require("joi");
const User = require("../../models/User");

// Real, password-authenticated internal roles only — excludes customer_portal
// (magic-link/portal auth, not this schema's concern) AND pending (that's
// self-signup's landing state, never something POST /auth/register should be
// able to mint directly).
const INTERNAL_PASSWORD_ROLES = User.ROLES.filter((r) => r !== User.Role.customer_portal && r !== User.Role.pending);

// Open, unauthenticated self-signup — NOT a role choice anymore. Every
// self-signup lands as User.Role.pending (no permissions map to it in
// config/permissions.js), regardless of what the client sends — `role` is
// simply not a field here, so validate.middleware.js's stripUnknown silently
// drops it if an old client still sends one. An authorized assigner
// (admin/sales_manager/finance_ops/sales_rep — see users.controller.js's
// assignRole, gated by permissions.js's ROLE_ASSIGNMENT_MATRIX) is the only
// way a pending account ever becomes sales_rep/sales_manager/finance_ops/
// customer_portal. Admin is deliberately not an assignable target at all —
// the only way to mint an admin is POST /auth/bootstrap-admin (first one) or
// an existing admin using POST /auth/register.
const signupSchema = Joi.object({
  name: Joi.string().min(2).max(80).required(),
  email: Joi.string().email().required(),
  password: Joi.string().min(8).required(),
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

const forgotPasswordSchema = Joi.object({
  email: Joi.string().email().required(),
});

const resetPasswordSchema = Joi.object({
  token: Joi.string().hex().min(20).required(),
  newPassword: Joi.string().min(8).required(),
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
  forgotPasswordSchema,
  resetPasswordSchema,
};
