const { ApprovalLevel, ApprovalStatus } = require("@prisma/client");
const prisma = require("../config/prisma");

const QUOTATION_INCLUDE = {
  quotation: {
    select: { id: true, customerName: true, customerTier: true, blendedRiskScore: true, riskLevel: true, status: true },
  },
};

class ApprovalRequestEntity {
  constructor(record) {
    Object.assign(this, record);
  }
}

class ApprovalRequest {
  // Derived from the Prisma schema's enums — same single-source-of-truth rule as User.ROLES/Customer.TIERS.
  static LEVELS = Object.values(ApprovalLevel);
  static Level = ApprovalLevel;
  static STATUSES = Object.values(ApprovalStatus);
  static Status = ApprovalStatus;

  // `client` defaults to the shared singleton, but approvalRouting.service.js
  // always calls this from inside a transaction (created alongside the
  // triggering audit log, or alongside the prior level's approval).
  static async create({ quotationId, level }, client = prisma) {
    const record = await client.approvalRequest.create({ data: { quotationId, level } });
    return new ApprovalRequestEntity(record);
  }

  static async findById(id) {
    const record = await prisma.approvalRequest.findUnique({ where: { id }, include: QUOTATION_INCLUDE });
    return record ? new ApprovalRequestEntity(record) : null;
  }

  static _where({ status, level }) {
    return { ...(status ? { status } : {}), ...(level ? { level } : {}) };
  }

  // List-shaped projection (ARCHITECTURE.md §8.3) — quotation's denormalized
  // fields cover the list screen without a heavier join.
  static list({ skip, take, status, level }) {
    return prisma.approvalRequest.findMany({
      where: this._where({ status, level }),
      select: {
        id: true, quotationId: true, level: true, status: true, createdAt: true,
        quotation: { select: { customerName: true, customerTier: true, blendedRiskScore: true, riskLevel: true } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });
  }

  static count({ status, level } = {}) {
    return prisma.approvalRequest.count({ where: this._where({ status, level }) });
  }

  // quotation.service.js's replaceLines() manager-review-edit guard — "is
  // there a pending request at this level for THIS quotation". The schema
  // has no per-manager assignment concept (just one shared pending queue per
  // level), so this is as close as "assigned to them" gets: any
  // sales_manager acting on their queue can edit lines on a quotation that
  // has one of these.
  static findPending(quotationId, level) {
    return prisma.approvalRequest.findFirst({ where: { quotationId, level, status: ApprovalStatus.pending } });
  }

  // Conditional on status still being "pending" at write time — same atomic
  // double-action guard as Quotation.updateAfterSubmit (see quotation.service.js's
  // submit() comment for the reasoning). Returns matched-row count: 1 = this
  // request won the race, 0 = someone else already acted on it first.
  static async updateStatus(id, { status, actorId, reason }, client = prisma) {
    const result = await client.approvalRequest.updateMany({
      where: { id, status: ApprovalStatus.pending },
      data: { status, actorId, reason },
    });
    return result.count;
  }
}

module.exports = ApprovalRequest;
