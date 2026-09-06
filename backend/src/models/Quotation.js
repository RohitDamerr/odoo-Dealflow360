const { QuotationStatus, RiskLevel, LineType } = require("@prisma/client");
const prisma = require("../config/prisma");

const LINE_INCLUDE = { lines: { include: { product: { select: { id: true, name: true, category: true } } } } };

class QuotationEntity {
  constructor(record) {
    Object.assign(this, record);
  }
}

class Quotation {
  // Derived from the Prisma schema's enums — same single-source-of-truth rule as User.ROLES/Customer.TIERS.
  static STATUSES = Object.values(QuotationStatus);
  static Status = QuotationStatus;
  static RISK_LEVELS = Object.values(RiskLevel);
  static LINE_TYPES = Object.values(LineType);
  static LineType = LineType;

  // `client` defaults to the shared singleton, but a caller inside
  // prisma.$transaction(async (tx) => ...) passes `tx` so this write commits/
  // rolls back atomically with whatever else the transaction did (e.g. the
  // paired AuditLog.write in quotation.service.js).
  static async create({ customerId, repId, customerName, customerTier, lines, selfService }, client = prisma) {
    const record = await client.quotation.create({
      data: { customerId, repId, customerName, customerTier, lines: { create: lines }, selfService: !!selfService },
      include: LINE_INCLUDE,
    });
    return new QuotationEntity(record);
  }

  static async findById(id) {
    const record = await prisma.quotation.findUnique({ where: { id }, include: LINE_INCLUDE });
    return record ? new QuotationEntity(record) : null;
  }

  // `excludeStatuses` only applies when `status` isn't explicitly given —
  // portal.controller.js uses this to hide `draft` quotations from the
  // customer's list by default (a rep-internal work-in-progress state) while
  // leaving every internal caller (no excludeStatuses passed) unaffected. An
  // explicit `status` filter always wins outright — the portal controller is
  // responsible for refusing `status: "draft"` itself before calling this
  // (see listMyQuotations), so this method never needs to reconcile the two.
  static _where({ scope, status, excludeStatuses }) {
    return {
      ...scope,
      ...(status ? { status } : excludeStatuses?.length ? { status: { notIn: excludeStatuses } } : {}),
    };
  }

