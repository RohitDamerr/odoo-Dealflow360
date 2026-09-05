const asyncHandler = require("../../utils/asyncHandler");
const PriceList = require("../../models/PriceList");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

class PriceListsController {
  // PUT, not POST — re-saving the same (productId, tier, currency) updates it
  // instead of creating a duplicate row (see PriceList.upsert).
  upsert = asyncHandler(async (req, res) => {
    const priceList = await PriceList.upsert(req.body);
    res.status(201).json({ success: true, data: { priceList } });
  });

  list = asyncHandler(async (req, res) => {
    // req.validatedQuery, not req.query — see products.controller.js's comment.
    const pagination = parsePagination(req.validatedQuery);
    const filters = { productId: req.validatedQuery.productId, tier: req.validatedQuery.tier };

    const [data, totalCount] = await Promise.all([
      PriceList.list({ ...pagination, ...filters }),
      PriceList.count(filters),
    ]);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });

  remove = asyncHandler(async (req, res) => {
    await PriceList.delete(req.params.id);
    res.json({ success: true });
  });
}

module.exports = PriceListsController;
