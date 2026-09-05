const Joi = require("joi");

// Self-signup is intentionally restricted to sales_rep — admin/sales_manager/finance_ops
// accounts are provisioned by an existing admin via modules/users, not open signup.
// See AUTH.md §2.
const signupSchema = Joi.object({
  name: Joi.string().min(2).max(80).required(),
  email: Joi.string().email().required(),
  password: Joi.string().min(8).required(),
});

const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().required(),
});

module.exports = { signupSchema, loginSchema };
