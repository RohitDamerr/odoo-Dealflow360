const Joi = require("joi");
const ApprovalRequest = require("../../models/ApprovalRequest");

// Approve rarely needs a reason; reject/return-for-revision always do
// (must explain why, per the PS's "every rejection must be traceable").
const approveActionSchema = Joi.object({
  reason: Joi.string().min(1).max(500).optional(),
});

const rejectOrReturnActionSchema = Joi.object({
  reason: Joi.string().min(1).max(500).required(),
});

const listApprovalsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
  status: Joi.string().valid(...ApprovalRequest.STATUSES).optional(),
  level: Joi.string().valid(...ApprovalRequest.LEVELS).optional(),
});

// POST /approvals/:id/admin-note (admin-only) — `note` required, same reason
// as reject/return: a note with no content defeats its own purpose (nothing
// for the real approver to actually read on the audit trail).
const adminNoteSchema = Joi.object({
  note: Joi.string().min(1).max(1000).required(),
});

module.exports = { approveActionSchema, rejectOrReturnActionSchema, listApprovalsQuerySchema, adminNoteSchema };
