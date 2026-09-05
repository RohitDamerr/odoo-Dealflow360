const prisma = require("../config/prisma");
const Quotation = require("../models/Quotation");
const StockItem = require("../models/StockItem");
const FulfillmentSplit = require("../models/FulfillmentSplit");
const AuditLog = require("../models/AuditLog");
const ApiError = require("../utils/ApiError");

// Given order lines + StockItem availability per warehouse, produces a split
// that minimizes shipment count using shipping-cost weighting (PS's exact
// wording) — implemented as: fill the cheapest warehouse completely before
// moving to the next, rather than spreading qty evenly across all of them.
class FulfillmentSplitService {
  _assertApproved(quotation) {
    if (quotation.status !== Quotation.Status.approved) {
      throw new ApiError(409, `Quotation must be approved before fulfillment (current status: ${quotation.status})`);
    }
  }

  async _assertNotAlreadyFulfilled(quotationId) {
    const existing = await FulfillmentSplit.findByQuotationId(quotationId);
    if (existing.length > 0) throw new ApiError(409, "This quotation has already been fulfilled");
  }

  async _suggestForLine(productId, qtyNeeded) {
    const stockItems = await StockItem.findForProductByCost(productId);
    const allocations = [];
    let remaining = qtyNeeded;

    for (const item of stockItems) {
      if (remaining <= 0) break;
      const available = item.quantityOnHand - item.reserved;
      if (available <= 0) continue;
      const qty = Math.min(available, remaining);
      allocations.push({
        warehouseId: item.warehouseId,
        warehouseName: item.warehouse.name,
        qty,
        shipmentCost: qty * item.warehouse.shippingCostWeight,
      });
      remaining -= qty;
    }

    if (remaining > 0) {
      allocations.push({ warehouseId: null, warehouseName: null, qty: remaining, shipmentCost: 0, backorder: true });
    }
    return allocations;
  }

  // Only one_time lines need physical fulfillment — subscription lines are
  // billed, not shipped. Read-only preview, no DB write.
  async suggest(quotation) {
    this._assertApproved(quotation);
    const physicalLines = quotation.lines.filter((l) => l.lineType === Quotation.LineType.one_time);
    return Promise.all(
      physicalLines.map(async (line) => ({
        quotationLineId: line.id,
        productId: line.productId,
        productName: line.product.name,
        qtyNeeded: line.qty,
        allocations: await this._suggestForLine(line.productId, line.qty),
      }))
    );
  }

  // Recomputes the suggestion fresh (never trusts a client-echoed one) and persists it.
  async accept(quotation, actor) {
    this._assertApproved(quotation);
    await this._assertNotAlreadyFulfilled(quotation.id);
    const suggestion = await this.suggest(quotation);
    return this._persist(quotation.id, suggestion, actor.id, "accept_suggested_split");
  }

  // `overrideLines`: [{ quotationLineId, allocations: [{ warehouseId, qty }] }]
  // Any shortfall against the line's own qty is auto-filled as a backorder
  // row — the rep doesn't have to declare it explicitly.
  async override(quotation, overrideLines, actor) {
    this._assertApproved(quotation);
    await this._assertNotAlreadyFulfilled(quotation.id);

    const lineById = new Map(quotation.lines.map((l) => [l.id, l]));

    const suggestion = overrideLines.map(({ quotationLineId, allocations }) => {
      const line = lineById.get(quotationLineId);
      if (!line) throw new ApiError(404, `Quotation line not found: ${quotationLineId}`);

      const allocatedQty = allocations.reduce((sum, a) => sum + a.qty, 0);
      if (allocatedQty > line.qty) {
        throw new ApiError(400, `Allocated qty (${allocatedQty}) exceeds line qty (${line.qty}) for line ${quotationLineId}`);
      }

      const resolved = allocations.map((a) => ({ warehouseId: a.warehouseId, qty: a.qty, shipmentCost: 0 }));
      const shortfall = line.qty - allocatedQty;
      if (shortfall > 0) resolved.push({ warehouseId: null, qty: shortfall, backorder: true, shipmentCost: 0 });

      return { quotationLineId, productId: line.productId, allocations: resolved };
    });

    return this._persist(quotation.id, suggestion, actor.id, "override_split");
  }

  async _persist(quotationId, suggestion, actorId, auditAction) {
    try {
      return await prisma.$transaction(async (tx) => {
        const created = [];
        for (const line of suggestion) {
          for (const alloc of line.allocations) {
            const status = alloc.backorder ? FulfillmentSplit.Status.backorder : FulfillmentSplit.Status.fulfilled;

            if (!alloc.backorder) {
              // Reserve first — the DB CHECK constraint (reserved <= quantityOnHand,
              // added in this migration) throws if this would oversell; caught below.
              const stockItem = await tx.stockItem.findUnique({
                where: { warehouseId_productId: { warehouseId: alloc.warehouseId, productId: line.productId } },
              });
              if (!stockItem) throw new ApiError(404, `No stock record for this product at warehouse ${alloc.warehouseId}`);
              await StockItem.reserve(stockItem.id, alloc.qty, tx);
            }

            const split = await FulfillmentSplit.create(
              {
                quotationId,
                quotationLineId: line.quotationLineId,
                warehouseId: alloc.warehouseId,
                qty: alloc.qty,
                shipmentCost: alloc.shipmentCost || 0,
                status,
              },
              tx
            );
            created.push(split);
          }
        }

        await AuditLog.write({ entityType: "Quotation", entityId: quotationId, action: auditAction, actorId }, tx);
        return created;
      });
    } catch (err) {
      // Verified empirically: a CHECK constraint violation surfaces as a
      // PrismaClientUnknownRequestError (not the P2xxx "known request error"
      // codes — those are for things like unique-constraint violations), so
      // err.code is undefined here. Match on the constraint name instead —
      // still specific enough to not swallow an unrelated DB error.
      if (err.message && err.message.includes("reserved_within_stock")) {
        throw new ApiError(409, "Not enough stock available — someone else may have just reserved it");
      }
      throw err;
    }
  }
}

module.exports = FulfillmentSplitService;
