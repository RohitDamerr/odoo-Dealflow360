const prisma = require("../config/prisma");

class StockItemEntity {
  constructor(record) {
    Object.assign(this, record);
  }
}

class StockItem {
  // One row per (warehouse, product) — re-saving the same combination
  // updates it instead of creating a duplicate (matches the @@unique).
  static async upsert({ warehouseId, productId, quantityOnHand }) {
    const record = await prisma.stockItem.upsert({
      where: { warehouseId_productId: { warehouseId, productId } },
      update: { quantityOnHand },
      create: { warehouseId, productId, quantityOnHand },
    });
    return new StockItemEntity(record);
  }

  static _where({ warehouseId, productId }) {
    return { ...(warehouseId ? { warehouseId } : {}), ...(productId ? { productId } : {}) };
  }

  static list({ skip, take, warehouseId, productId }) {
    return prisma.stockItem.findMany({
      where: this._where({ warehouseId, productId }),
      include: { warehouse: { select: { name: true } }, product: { select: { name: true } } },
      orderBy: { updatedAt: "desc" },
      skip,
      take,
    });
  }

  static count({ warehouseId, productId } = {}) {
    return prisma.stockItem.count({ where: this._where({ warehouseId, productId }) });
  }

  // Every warehouse stocking this product, cheapest-shipping warehouse
  // first — the exact order fulfillmentSplit.service.js's greedy algorithm
  // needs (fill the cheapest warehouse completely before moving to the next).
  static findForProductByCost(productId) {
    return prisma.stockItem.findMany({
      where: { productId },
      include: { warehouse: true },
      orderBy: { warehouse: { shippingCostWeight: "asc" } },
    });
  }

  // Atomic increment — safe under concurrency on its own (SQL SET reserved =
  // reserved + qty), and backstopped by the DB CHECK constraint
  // (reserved <= quantityOnHand) added in this migration, which throws if two
  // concurrent fulfillments would oversell the same stock row.
  static reserve(id, qty, client = prisma) {
    return client.stockItem.update({ where: { id }, data: { reserved: { increment: qty } } });
  }
}

module.exports = StockItem;
