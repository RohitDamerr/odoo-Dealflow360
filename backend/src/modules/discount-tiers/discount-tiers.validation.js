const Joi = require("joi");
const Customer = require("../../models/Customer");

const tierCeilingSchema = Joi.object({
  tier: Joi.string().valid(...Customer.TIERS).required(),
  maxDiscount: Joi.number().min(0).max(100).required(),
});

const categoryCeilingSchema = Joi.object({
  category: Joi.string().min(1).max(60).required(),
  maxDiscount: Joi.number().min(0).max(100).required(),
});

// One save covers both ceiling tables + the approval-chain escalation cutoff —
// matches the config screen's single "Save configuration" button (RISK_SCORE.md §2, §6).
const saveConfigSchema = Joi.object({
  tierCeilings: Joi.array().items(tierCeilingSchema).min(1).required(),
  categoryCeilings: Joi.array().items(categoryCeilingSchema).default([]),
  financeEscalationThreshold: Joi.number().integer().min(0).required(),
});

module.exports = { saveConfigSchema };
