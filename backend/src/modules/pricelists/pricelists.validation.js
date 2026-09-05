const Joi = require("joi");
const Customer = require("../../models/Customer");
const PriceList = require("../../models/PriceList");
const { cuidId } = require("../../utils/validators");

const upsertPriceListSchema = Joi.object({
  productId: cuidId.required(),
  tier: Joi.string().valid(...Customer.TIERS).required(),
  currency: Joi.string().length(3).uppercase().required(),
  adjustmentType: Joi.string().valid(...PriceList.ADJUSTMENT_TYPES).default(PriceList.AdjustmentType.none),
  adjustmentValue: Joi.number().when("adjustmentType", { is: PriceList.AdjustmentType.none, then: Joi.forbidden(), otherwise: Joi.required() }),
});

const listPriceListsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  productId: cuidId.optional(),
  tier: Joi.string().valid(...Customer.TIERS).optional(),
});

module.exports = { upsertPriceListSchema, listPriceListsQuerySchema };
