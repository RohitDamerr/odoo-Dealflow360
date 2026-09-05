const prisma = require("../config/prisma");
const ApprovalRequest = require("../models/ApprovalRequest");
const Quotation = require("../models/Quotation");
const AuditLog = require("../models/AuditLog");
const ApiError = require("../utils/ApiError");

// Maps a quotation's riskLevel to its ordered approval sequence — this is
// RISK_SCORE.md §6's decision restated as a sequence, not recomputed; submit()
// already decided the risk level, this service only needs to know the order
// to advance through it one level at a time.
function levelSequenceFor(riskLevel) {
  if (riskLevel === "medium") return [ApprovalRequest.Level.manager];
  if (riskLevel === "high") return [ApprovalRequest.Level.manager, ApprovalRequest.Level.finance];
  return [];
}

class ApprovalRoutingService {
  // Called from quotation.service.js's submit(), inside its transaction —
  // creates only the FIRST level's request. The next level (if any) is
  // created only once the first is approved (see approve() below), not
  // upfront — matches the mockup's one-active-request-at-a-time approvals list.
  async createApprovalChain({ id: quotationId, riskLevel }, actorId, client = prisma) {
    const sequence = levelSequenceFor(riskLevel);
    if (!sequence.length) return null;

    const request = await ApprovalRequest.create({ quotationId, level: sequence[0] }, client);
    await AuditLog.write(
      { entityType: "ApprovalRequest", entityId: request.id, action: "route", actorId, reason: `routed to ${sequence[0]}` },
      client
    );
    return request;
  }

  // sales_manager can only act on a manager-level request, finance_ops only
  // on a finance-level one — admin has both (RBAC.md's access matrix). This
  // is the fine-grained check the route gate (PermissionGuard.can("approvals:act"))
  // can't express on its own, since the same URL serves both levels.
  _assertActorCanAct(actor, request) {
    if (actor.role === "sales_manager" && request.level !== ApprovalRequest.Level.manager) {
      throw new ApiError(403, "This request is not at the manager level");
    }
    if (actor.role === "finance_ops" && request.level !== ApprovalRequest.Level.finance) {
      throw new ApiError(403, "This request is not at the finance level");
    }
  }

  async _loadPendingRequest(requestId, actor) {
    const request = await ApprovalRequest.findById(requestId);
    if (!request) throw new ApiError(404, "Approval request not found");
    if (request.status !== ApprovalRequest.Status.pending) {
      throw new ApiError(409, `Cannot act on a request in status: ${request.status}`);
    }
    this._assertActorCanAct(actor, request);
    return request;
  }

  // Approve escalates to the next level if the risk level calls for one,
  // otherwise the quotation is fully approved. Same atomic double-action
  // guard as Quotation.updateAfterSubmit — two concurrent approve clicks on
  // the same request can't both succeed.
  async approve(requestId, actor) {
    const request = await this._loadPendingRequest(requestId, actor);
    const sequence = levelSequenceFor(request.quotation.riskLevel);
    const nextLevel = sequence[sequence.indexOf(request.level) + 1];

    return prisma.$transaction(async (tx) => {
      const matched = await ApprovalRequest.updateStatus(requestId, { status: ApprovalRequest.Status.approved, actorId: actor.id }, tx);
      if (matched === 0) throw new ApiError(409, "This request was already acted on by someone else");
      await AuditLog.write({ entityType: "ApprovalRequest", entityId: requestId, action: "approve", actorId: actor.id }, tx);

      if (nextLevel) {
        const nextRequest = await ApprovalRequest.create({ quotationId: request.quotationId, level: nextLevel }, tx);
        await AuditLog.write(
          { entityType: "ApprovalRequest", entityId: nextRequest.id, action: "route", actorId: actor.id, reason: `escalated to ${nextLevel}` },
          tx
        );
        return { finalized: false, nextRequest };
      }

      // Freezes the just-approved lines as the rollback target for a LATER
      // renegotiation resubmit's rejection (see reject() below) — same
      // purpose as quotation.service.js submit()'s risk-score-0 auto-approve
      // path, just for the human-approval path instead.
      const fullQuotation = await Quotation.findById(request.quotationId);
      await Quotation.markApproved(request.quotationId, Quotation.toLineInput(fullQuotation.lines), tx);
      await AuditLog.write({ entityType: "Quotation", entityId: request.quotationId, action: "fully_approved", actorId: actor.id }, tx);
      return { finalized: true, nextRequest: null };
    });
  }

