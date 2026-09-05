const prisma = require("../config/prisma");
const Quotation = require("../models/Quotation");
const NegotiationMessage = require("../models/NegotiationMessage");
const AuditLog = require("../models/AuditLog");
const RiskScoreService = require("./riskScore.service");
const ApprovalRoutingService = require("./approvalRouting.service");
const ApiError = require("../utils/ApiError");

// A quotation only becomes negotiable once it's been through approval —
// draft/pending_approval/rejected quotations aren't the customer's to touch yet.
const NEGOTIABLE_STATUSES = [Quotation.Status.approved, Quotation.Status.sent, Quotation.Status.negotiation];

// Order-independent comparison of two line-input arrays (both already in
// Quotation.toLineInput's shape) — confirm()'s only use of this is deciding
// whether the customer has renegotiated anything since the last approval, so
// insertion order (which replaceLines's delete-all+recreate can shuffle even
// with identical content) must never cause a false "changed".
function linesMatch(a, b) {
  if (a.length !== b.length) return false;
  const signature = (l) => [l.productId, l.qty, l.unitPrice, l.discountPercent, l.lineType, l.subscriptionPlanId ?? ""].join("|");
  const sortedA = a.map(signature).sort();
  const sortedB = b.map(signature).sort();
  return sortedA.every((s, i) => s === sortedB[i]);
}

// Handles customer comment/counter-discount/confirm actions (PS's Customer
// Portal Negotiation Screen). On confirm, re-runs the exact same risk-score +
// approval-routing logic quotation.service.js's submit() uses — negotiation
// re-entering approval isn't a special case, it's the same rule applied again.
class PortalNegotiationService {
  constructor(riskScoreService = new RiskScoreService(), approvalRoutingService = new ApprovalRoutingService()) {
    this.riskScoreService = riskScoreService;
    this.approvalRoutingService = approvalRoutingService;
  }

  async _loadOwnNegotiableQuotation(quotationId, customerId) {
    const quotation = await Quotation.findById(quotationId);
    if (!quotation || quotation.customerId !== customerId) throw new ApiError(404, "Quotation not found");
    if (!NEGOTIABLE_STATUSES.includes(quotation.status)) {
      throw new ApiError(409, `Quotation is not open for negotiation (current status: ${quotation.status})`);
    }
    return quotation;
  }

  async comment(quotationId, customerId, { quotationLineId, comment }) {
    await this._loadOwnNegotiableQuotation(quotationId, customerId);
    return NegotiationMessage.create({ quotationId, quotationLineId, type: NegotiationMessage.Type.comment, comment, authorRole: "customer_portal" });
  }

  // Mutates the line's discountPercent immediately (the "negotiation" is the
  // live state of the quote, not just a message) — final risk re-check
  // happens explicitly at confirm(), not here.
  async counterDiscount(quotationId, customerId, { quotationLineId, discountPercent, comment }) {
    const quotation = await this._loadOwnNegotiableQuotation(quotationId, customerId);
    const line = quotation.lines.find((l) => l.id === quotationLineId);
    if (!line) throw new ApiError(404, "Quotation line not found");

    return prisma.$transaction(async (tx) => {
      await tx.quotationLine.update({ where: { id: quotationLineId }, data: { discountPercent } });
      const message = await NegotiationMessage.create(
        { quotationId, quotationLineId, type: NegotiationMessage.Type.counter_discount, comment, counterDiscountPercent: discountPercent, authorRole: "customer_portal" },
        tx
      );
      await tx.quotation.update({ where: { id: quotationId }, data: { status: Quotation.Status.negotiation } });
      await AuditLog.write(
        { entityType: "Quotation", entityId: quotationId, action: "counter_discount", actorId: customerId, reason: `line ${quotationLineId} -> ${discountPercent}%` },
        tx
      );
      return message;
    });
  }

  // If the current lines are EXACTLY what manager/finance already approved
  // (quotation.lastApprovedSnapshot — nothing renegotiated via counterDiscount
  // since then), just finalize — re-running risk scoring against terms
  // that were already approved would, for any genuinely high-risk quotation,
  // exceed the threshold again every single time and loop straight back into
  // another approval cycle, so confirm() could never finalize the very deals
  // the dual-approval chain exists to greenlight. Only when the lines
  // actually differ (a real counterDiscount changed something since) does
  // this re-run the full risk-score + approval-routing engine — same engine
  // quotation.service.js's submit() uses, not a parallel copy.
  async confirm(quotationId, customerId, actorId) {
    const quotation = await this._loadOwnNegotiableQuotation(quotationId, customerId);

    const currentLines = Quotation.toLineInput(quotation.lines);
    if (quotation.lastApprovedSnapshot && linesMatch(currentLines, quotation.lastApprovedSnapshot)) {
      return prisma.$transaction(async (tx) => {
        await tx.quotation.update({ where: { id: quotationId }, data: { status: Quotation.Status.confirmed } });
        await AuditLog.write(
          { entityType: "Quotation", entityId: quotationId, action: "portal_confirm", actorId, reason: "confirmed unchanged approved terms" },
          tx
        );
        return { status: Quotation.Status.confirmed, requiresApproval: false };
      });
    }

    const { blendedRiskScore, lineRiskSnapshot } = await this.riskScoreService.computeBlendedRiskScore(
      quotation.lines,
      quotation.customerTier
    );
    const { riskLevel, levels } = await this.riskScoreService.determineApprovalLevel(blendedRiskScore);
    const status = levels.length ? Quotation.Status.pending_approval : Quotation.Status.confirmed;

    return prisma.$transaction(async (tx) => {
      await tx.quotation.update({ where: { id: quotationId }, data: { blendedRiskScore, riskLevel, lineRiskSnapshot, status } });

      await AuditLog.write(
        { entityType: "Quotation", entityId: quotationId, action: "portal_confirm", actorId, reason: `blended risk score ${blendedRiskScore} (${riskLevel})` },
        tx
      );

      if (levels.length) {
        await this.approvalRoutingService.createApprovalChain({ id: quotationId, riskLevel }, actorId, tx);
      }

      return { status, requiresApproval: levels.length > 0 };
    });
  }
}

module.exports = PortalNegotiationService;
