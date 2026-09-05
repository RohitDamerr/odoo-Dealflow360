const Joi = require("joi");
const { cuidId } = require("../../utils/validators");

const createUpsellRuleSchema = Joi.object({
  sourceProductId: cuidId.required(),
  suggestedProductId: cuidId.required(),
  coPurchaseWeight: Joi.number().min(0).default(1),
  promoted: Joi.boolean().default(false),
  minMarginThreshold: Joi.number().min(0).max(100).default(0),
});

const listUpsellRulesQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  sourceProductId: cuidId.optional(),
});

module.exports = { createUpsellRuleSchema, listUpsellRulesQuerySchema };
