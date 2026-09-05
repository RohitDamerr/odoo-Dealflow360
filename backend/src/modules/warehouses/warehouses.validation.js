const Joi = require("joi");
const { cuidId } = require("../../utils/validators");

const createWarehouseSchema = Joi.object({
  name: Joi.string().min(1).max(120).required(),
  shippingCostWeight: Joi.number().min(0).default(1),
});

const updateWarehouseSchema = createWarehouseSchema.fork(["name", "shippingCostWeight"], (field) => field.optional());

const upsertStockSchema = Joi.object({
  productId: cuidId.required(),
  quantityOnHand: Joi.number().integer().min(0).required(),
});

const listStockQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  productId: cuidId.optional(),
});

module.exports = { createWarehouseSchema, updateWarehouseSchema, upsertStockSchema, listStockQuerySchema };
