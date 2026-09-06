const prisma = require("../../config/prisma");
const Quotation = require("../../models/Quotation");
const Customer = require("../../models/Customer");
const Product = require("../../models/Product");
const AuditLog = require("../../models/AuditLog");
const NegotiationMessage = require("../../models/NegotiationMessage");
const ApprovalRequest = require("../../models/ApprovalRequest");
const PricingService = require("../../services/pricing.service");
const RiskScoreService = require("../../services/riskScore.service");
const ApprovalRoutingService = require("../../services/approvalRouting.service");
const ApiError = require("../../utils/ApiError");

// Data-scope layer (RBAC.md §4) — same query, different filter per role.
// sales_rep sees only their own deals; everyone else internal sees all.
function quotationScope(user) {
  if (user.role === "sales_rep") return { repId: user.id };
  return {};
}

class QuotationService {
  constructor(
    pricingService = PricingService,
    riskScoreService = new RiskScoreService(),
    approvalRoutingService = new ApprovalRoutingService()
  ) {
    this.pricingService = pricingService;
    this.riskScoreService = riskScoreService;
    this.approvalRoutingService = approvalRoutingService;
  }

  // Quotation.create + AuditLog.write commit/rollback together — a crash
  // between the two can't leave a quotation with no audit trail.
  async create({ customerId, repId, lines, selfService }) {
    const customer = await Customer.findById(customerId);
    if (!customer) throw new ApiError(404, "Customer not found");

    // Use new pricing service for comprehensive pricing calculation
    const pricingResult = await this.pricingService.calculateQuotationPricing(customerId, lines);

    return prisma.$transaction(async (tx) => {
      const quotation = await Quotation.create(
        { 
          customerId, 
          repId, 
          customerName: customer.name, 
          customerTier: customer.tier, 
          lines: pricingResult.lines, 
          selfService,
          totalAmount: pricingResult.totalAmount,
          totalDiscount: pricingResult.totalDiscount,
          blendedRiskScore: pricingResult.blendedRiskScore
        },
        tx
      );
      await AuditLog.write({ entityType: "Quotation", entityId: quotation.id, action: "create", actorId: repId }, tx);
      return quotation;
    });
  }

  async getOne(id, user) {
    const quotation = await Quotation.findById(id);
    if (!quotation) throw new ApiError(404, "Quotation not found");
    if (user.role === "sales_rep" && quotation.repId !== user.id) {
      throw new ApiError(403, "Insufficient permissions");
    }
    return quotation;
  }

  // `customerId`, when given, NARROWS a role's existing scope rather than
  // replacing it — a sales_rep filtering to one customer still only ever
  // sees their OWN quotations for that customer (repId stays in the merged
  // scope); every other role just adds the customerId filter on top of
  // their already-unscoped view.
  list(user, { page, limit, status, customerId }) {
    const scope = { ...quotationScope(user), ...(customerId ? { customerId } : {}) };
    return Promise.all([
      Quotation.list({ skip: (page - 1) * limit, take: limit, scope, status }),
      Quotation.count({ scope, status }),
    ]);
  }

  // Draft edits are the normal build-the-quote case. The other three
  // (approved/sent/negotiation) are the renegotiation case — a rep acting on
  // a customer comment/counter-discount (PS step 7): editing a line there
  // resets status back to draft in the SAME write, so submit() below (called
  // next, unmodified) re-runs the full risk-score + approval-routing engine
  // from scratch — no parallel "renegotiation approval" path to keep in sync.
  // pending_approval/rejected/confirmed are deliberately NOT editable — a
  // quotation mid-approval or already confirmed isn't the rep's to silently
  // rewrite.
  static EDITABLE_STATUSES = [Quotation.Status.draft, Quotation.Status.approved, Quotation.Status.sent, Quotation.Status.negotiation];

  async replaceLines(id, lines, actor) {
    const quotation = await this.getOne(id, actor);

    // sales_manager gets a completely different, narrower path — reviewing a
    // quotation currently sitting in THEIR pending queue, not rep/admin's
    // draft-or-renegotiation editing below (see _managerReviewEditLines).
    if (actor.role === "sales_manager") {
      return this._managerReviewEditLines(quotation, lines, actor);
    }

    if (!QuotationService.EDITABLE_STATUSES.includes(quotation.status)) {
      throw new ApiError(409, `Cannot edit lines while status is: ${quotation.status}`);
    }
    const wasRenegotiation = quotation.status !== Quotation.Status.draft;

    const pricedLines = await this.pricingService.priceLines(lines, quotation.customerTier);

    return prisma.$transaction(async (tx) => {
      const updated = await Quotation.replaceLines(id, pricingResult.lines, tx);
      if (wasRenegotiation) {
        await Quotation.updateStatus(id, Quotation.Status.draft, tx);
      }
      await AuditLog.write(
        {
          entityType: "Quotation",
          entityId: id,
          action: "update_lines",
          actorId: actor.id,
          reason: wasRenegotiation ? `renegotiation edit while ${quotation.status} — reset to draft for resubmit` : undefined,
        },
        tx
      );
      return wasRenegotiation ? { ...updated, status: Quotation.Status.draft } : updated;
    });
  }

