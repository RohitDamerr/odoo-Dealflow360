const prisma = require("../config/prisma");

const SINGLETON_ID = "singleton";
const DEFAULT_FINANCE_ESCALATION_THRESHOLD = 5;

// Read on nearly every quotation submit, changes rarely — cached in-process,
// invalidated on save. See RISK_SCORE.md §2 and §6.
let cache = null;

class ApprovalChainRule {
  static async get() {
    if (cache) return cache;
    let record = await prisma.approvalChainRule.findUnique({ where: { id: SINGLETON_ID } });
    if (!record) {
      record = await prisma.approvalChainRule.create({
        data: { id: SINGLETON_ID, financeEscalationThreshold: DEFAULT_FINANCE_ESCALATION_THRESHOLD },
      });
    }
    cache = record;
    return cache;
  }

  static async save({ financeEscalationThreshold }) {
    cache = await prisma.approvalChainRule.upsert({
      where: { id: SINGLETON_ID },
      update: { financeEscalationThreshold },
      create: { id: SINGLETON_ID, financeEscalationThreshold },
    });
    return cache;
  }
}

module.exports = ApprovalChainRule;
