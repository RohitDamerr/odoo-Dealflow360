const Joi = require("joi");
const DealHealthAlert = require("../../models/DealHealthAlert");

const listAlertsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  status: Joi.string().valid(...DealHealthAlert.STATUSES).optional(),
});

module.exports = { listAlertsQuerySchema };
