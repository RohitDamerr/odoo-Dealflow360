const Joi = require("joi");
const User = require("../../models/User");
const { cuidId } = require("../../utils/validators");

// Admin-only user creation — unlike self-signup (locked to sales_rep), this
// endpoint can mint any role. password required unless customer_portal
// (portal users authenticate via magic link, not a password); customerId
// required only when role is customer_portal.
const createUserSchema = Joi.object({
  name: Joi.string().min(2).max(80).required(),
  email: Joi.string().email().required(),
  role: Joi.string().valid(...User.ROLES).required(),
  password: Joi.string().min(8).when("role", { is: User.Role.customer_portal, then: Joi.forbidden(), otherwise: Joi.required() }),
  customerId: cuidId.when("role", { is: User.Role.customer_portal, then: Joi.required(), otherwise: Joi.forbidden() }),
});

module.exports = { createUserSchema };
