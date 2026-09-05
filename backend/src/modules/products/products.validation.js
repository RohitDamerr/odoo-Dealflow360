const Joi = require("joi");
const Product = require("../../models/Product");

const variantSchema = Joi.object({
  attribute: Joi.string().min(1).max(60).required(),
  value: Joi.string().min(1).max(60).required(),
  extraPrice: Joi.number().default(0),
});

const createProductSchema = Joi.object({
  name: Joi.string().min(1).max(120).required(),
  category: Joi.string().min(1).max(60).required(),
  price: Joi.number().min(0).required(),
  unit: Joi.string().min(1).max(30).required(),
  taxPercent: Joi.number().min(0).max(100).default(0),
  description: Joi.string().max(2000).allow("").optional(),
  isSubscription: Joi.boolean().default(false),
  recurringCycle: Joi.string()
    .valid(...Product.RECURRING_CYCLES)
    .when("isSubscription", { is: true, then: Joi.required(), otherwise: Joi.forbidden() }),
  quantityOnHand: Joi.number().integer().min(0).default(0),
  variants: Joi.array().items(variantSchema).default([]),
});

// Same shape as create, but every field optional (a PATCH only sends what changed).
const CREATE_SCHEMA_FIELDS = [
  "name", "category", "price", "unit", "taxPercent", "description",
  "isSubscription", "recurringCycle", "quantityOnHand", "variants",
];
const updateProductSchema = createProductSchema.fork(CREATE_SCHEMA_FIELDS, (field) => field.optional());

const listProductsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  category: Joi.string().max(60).optional(),
  q: Joi.string().max(120).optional(),
});

module.exports = { createProductSchema, updateProductSchema, listProductsQuerySchema };
