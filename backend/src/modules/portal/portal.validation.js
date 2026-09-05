const Joi = require("joi");
const Quotation = require("../../models/Quotation");
const { cuidId } = require("../../utils/validators");

const commentSchema = Joi.object({
  quotationLineId: cuidId.optional(),
  comment: Joi.string().min(1).max(1000).required(),
});

const counterDiscountSchema = Joi.object({
  quotationLineId: cuidId.required(),
  discountPercent: Joi.number().min(0).max(100).required(),
  comment: Joi.string().max(1000).optional(),
});

const listMyQuotationsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  status: Joi.string().valid(...Quotation.STATUSES).optional(),
});

module.exports = { commentSchema, counterDiscountSchema, listMyQuotationsQuerySchema };
