const Joi = require("joi");
const Quotation = require("../../models/Quotation");
const { cuidId } = require("../../utils/validators");

// unitPrice is deliberately NOT accepted here — resolved server-side by
// PricingService (services/pricing.service.js), never trusted from the client.
const lineSchema = Joi.object({
  productId: cuidId.required(),
  qty: Joi.number().integer().min(1).required(),
  discountPercent: Joi.number().min(0).max(100).default(0),
  lineType: Joi.string().valid(...Quotation.LINE_TYPES).default(Quotation.LineType.one_time),
  subscriptionPlanId: cuidId.when("lineType", {
    is: Quotation.LineType.subscription,
    then: Joi.optional(),
    otherwise: Joi.forbidden(),
  }),
});

const createQuotationSchema = Joi.object({
  customerId: cuidId.required(),
  lines: Joi.array().items(lineSchema).min(1).required(),
});

const replaceLinesSchema = Joi.object({
  lines: Joi.array().items(lineSchema).min(1).required(),
});

const listQuotationsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  status: Joi.string().valid(...Quotation.STATUSES).optional(),
  // Powers "this customer's requests" (CustomersList/UsersList detail view) —
  // combines with (doesn't replace) a sales_rep's own repId scope, see
  // quotation.service.js's list().
  customerId: cuidId.optional(),
});

const discountCheckQuerySchema = Joi.object({
  productId: cuidId.required(),
  customerId: cuidId.required(),
  discountPercent: Joi.number().min(0).max(100).required(),
});

// Rep's side of the negotiation thread — same shape as the portal's commentSchema.
const postMessageSchema = Joi.object({
  quotationLineId: cuidId.optional(),
  comment: Joi.string().min(1).max(1000).required(),
});

module.exports = { createQuotationSchema, replaceLinesSchema, listQuotationsQuerySchema, discountCheckQuerySchema, postMessageSchema };
