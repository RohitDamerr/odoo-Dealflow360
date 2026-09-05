const { FulfillmentStatus } = require("@prisma/client");
const prisma = require("../config/prisma");

class FulfillmentSplitEntity {
  constructor(record) {
    Object.assign(this, record);
  }
}

class FulfillmentSplit {
  static STATUSES = Object.values(FulfillmentStatus);
  static Status = FulfillmentStatus;

  static create({ quotationId, quotationLineId, warehouseId, qty, shipmentCost, status }, client = prisma) {
    return client.fulfillmentSplit.create({
      data: { quotationId, quotationLineId, warehouseId, qty, shipmentCost, status },
    });
  }

  // Full detail for one order's fulfillment screen — warehouse + product names.
  static findByQuotationId(quotationId) {
    return prisma.fulfillmentSplit.findMany({
      where: { quotationId },
      include: {
        warehouse: { select: { id: true, name: true } },
        quotationLine: { select: { productId: true, product: { select: { name: true } } } },
      },
      orderBy: { createdAt: "asc" },
    });
  }

  // `repId` scopes to one sales_rep's own quotations only (FulfillmentSplit
  // has no repId column of its own — it's reached via the owning Quotation,
  // a nested relation filter) — passed by the controller only when the
  // caller is a sales_rep, so every other role sees the unfiltered set.
  static _where({ status, warehouseId, repId }) {
    return {
      ...(status ? { status } : {}),
      ...(warehouseId ? { warehouseId } : {}),
      ...(repId ? { quotation: { repId } } : {}),
    };
  }

  // Raw split rows, filterable by warehouse/status (e.g. "backorder" rows
  // outstanding for one warehouse) — not the fully aggregated "orders
  // awaiting fulfillment per warehouse" mockup view, which would need a
  // heavier group-by; this covers the same underlying need more simply.
  static list({ skip, take, status, warehouseId, repId }) {
    return prisma.fulfillmentSplit.findMany({
      where: this._where({ status, warehouseId, repId }),
      include: {
        warehouse: { select: { name: true } },
        quotation: { select: { customerName: true } },
        quotationLine: { select: { product: { select: { name: true } } } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });
  }

  static count({ status, warehouseId, repId } = {}) {
    return prisma.fulfillmentSplit.count({ where: this._where({ status, warehouseId, repId }) });
  }
}

module.exports = FulfillmentSplit;
