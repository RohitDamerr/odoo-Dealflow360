const Joi = require('joi');

const createPlanSchema = Joi.object({
  name: Joi.string().min(1).max(100).required(),
  type: Joi.string().valid('free', 'starter', 'professional', 'enterprise').required(),
  monthlyPrice: Joi.number().min(0).default(0),
  yearlyPrice: Joi.number().min(0).default(0),
  quotationLimit: Joi.number().integer().min(1).allow(null),
  features: Joi.object().default({}),
  trialDays: Joi.number().integer().min(0).max(365).default(0),
  isActive: Joi.boolean().default(true)
});

const updatePlanSchema = Joi.object({
  name: Joi.string().min(1).max(100),
  monthlyPrice: Joi.number().min(0),
  yearlyPrice: Joi.number().min(0),
  quotationLimit: Joi.number().integer().min(1).allow(null),
  features: Joi.object(),
  trialDays: Joi.number().integer().min(0).max(365),
  isActive: Joi.boolean()
});

const getSubscriptionsSchema = Joi.object({
  status: Joi.string().valid('active', 'past_due', 'canceled', 'trialing'),
  planType: Joi.string().valid('free', 'starter', 'professional', 'enterprise'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  customerId: Joi.string(),
  overdue: Joi.string().valid('true', 'false')
});

const getInvoicesSchema = Joi.object({
  status: Joi.string().valid('draft', 'pending', 'paid', 'failed', 'refunded'),
  customerId: Joi.string(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  startDate: Joi.date().iso(),
  endDate: Joi.date().iso().min(Joi.ref('startDate')),
  overdue: Joi.string().valid('true', 'false')
});

const cancelSubscriptionSchema = Joi.object({
  reason: Joi.string().max(500).default('Canceled by admin')
});

module.exports = {
  createPlanSchema,
  updatePlanSchema,
  getSubscriptionsSchema,
  getInvoicesSchema,
  cancelSubscriptionSchema
};