const asyncHandler = require("../../utils/asyncHandler");
const UpsellRule = require("../../models/UpsellRule");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

class UpsellRulesController {
  create = asyncHandler(async (req, res) => {
    const rule = await UpsellRule.create(req.body);
    res.status(201).json({ success: true, data: { rule } });
  });

  list = asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.validatedQuery);
    const filters = { sourceProductId: req.validatedQuery.sourceProductId };

    const [data, totalCount] = await Promise.all([UpsellRule.list({ ...pagination, ...filters }), UpsellRule.count(filters)]);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });

  remove = asyncHandler(async (req, res) => {
    await UpsellRule.delete(req.params.id);
    res.json({ success: true });
  });
}

module.exports = UpsellRulesController;
