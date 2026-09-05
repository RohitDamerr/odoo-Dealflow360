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
  static async create({ customerId, repId, customerName, customerTier, lines }, client = prisma) {
    const record = await client.quotation.create({
      data: { customerId, repId, customerName, customerTier, lines: { create: lines } },
      include: LINE_INCLUDE,
    });
    return new QuotationEntity(record);
  }

  static async findById(id) {
    const record = await prisma.quotation.findUnique({ where: { id }, include: LINE_INCLUDE });
    return record ? new QuotationEntity(record) : null;
  }

  static _where({ scope, status }) {
    return { ...scope, ...(status ? { status } : {}) };
  }

  // List-shaped projection (ARCHITECTURE.md §8.3) — denormalized customerName/
  // customerTier already cover the list/kanban screen, no join needed.
  static list({ skip, take, scope, status }) {
    return prisma.quotation.findMany({
      where: this._where({ scope, status }),
      select: {
        id: true, customerName: true, customerTier: true, status: true,
        blendedRiskScore: true, riskLevel: true, repId: true, createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });
  }

  static count({ scope, status } = {}) {
    return prisma.quotation.count({ where: this._where({ scope, status }) });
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
  static async updateAfterSubmit(id, { blendedRiskScore, riskLevel, lineRiskSnapshot, status }, client = prisma) {
    const result = await client.quotation.updateMany({
      where: { id, status: QuotationStatus.draft },
      data: { blendedRiskScore, riskLevel, lineRiskSnapshot, status },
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
}

module.exports = Quotation;
