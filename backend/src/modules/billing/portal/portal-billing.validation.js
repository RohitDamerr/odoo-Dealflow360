const Joi = require('joi');

const createSubscription = {
  body: Joi.object({
    planId: Joi.string().required(),
    billingCycle: Joi.string().valid('monthly', 'yearly').required(),
    paymentMethodId: Joi.string().optional() // Stripe payment method ID
  })
};

const upgradeSubscription = {
  body: Joi.object({
    planId: Joi.string().required(),
    billingCycle: Joi.string().valid('monthly', 'yearly').required()
  })
};

const downgradeSubscription = {
  body: Joi.object({
    planId: Joi.string().required(),
    billingCycle: Joi.string().valid('monthly', 'yearly').required()
  })
};

const addPaymentMethod = {
  body: Joi.object({
    paymentMethodId: Joi.string().required(), // Stripe payment method ID
    isDefault: Joi.boolean().default(false)
  })
};

const setDefaultPaymentMethod = {
  params: Joi.object({
    paymentMethodId: Joi.string().required()
  })
};

const deletePaymentMethod = {
  params: Joi.object({
    paymentMethodId: Joi.string().required()
  })
};

const getInvoices = {
  query: Joi.object({
    status: Joi.string().valid('draft', 'pending', 'paid', 'failed', 'refunded').optional(),
    limit: Joi.number().integer().min(1).max(100).default(50),
    offset: Joi.number().integer().min(0).default(0)
  })
};

const getInvoiceById = {
  params: Joi.object({
    invoiceId: Joi.string().required()
  })
};

const retryPayment = {
  params: Joi.object({
    invoiceId: Joi.string().required()
  })
};

module.exports = {
  createSubscription,
  upgradeSubscription,
  downgradeSubscription,
  addPaymentMethod,
  setDefaultPaymentMethod,
  deletePaymentMethod,
  getInvoices,
  getInvoiceById,
  retryPayment
};