  // A manager adjusting a line's discount DURING their review, instead of
  // just accepting/rejecting the rep's numbers as-is (PS: "give discounts
  // within rules"). Only valid while the quotation is still `pending_approval`
  // AND there's a pending manager-level ApprovalRequest for it (the schema
  // has no per-manager assignment, just one shared pending queue per level —
  // this is as close to "assigned to them" as it gets). Deliberately does
  // NOT touch status or any ApprovalRequest row: approve() (approvalRouting.
  // service.js) already re-reads quotation.riskLevel LIVE at the moment of
  // approval to decide the next level in the chain, so refreshing riskLevel/
  // blendedRiskScore/lineRiskSnapshot here is the whole fix — if the
  // manager's edit pushes the score into the high band, their own eventual
  // approve() call will correctly create the finance-level row that wasn't
  // there before, with zero extra escalation logic needed in this method.
  async _managerReviewEditLines(quotation, lines, actor) {
    if (quotation.status !== Quotation.Status.pending_approval) {
      throw new ApiError(409, `A manager can only adjust lines while a quotation is pending_approval (current status: ${quotation.status})`);
    }
    const pendingManagerRequest = await ApprovalRequest.findPending(quotation.id, ApprovalRequest.Level.manager);
    if (!pendingManagerRequest) {
      throw new ApiError(403, "No pending manager-level approval request for this quotation is in your queue");
    }

    const pricedLines = await this.pricingService.priceLines(lines, quotation.customerTier);

    return prisma.$transaction(async (tx) => {
      const updated = await Quotation.replaceLines(quotation.id, pricedLines, tx);
      const { blendedRiskScore, lineRiskSnapshot } = await this.riskScoreService.computeBlendedRiskScore(updated.lines, quotation.customerTier);
      const { riskLevel } = await this.riskScoreService.determineApprovalLevel(blendedRiskScore);
      const reScored = await Quotation.updateRiskFields(quotation.id, { blendedRiskScore, riskLevel, lineRiskSnapshot }, tx);

      await AuditLog.write(
        {
          entityType: "Quotation",
          entityId: quotation.id,
          action: "manager_adjusted_lines",
          actorId: actor.id,
          reason: `manager edited lines during review — recomputed blended risk score ${blendedRiskScore} (${riskLevel})`,
        },
        tx
      );
      return reScored;
    });
  }

  // Computes the blended risk score, then persists it with an atomic
  // conditional update (Quotation.updateAfterSubmit) so two concurrent
  // submits of the same quotation can't both succeed — the loser gets a 409
  // instead of silently double-writing/double-logging. If approval is
  // needed, the first ApprovalRequest is created in the same transaction
  // (approvalRouting.service.js) — everything commits or rolls back together.
  async submit(id, actor) {
    const quotation = await this.getOne(id, actor);
    if (quotation.status !== Quotation.Status.draft) {
      throw new ApiError(409, `Cannot submit a quotation in status: ${quotation.status}`);
    }

    const { blendedRiskScore, lineRiskSnapshot } = await this.riskScoreService.computeBlendedRiskScore(
      quotation.lines,
      quotation.customerTier
    );
    const { riskLevel, levels } = await this.riskScoreService.determineApprovalLevel(blendedRiskScore);
    const status = levels.length ? Quotation.Status.pending_approval : Quotation.Status.approved;
    // Only meaningful alongside status:approved — freezes this submission's
    // lines as the rollback target if a LATER renegotiation gets rejected
    // (see Quotation.rollbackToLastApproved).
    const approvedLinesSnapshot = status === Quotation.Status.approved ? Quotation.toLineInput(quotation.lines) : undefined;

    const updated = await prisma.$transaction(async (tx) => {
      const matchedCount = await Quotation.updateAfterSubmit(id, { blendedRiskScore, riskLevel, lineRiskSnapshot, status, approvedLinesSnapshot }, tx);
      if (matchedCount === 0) {
        throw new ApiError(409, "This quotation was already submitted by another request");
      }

      await AuditLog.write(
        {
          entityType: "Quotation",
          entityId: id,
          action: "submit",
          actorId: actor.id,
          reason: `blended risk score ${blendedRiskScore} (${riskLevel})`,
        },
        tx
      );

      if (levels.length) {
        await this.approvalRoutingService.createApprovalChain({ id, riskLevel }, actor.id, tx);
      }

      // updateMany doesn't return the row — merge in-memory instead of an
      // extra round-trip; we already know exactly what fields changed.
      return { ...quotation, blendedRiskScore, riskLevel, lineRiskSnapshot, status };
    });

    return { quotation: updated, levels };
  }

  // PS: "Sales Rep responds to customer negotiation requests" — the rep side
  // of the same thread the portal customer writes to (portalNegotiation.service.js).
  // Reuses the exact same NegotiationMessage model/type, just written from the
  // internal side instead of the portal side — one thread, two writers.
  async getMessages(id, actor) {
    await this.getOne(id, actor); // ownership + existence check
    return NegotiationMessage.findByQuotationId(id);
  }

  async postMessage(id, actor, { quotationLineId, comment }) {
    await this.getOne(id, actor);
    return NegotiationMessage.create({ quotationId: id, quotationLineId, type: NegotiationMessage.Type.comment, comment, authorRole: actor.role });
  }

  // Live, per-line — no quotation needs to exist yet, no DB write.
  async checkDiscount({ productId, customerId, discountPercent }) {
    const [product, customer] = await Promise.all([Product.findById(productId), Customer.findById(customerId)]);
    if (!product) throw new ApiError(404, "Product not found");
    if (!customer) throw new ApiError(404, "Customer not found");
    return this.riskScoreService.checkLineDiscount(discountPercent, product.category, customer.tier);
  }
}

module.exports = QuotationService;
