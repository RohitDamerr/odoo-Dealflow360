const Joi = require("joi");
const Quotation = require("../../models/Quotation");
const { cuidId } = require("../../utils/validators");

const reportsQuerySchema = Joi.object({
  periodDays: Joi.number().integer().min(1).optional(),
  repId: cuidId.optional(),
  status: Joi.string().valid(...Quotation.STATUSES).optional(),
  productId: cuidId.optional(),
});

module.exports = { reportsQuerySchema };
