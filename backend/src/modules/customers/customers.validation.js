const Joi = require("joi");
const Customer = require("../../models/Customer");

const createCustomerSchema = Joi.object({
  name: Joi.string().min(1).max(120).required(),
  email: Joi.string().email().required(),
  tier: Joi.string().valid(...Customer.TIERS).default(Customer.Tier.bronze),
});

const updateCustomerSchema = createCustomerSchema.fork(["name", "email", "tier"], (field) => field.optional());

const listCustomersQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  q: Joi.string().max(120).optional(),
});

module.exports = { createCustomerSchema, updateCustomerSchema, listCustomersQuerySchema };
