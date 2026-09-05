const Joi = require("joi");

const listAuditLogQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  entityType: Joi.string().max(60).optional(),
  entityId: Joi.string().max(60).optional(),
});

module.exports = { listAuditLogQuerySchema };
