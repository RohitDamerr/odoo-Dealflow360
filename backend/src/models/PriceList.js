const { PriceAdjustmentType } = require("@prisma/client");
const prisma = require("../config/prisma");

class PriceListEntity {
  constructor(record) {
    Object.assign(this, record);
  }
}

class PriceList {
  // Derived from the Prisma schema's enum — same single-source-of-truth rule as User.ROLES/Customer.TIERS.
  static ADJUSTMENT_TYPES = Object.values(PriceAdjustmentType);
  static AdjustmentType = PriceAdjustmentType;

  // One row per (productId, tier, currency) — re-saving the same combination
  // updates it instead of creating a duplicate (matches the @@unique in schema.prisma).
  static async upsert({ productId, tier, currency, adjustmentType, adjustmentValue }) {
    const record = await prisma.priceList.upsert({
      where: { productId_tier_currency: { productId, tier, currency } },
      update: { adjustmentType, adjustmentValue },
      create: { productId, tier, currency, adjustmentType, adjustmentValue },
    });
    return new PriceListEntity(record);
  }

  // Batch lookup for quotation-line pricing (services/pricing.service.js) —
  // one query for every line's (product, tier, currency) instead of N.
  static findManyFor(productIds, tier, currency) {
    return prisma.priceList.findMany({ where: { productId: { in: productIds }, tier, currency } });
  }

  static _where({ productId, tier }) {
    return { ...(productId ? { productId } : {}), ...(tier ? { tier } : {}) };
  }

  static list({ skip, take, productId, tier }) {
    return prisma.priceList.findMany({
      where: this._where({ productId, tier }),
      include: { product: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });
  }

  static count({ productId, tier } = {}) {
    return prisma.priceList.count({ where: this._where({ productId, tier }) });
  }

  static delete(id) {
    return prisma.priceList.delete({ where: { id } });
  }
}

module.exports = PriceList;
