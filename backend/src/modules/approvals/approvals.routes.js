const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const {
  approveActionSchema,
  rejectOrReturnActionSchema,
  listApprovalsQuerySchema,
  adminNoteSchema,
} = require("./approvals.validation");
const ApprovalsController = require("./approvals.controller");

const router = express.Router();
const controller = new ApprovalsController();

router.get("/", AuthGuard.verify, PermissionGuard.can("approvals:read"), RequestValidator.query(listApprovalsQuerySchema), controller.list);
router.get("/:id", AuthGuard.verify, PermissionGuard.can("approvals:read"), controller.getOne);

// Route-gated by the combined "approvals:act" key (admin/sales_manager/finance_ops
// can all reach the endpoint); which SPECIFIC level they can act on is checked
// per-record inside approvalRouting.service.js — see config/permissions.js's comment.
router.post("/:id/approve", AuthGuard.verify, PermissionGuard.can("approvals:act"), RequestValidator.body(approveActionSchema), controller.approve);
router.post("/:id/reject", AuthGuard.verify, PermissionGuard.can("approvals:act"), RequestValidator.body(rejectOrReturnActionSchema), controller.reject);
router.post("/:id/return", AuthGuard.verify, PermissionGuard.can("approvals:act"), RequestValidator.body(rejectOrReturnActionSchema), controller.returnForRevision);

// Admin-only, deliberately a DIFFERENT permission than the three above —
// see config/permissions.js's "approvals:admin-note" comment.
router.post("/:id/admin-note", AuthGuard.verify, PermissionGuard.can("approvals:admin-note"), RequestValidator.body(adminNoteSchema), controller.adminNote);

module.exports = router;
