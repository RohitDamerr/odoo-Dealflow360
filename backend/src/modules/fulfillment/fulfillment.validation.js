const Joi = require("joi");
const FulfillmentSplit = require("../../models/FulfillmentSplit");
const { cuidId } = require("../../utils/validators");

const overrideAllocationSchema = Joi.object({
  warehouseId: cuidId.required(),
  qty: Joi.number().integer().min(1).required(),
});

const overrideLineSchema = Joi.object({
  quotationLineId: cuidId.required(),
  allocations: Joi.array().items(overrideAllocationSchema).min(1).required(),
});

const overrideSchema = Joi.object({
  lines: Joi.array().items(overrideLineSchema).min(1).required(),
});

const listFulfillmentQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  status: Joi.string().valid(...FulfillmentSplit.STATUSES).optional(),
  warehouseId: cuidId.optional(),
});

module.exports = { overrideSchema, listFulfillmentQuerySchema };
