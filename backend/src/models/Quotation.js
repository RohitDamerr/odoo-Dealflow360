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

  static async create({ customerId, repId, customerName, customerTier, lines }) {
    const record = await prisma.quotation.create({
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
  static async replaceLines(id, lines) {
    const record = await prisma.quotation.update({
      where: { id },
      data: { lines: { deleteMany: {}, create: lines } },
      include: LINE_INCLUDE,
    });
    return new QuotationEntity(record);
  }

  static async updateAfterSubmit(id, { blendedRiskScore, riskLevel, lineRiskSnapshot, status }) {
    const record = await prisma.quotation.update({
      where: { id },
      data: { blendedRiskScore, riskLevel, lineRiskSnapshot, status },
    });
    return new QuotationEntity(record);
  }
}

module.exports = Quotation;
