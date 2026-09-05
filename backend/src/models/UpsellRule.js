const prisma = require("../config/prisma");

class UpsellRuleEntity {
  constructor(record) {
    Object.assign(this, record);
  }
}

class UpsellRule {
  static async create({ sourceProductId, suggestedProductId, coPurchaseWeight, promoted, minMarginThreshold }) {
    const record = await prisma.upsellRule.create({
      data: { sourceProductId, suggestedProductId, coPurchaseWeight, promoted, minMarginThreshold },
    });
    return new UpsellRuleEntity(record);
  }

  static list({ skip, take, sourceProductId }) {
    return prisma.upsellRule.findMany({
      where: sourceProductId ? { sourceProductId } : {},
      include: { suggestedProduct: { select: { id: true, name: true, price: true, cost: true } } },
      orderBy: { coPurchaseWeight: "desc" },
      skip,
      take,
    });
  }

  static count({ sourceProductId } = {}) {
    return prisma.upsellRule.count({ where: sourceProductId ? { sourceProductId } : {} });
  }

  static delete(id) {
    return prisma.upsellRule.delete({ where: { id } });
  }

  // Every rule pairing FROM any of these source products — ranked by
  // co-purchase weight, promoted ones bubbled up. upsell.service.js filters
  // by margin threshold afterward (needs live product cost/price, not stored here).
  static findForSourceProducts(sourceProductIds) {
    return prisma.upsellRule.findMany({
      where: { sourceProductId: { in: sourceProductIds } },
      include: { suggestedProduct: true },
      orderBy: [{ promoted: "desc" }, { coPurchaseWeight: "desc" }],
    });
  }
}

module.exports = UpsellRule;
