const prisma = require("../config/prisma");

const SINGLETON_ID = "singleton";

// Read on nearly every quotation submit, changes rarely (admin config save) —
// cached in-process, invalidated on save. See RISK_SCORE.md §2.
let cache = null;

class DiscountConfig {
  static async get() {
    if (cache) return cache;
    let record = await prisma.discountConfig.findUnique({ where: { id: SINGLETON_ID } });
    if (!record) {
      // sensible empty default so the app works before an admin configures anything
      record = await prisma.discountConfig.create({
        data: { id: SINGLETON_ID, tierCeilings: [], categoryCeilings: [] },
      });
    }
    cache = record;
    return cache;
  }

  static async save({ tierCeilings, categoryCeilings }) {
    cache = await prisma.discountConfig.upsert({
      where: { id: SINGLETON_ID },
      update: { tierCeilings, categoryCeilings },
      create: { id: SINGLETON_ID, tierCeilings, categoryCeilings },
    });
    return cache;
  }
}

module.exports = DiscountConfig;
