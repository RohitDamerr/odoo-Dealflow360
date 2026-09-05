const UpsellRule = require("../models/UpsellRule");

// Ranks candidate products from UpsellRule (co-purchase weight + promoted
// flag), filters by minMarginThreshold, so only healthy-margin suggestions
// surface (PS's exact wording).
class UpsellService {
  _marginPercent(product) {
    if (!product.price) return 0;
    return ((product.price - product.cost) / product.price) * 100;
  }

  // `cartProductIds` = every distinct product already in the quotation's
  // lines — a rule suggesting something already in the cart is dropped, and
  // duplicate suggestions across multiple source lines are de-duplicated
  // (keeping the highest-ranked one, since findForSourceProducts is already
  // ordered promoted-first then by weight).
  async suggest(cartProductIds) {
    if (!cartProductIds.length) return [];

    const rules = await UpsellRule.findForSourceProducts(cartProductIds);
    const cartSet = new Set(cartProductIds);
    const seen = new Set();
    const suggestions = [];

    for (const rule of rules) {
      const product = rule.suggestedProduct;
      if (cartSet.has(product.id) || seen.has(product.id)) continue;

      const marginPercent = this._marginPercent(product);
      if (marginPercent < rule.minMarginThreshold) continue;

      seen.add(product.id);
      suggestions.push({
        productId: product.id,
        productName: product.name,
        price: product.price,
        marginDelta: product.price - product.cost, // profit contributed if this one unit is added
        marginPercent,
        promoted: rule.promoted,
        coPurchaseWeight: rule.coPurchaseWeight,
      });
    }

    return suggestions;
  }
}

module.exports = UpsellService;
