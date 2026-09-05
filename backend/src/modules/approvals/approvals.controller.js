const asyncHandler = require("../../utils/asyncHandler");
const ApprovalRequest = require("../../models/ApprovalRequest");
const ApprovalRoutingService = require("../../services/approvalRouting.service");
const ApiError = require("../../utils/ApiError");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

class ApprovalsController {
  constructor(approvalRoutingService = new ApprovalRoutingService()) {
    this.approvalRoutingService = approvalRoutingService;
  }

  list = asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.validatedQuery);
    const filters = { status: req.validatedQuery.status, level: req.validatedQuery.level };

    const [data, totalCount] = await Promise.all([
      ApprovalRequest.list({ ...pagination, ...filters }),
      ApprovalRequest.count(filters),
    ]);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });

  getOne = asyncHandler(async (req, res) => {
    const request = await ApprovalRequest.findById(req.params.id);
    if (!request) throw new ApiError(404, "Approval request not found");
    res.json({ success: true, data: { request } });
  });

  approve = asyncHandler(async (req, res) => {
    const result = await this.approvalRoutingService.approve(req.params.id, req.user);
    res.json({ success: true, data: result });
  });

  reject = asyncHandler(async (req, res) => {
    const result = await this.approvalRoutingService.reject(req.params.id, req.user, req.body.reason);
    res.json({ success: true, data: result });
  });

  returnForRevision = asyncHandler(async (req, res) => {
    const result = await this.approvalRoutingService.returnForRevision(req.params.id, req.user, req.body.reason);
    res.json({ success: true, data: result });
  });

  // Admin-only (see approvals.routes.js — "approvals:admin-note", NOT
  // "approvals:act"). Never touches ApprovalRequest.status.
  adminNote = asyncHandler(async (req, res) => {
    const result = await this.approvalRoutingService.addAdminNote(req.params.id, req.user, req.body.note);
    res.json({ success: true, data: result });
  });
}

module.exports = ApprovalsController;