  // A REAL first-ever rejection (this quotation was never previously
  // approved) kills the deal — status: rejected, nothing to fall back to. A
  // rejection of a RENEGOTIATION resubmit (quotation.service.js's
  // replaceLines() reset it to draft from a prior approved state, which left
  // a lastApprovedSnapshot behind) instead rolls the lines/status back to
  // that prior approved state — the customer's declined ask doesn't kill an
  // already-approved deal. `Quotation.rollbackToLastApproved` returns null
  // when there's no snapshot, which is exactly the signal distinguishing the
  // two cases.
  async reject(requestId, actor, reason) {
    const request = await this._loadPendingRequest(requestId, actor);

    return prisma.$transaction(async (tx) => {
      const matched = await ApprovalRequest.updateStatus(requestId, { status: ApprovalRequest.Status.rejected, actorId: actor.id, reason }, tx);
      if (matched === 0) throw new ApiError(409, "This request was already acted on by someone else");

      const rolledBack = await Quotation.rollbackToLastApproved(request.quotationId, tx);
      if (rolledBack) {
        await AuditLog.write(
          { entityType: "Quotation", entityId: request.quotationId, action: "reject_renegotiation_rollback", actorId: actor.id, reason },
          tx
        );
      } else {
        await Quotation.updateStatus(request.quotationId, Quotation.Status.rejected, tx);
        await AuditLog.write({ entityType: "Quotation", entityId: request.quotationId, action: "fully_rejected", actorId: actor.id, reason }, tx);
      }

      await AuditLog.write({ entityType: "ApprovalRequest", entityId: requestId, action: "reject", actorId: actor.id, reason }, tx);
      return { finalized: true, rolledBack: !!rolledBack };
    });
  }

  // Admin's actual approval-related capability (config/permissions.js's
  // "approvals:admin-note" — admin is deliberately absent from "approvals:act").
  // Writes to the audit trail only — NEVER touches ApprovalRequest.status, on
  // any request in any status (pending or already resolved) — so there is no
  // way, structural or otherwise, for admin's involvement to ever satisfy the
  // manager/finance requirement itself. Visible to the real approver via
  // GET /audit-log (entityType: "ApprovalRequest").
  async addAdminNote(requestId, actor, note) {
    const request = await ApprovalRequest.findById(requestId);
    if (!request) throw new ApiError(404, "Approval request not found");

    await AuditLog.write({ entityType: "ApprovalRequest", entityId: requestId, action: "admin_note", actorId: actor.id, reason: note });
    return { noted: true };
  }

  // Sends the quotation back to draft so the rep can revise and resubmit
  // (re-entering this exact flow from the top — no separate "resubmit" path needed).
  async returnForRevision(requestId, actor, reason) {
    const request = await this._loadPendingRequest(requestId, actor);

    return prisma.$transaction(async (tx) => {
      const matched = await ApprovalRequest.updateStatus(requestId, { status: ApprovalRequest.Status.returned, actorId: actor.id, reason }, tx);
      if (matched === 0) throw new ApiError(409, "This request was already acted on by someone else");
      await Quotation.updateStatus(request.quotationId, Quotation.Status.draft, tx);
      await AuditLog.write({ entityType: "ApprovalRequest", entityId: requestId, action: "return", actorId: actor.id, reason }, tx);
      return { finalized: false };
    });
  }
}

module.exports = ApprovalRoutingService;
