const Product = require("../models/Product");
const PriceList = require("../models/PriceList");
const ApiError = require("../utils/ApiError");

// Multi-currency is a bonus per the PS, not required — one default currency
// for pricelist lookups until that's built out for real.
const DEFAULT_CURRENCY = "USD";

// Resolves server-side unit prices for quotation lines — never trust a
// client-supplied price (RISK_SCORE.md's whole premise depends on the
// discount being checked against a price the client didn't choose).
class PricingService {
  resolveUnitPrice(basePrice, priceListRow) {
    if (!priceListRow || priceListRow.adjustmentType === PriceList.AdjustmentType.none) return basePrice;
    if (priceListRow.adjustmentType === PriceList.AdjustmentType.percent_off) {
      return basePrice * (1 - priceListRow.adjustmentValue / 100);
    }
    if (priceListRow.adjustmentType === PriceList.AdjustmentType.fixed_price) {
      return priceListRow.adjustmentValue;
    }
    return basePrice;
  }

  // Batched — one query for all products/pricelists in the line set, not N.
  async priceLines(lines, tier) {
    const productIds = [...new Set(lines.map((l) => l.productId))];
    const [products, priceLists] = await Promise.all([
      Product.findManyByIds(productIds),
      PriceList.findManyFor(productIds, tier, DEFAULT_CURRENCY),
    ]);

    return lines.map((line) => {
      const product = products.find((p) => p.id === line.productId);
      if (!product) throw new ApiError(404, `Product not found: ${line.productId}`);
      const priceRow = priceLists.find((p) => p.productId === line.productId);
      return { ...line, unitPrice: this.resolveUnitPrice(product.price, priceRow) };
    });
  }
}

module.exports = PricingService;