  // List-shaped projection (ARCHITECTURE.md §8.3) — denormalized customerName/
  // customerTier already cover the list/kanban screen, no join needed.
  static list({ skip, take, scope, status, excludeStatuses }) {
    return prisma.quotation.findMany({
      where: this._where({ scope, status, excludeStatuses }),
      select: {
        id: true, customerId: true, customerName: true, customerTier: true, status: true,
        blendedRiskScore: true, riskLevel: true, repId: true, createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });
  }

  static count({ scope, status, excludeStatuses } = {}) {
    return prisma.quotation.count({ where: this._where({ scope, status, excludeStatuses }) });
  }

  // Strips a fetched line (id/quotationId/createdAt/nested product) down to
  // exactly the create-input shape `lines: { create: [...] }` expects
  // elsewhere (create/replaceLines) — the only shape `lastApprovedSnapshot`
  // is ever stored in or restored from.
  static toLineInput(lines) {
    return lines.map(({ productId, qty, unitPrice, discountPercent, lineType, subscriptionPlanId }) => ({
      productId, qty, unitPrice, discountPercent, lineType, subscriptionPlanId,
    }));
  }

  // quotation.service.js's replaceLines() manager-review-edit branch — a
  // sales_manager adjusting a line's discount on a still-`pending_approval`
  // quotation. Deliberately does NOT touch `status` (stays pending_approval,
  // still in the manager's queue) or ApprovalRequest rows — approve()
  // already re-reads `quotation.riskLevel` live at approval time to decide
  // the next level, so just refreshing these three fields here is enough for
  // a risk-level increase to correctly escalate to finance the moment the
  // manager approves (no extra escalation logic needed here).
  static async updateRiskFields(id, { blendedRiskScore, riskLevel, lineRiskSnapshot }, client = prisma) {
    const record = await client.quotation.update({
      where: { id },
      data: { blendedRiskScore, riskLevel, lineRiskSnapshot },
      include: LINE_INCLUDE,
    });
    return new QuotationEntity(record);
  }

  // Replaces the whole line set — same "replace, don't diff" pattern as
  // Product.update's variants (only valid while status is draft; the service
  // layer enforces that, not the model).
  static async replaceLines(id, lines, client = prisma) {
    const record = await client.quotation.update({
      where: { id },
      data: { lines: { deleteMany: {}, create: lines } },
      include: LINE_INCLUDE,
    });
    return new QuotationEntity(record);
  }

  // Conditional on status still being "draft" at write time — an atomic
  // guard against two concurrent submits both succeeding (read-then-write
  // would let both requests pass a status check and then both write; this
  // makes the write itself the check). updateMany can't do nested relation
  // writes, only scalar fields, which is exactly what this update needs.
  // Returns how many rows matched: 1 = this request won the race, 0 = someone
  // else already submitted it first.
  // `approvedLinesSnapshot`, when given, is only ever meaningful alongside
  // `status: "approved"` (submit()'s auto-approve path, risk score 0) —
  // freezes the just-submitted lines as the rollback target for a LATER
  // renegotiation rejection (see rollbackToLastApproved below).
  static async updateAfterSubmit(id, { blendedRiskScore, riskLevel, lineRiskSnapshot, status, approvedLinesSnapshot }, client = prisma) {
    const result = await client.quotation.updateMany({
      where: { id, status: QuotationStatus.draft },
      data: {
        blendedRiskScore, riskLevel, lineRiskSnapshot, status,
        ...(status === QuotationStatus.approved ? { lastApprovedSnapshot: approvedLinesSnapshot } : {}),
      },
    });
    return result.count;
  }

  // Generic status transition — used by approvalRouting.service.js when an
  // approval/rejection/return-for-revision resolves the quotation's fate.
  // Unconditional (no atomic guard) because it's only ever called from
  // inside ApprovalRequest.updateStatus's own atomic-guarded transaction —
  // the race is already resolved by the time this runs.
  static async updateStatus(id, status, client = prisma) {
    const record = await client.quotation.update({ where: { id }, data: { status } });
    return new QuotationEntity(record);
  }

  // approvalRouting.service.js's approve() finalize branch — same
  // rollback-target freeze as updateAfterSubmit above, just for the
  // human-approval path instead of the risk-score-0 auto-approve path.
  static async markApproved(id, lastApprovedSnapshot, client = prisma) {
    const record = await client.quotation.update({ where: { id }, data: { status: QuotationStatus.approved, lastApprovedSnapshot } });
    return new QuotationEntity(record);
  }

  // approvalRouting.service.js's reject() — only for a RENEGOTIATION resubmit
  // being rejected (a lastApprovedSnapshot exists from before that resubmit).
  // Restores the pre-renegotiation lines and puts the quotation back to
  // "approved" (still visible/negotiable to the customer) instead of killing
  // the whole deal over one declined ask. Returns null (does nothing) if
  // there's no snapshot to roll back to — the caller's cue that this was a
  // real, first-ever rejection instead, with nothing to fall back to.
  static async rollbackToLastApproved(id, client = prisma) {
    const current = await client.quotation.findUnique({ where: { id }, select: { lastApprovedSnapshot: true } });
    if (!current?.lastApprovedSnapshot) return null;

    const record = await client.quotation.update({
      where: { id },
      data: { status: QuotationStatus.approved, lines: { deleteMany: {}, create: current.lastApprovedSnapshot } },
      include: LINE_INCLUDE,
    });
    return new QuotationEntity(record);
  }

  // Simple load-balancing for customer self-service requests
  // (portalNegotiation.service.js's requestQuote) — this schema has no
  // team/manager-assignment concept to route by, so "fewest currently-open
  // (non-terminal) quotations" is the fairest available signal. Takes a
  // caller-supplied candidate list (the sales_rep ids) rather than querying
  // User itself, keeping this a Quotation-only concern.
  static async leastLoadedSalesRepId(salesRepIds) {
    if (salesRepIds.length === 0) return null;
    const counts = await prisma.quotation.groupBy({
      by: ["repId"],
      where: { repId: { in: salesRepIds }, status: { notIn: [QuotationStatus.confirmed, QuotationStatus.rejected] } },
      _count: { _all: true },
    });
    const countByRep = new Map(counts.map((c) => [c.repId, c._count._all]));
    return salesRepIds.reduce((best, id) => {
      const count = countByRep.get(id) || 0;
      return best === null || count < best.count ? { id, count } : best;
    }, null).id;
  }
}

module.exports = Quotation;
