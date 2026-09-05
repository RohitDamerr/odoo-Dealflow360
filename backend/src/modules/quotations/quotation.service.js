const prisma = require("../../config/prisma");
const Quotation = require("../../models/Quotation");
const Customer = require("../../models/Customer");
const Product = require("../../models/Product");
const AuditLog = require("../../models/AuditLog");
const NegotiationMessage = require("../../models/NegotiationMessage");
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
    pricingService = new PricingService(),
    riskScoreService = new RiskScoreService(),
    approvalRoutingService = new ApprovalRoutingService()
  ) {
    this.pricingService = pricingService;
    this.riskScoreService = riskScoreService;
    this.approvalRoutingService = approvalRoutingService;
  }

  // Quotation.create + AuditLog.write commit/rollback together — a crash
  // between the two can't leave a quotation with no audit trail.
  async create({ customerId, repId, lines }) {
    const customer = await Customer.findById(customerId);
    if (!customer) throw new ApiError(404, "Customer not found");

    const pricedLines = await this.pricingService.priceLines(lines, customer.tier);

    return prisma.$transaction(async (tx) => {
      const quotation = await Quotation.create(
        { customerId, repId, customerName: customer.name, customerTier: customer.tier, lines: pricedLines },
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

  list(user, { page, limit, status }) {
    const scope = quotationScope(user);
    return Promise.all([
      Quotation.list({ skip: (page - 1) * limit, take: limit, scope, status }),
      Quotation.count({ scope, status }),
    ]);
  }

  async replaceLines(id, lines, actor) {
    const quotation = await this.getOne(id, actor);
    if (quotation.status !== Quotation.Status.draft) {
      throw new ApiError(409, `Only draft quotations can have their lines edited (current status: ${quotation.status})`);
    }

    const pricedLines = await this.pricingService.priceLines(lines, quotation.customerTier);

    return prisma.$transaction(async (tx) => {
      const updated = await Quotation.replaceLines(id, pricedLines, tx);
      await AuditLog.write({ entityType: "Quotation", entityId: id, action: "update_lines", actorId: actor.id }, tx);
      return updated;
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

    const updated = await prisma.$transaction(async (tx) => {
      const matchedCount = await Quotation.updateAfterSubmit(id, { blendedRiskScore, riskLevel, lineRiskSnapshot, status }, tx);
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
