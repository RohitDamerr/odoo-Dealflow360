const prisma = require("../config/prisma");
const Quotation = require("../models/Quotation");
const NegotiationMessage = require("../models/NegotiationMessage");
const User = require("../models/User");
const AuditLog = require("../models/AuditLog");
const RiskScoreService = require("./riskScore.service");
const ApprovalRoutingService = require("./approvalRouting.service");
const QuotationService = require("../modules/quotations/quotation.service");
const subscriptionService = require("./subscription.service");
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
  constructor(
    riskScoreService = new RiskScoreService(),
    approvalRoutingService = new ApprovalRoutingService(),
    quotationService = new QuotationService()
  ) {
    this.riskScoreService = riskScoreService;
    this.approvalRoutingService = approvalRoutingService;
    this.quotationService = quotationService;
  }

  // Customer self-service "request a quote" — picks products+qty straight
  // from their own tier-priced catalog (portal.controller.js's catalog), no
  // discount input (that comes later, via counterDiscount on the resulting
  // quotation — the existing negotiation flow, not duplicated here). Reuses
  // QuotationService.create+submit UNCHANGED (same engine a rep's own
  // POST /quotations + submit uses) — every line's discountPercent is 0, so
  // the blended risk score is always 0 and it auto-approves instantly,
  // making it show up in the customer's own "My Quotations" right away
  // instead of sitting invisible as a `draft` (which the portal never shows
  // them — see portal.controller.js's loadOwnVisibleQuotation).
  async requestQuote(customerId, lines, comment) {
    // Check quotation limit before creating
    const limitCheck = await subscriptionService.canCreateQuotation(customerId);
    if (!limitCheck.allowed) {
      throw new ApiError(
        403, 
        limitCheck.reason === 'Quotation limit reached' 
          ? `You have reached your monthly quotation limit of ${limitCheck.limit}. Please upgrade your plan to create more quotations.`
          : `Cannot create quotation: ${limitCheck.reason}`,
        undefined,
        'QUOTATION_LIMIT_EXCEEDED'
      );
    }

    const salesReps = await User.list({ role: User.Role.sales_rep });
    if (salesReps.length === 0) {
      throw new ApiError(503, "No sales rep is available to handle this request right now — please try again shortly", undefined, "NO_REP_AVAILABLE");
    }
    const repId = await Quotation.leastLoadedSalesRepId(salesReps.map((r) => r.id));

    const linesWithDefaults = lines.map((l) => ({ ...l, discountPercent: 0, lineType: Quotation.LineType.one_time }));
    const created = await this.quotationService.create({ customerId, repId, lines: linesWithDefaults, selfService: true });
    const { quotation } = await this.quotationService.submit(created.id, { id: repId, role: "sales_rep" });

    // Increment usage counter after successful creation
    try {
      await subscriptionService.incrementQuotationUsage(customerId);
    } catch (err) {
      console.error('Failed to increment quotation usage:', err);
      // Don't fail the whole operation if usage tracking fails
    }

    // Reuses the exact same negotiation thread (NegotiationMessage) the
    // portal's comment box writes to — so the assigned rep sees WHY this was
    // requested the moment they open it, not a second/parallel notes field.
    if (comment && comment.trim()) {
      await NegotiationMessage.create({ quotationId: quotation.id, type: NegotiationMessage.Type.comment, comment, authorRole: "customer_portal" });
    }

    return quotation;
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
