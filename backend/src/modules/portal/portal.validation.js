const Joi = require("joi");
const Quotation = require("../../models/Quotation");
const { cuidId } = require("../../utils/validators");

// No max() on comment — the customer's reasoning (why they're asking for
// this discount, why they're pushing back) is deliberately unbounded.
const commentSchema = Joi.object({
  quotationLineId: cuidId.optional(),
  comment: Joi.string().min(1).required(),
});

const counterDiscountSchema = Joi.object({
  quotationLineId: cuidId.required(),
  discountPercent: Joi.number().min(0).max(100).required(),
  comment: Joi.string().optional(),
});

const listMyQuotationsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  status: Joi.string().valid(...Quotation.STATUSES).optional(),
  // Narrows to self-service-only quotations ("My Quotations") — omitted
  // returns every quotation of the customer's, rep-created included.
  mine: Joi.boolean().optional(),
});

// Self-service request — no discountPercent from the customer (they only
// ever ask for a lower price AFTER the quotation exists, via
// counterDiscountSchema above, on the resulting quotation).
const requestQuoteSchema = Joi.object({
  lines: Joi.array()
    .items(
      Joi.object({
        productId: cuidId.required(),
        qty: Joi.number().integer().min(1).required(),
      })
    )
    .min(1)
    .required(),
  // Optional context for the rep who picks this up — no max() (same "no
  // word limits" call as the negotiation comment/counter-discount fields).
  comment: Joi.string().optional(),
});

module.exports = { commentSchema, counterDiscountSchema, listMyQuotationsQuerySchema, requestQuoteSchema };
