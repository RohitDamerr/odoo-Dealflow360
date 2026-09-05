const Joi = require("joi");
const User = require("../../models/User");
const { cuidId } = require("../../utils/validators");

// Admin-only user creation — mints any role directly (unlike self-signup,
// which always lands as "pending" now — see auth.validation.js's
// signupSchema). password required unless customer_portal (portal users
// authenticate via magic link, not a password); customerId required only
// when role is customer_portal.
const createUserSchema = Joi.object({
  name: Joi.string().min(2).max(80).required(),
  email: Joi.string().email().required(),
  role: Joi.string().valid(...User.ROLES).required(),
  password: Joi.string().min(8).when("role", { is: User.Role.customer_portal, then: Joi.forbidden(), otherwise: Joi.required() }),
  customerId: cuidId.when("role", { is: User.Role.customer_portal, then: Joi.required(), otherwise: Joi.forbidden() }),
  // Which CustomRole grants this user their (permission-checklist-only)
  // capabilities — see models/CustomRole.js. Only meaningful/allowed
  // alongside role: "custom_role".
  customRoleId: cuidId.when("role", { is: User.Role.custom_role, then: Joi.required(), otherwise: Joi.forbidden() }),
});

// PATCH /users/:id/role (users.controller.js's assignRole). `admin` and
// `pending` are deliberately not offered here — pending is the state being
// left, not a target, and admin is never hand-out-able through this path
// (see auth.validation.js's INTERNAL_PASSWORD_ROLES comment). Which of these
// four a given caller can actually hand out is a further, per-caller check
// against config/permissions.js's ROLE_ASSIGNMENT_MATRIX in the controller —
// this schema only bounds the universe of valid values.
const ASSIGNABLE_ROLES = [User.Role.sales_manager, User.Role.sales_rep, User.Role.finance_ops, User.Role.customer_portal];
const assignRoleSchema = Joi.object({
  role: Joi.string().valid(...ASSIGNABLE_ROLES).required(),
});

// GET /users?role= (admin-only, "who's currently a sales_manager" style
// audit) — same filter listPending hardcodes to "pending", exposed generally.
const listUsersQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  role: Joi.string().valid(...User.ROLES).optional(),
});

// PATCH /users/:id (users.controller.js's updateUser) — admin's ongoing
// re-provisioning tool for an ALREADY-created user, as opposed to
// assignRoleSchema above (pending -> real role only). `admin` IS a valid
// target here (admin-only endpoint, so no ROLE_ASSIGNMENT_MATRIX blast-radius
// concern) — only `pending` is excluded, since demoting someone back to
// "awaiting role assignment" isn't a real operation. At least one field
// required — a no-op PATCH isn't meaningful.
const updateUserSchema = Joi.object({
  name: Joi.string().min(2).max(80).optional(),
  email: Joi.string().email().optional(),
  role: Joi.string().valid(...User.ROLES.filter((r) => r !== User.Role.pending)).optional(),
  // Only allowed (and required) alongside role: "custom_role" IN THIS SAME
  // request — moving an already-custom_role user to a DIFFERENT CustomRole
  // means resending role: "custom_role" too, not just customRoleId alone.
  customRoleId: cuidId.when("role", { is: User.Role.custom_role, then: Joi.required(), otherwise: Joi.forbidden() }),
}).min(1);

module.exports = { createUserSchema, assignRoleSchema, listUsersQuerySchema, updateUserSchema };
