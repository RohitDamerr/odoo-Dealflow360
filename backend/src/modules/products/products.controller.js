const asyncHandler = require("../../utils/asyncHandler");
const Product = require("../../models/Product");
const ApiError = require("../../utils/ApiError");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

class ProductsController {
  create = asyncHandler(async (req, res) => {
    const product = await Product.create(req.body);
    res.status(201).json({ success: true, data: { product } });
  });

  list = asyncHandler(async (req, res) => {
    // req.validatedQuery, not req.query — Express 5's req.query getter
    // recomputes fresh on every access, so the Joi-validated/coerced values
    // from RequestValidator.query() only survive on this separate property.
    const pagination = parsePagination(req.validatedQuery);
    const filters = { category: req.validatedQuery.category, q: req.validatedQuery.q };

    const [data, totalCount] = await Promise.all([
      Product.list({ ...pagination, ...filters }),
      Product.count(filters),
    ]);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });

  getOne = asyncHandler(async (req, res) => {
    const product = await Product.findById(req.params.id);
    if (!product) throw new ApiError(404, "Product not found");
    res.json({ success: true, data: { product } });
  });

  update = asyncHandler(async (req, res) => {
    const product = await Product.update(req.params.id, req.body);
    res.json({ success: true, data: { product } });
  });

  deactivate = asyncHandler(async (req, res) => {
    await Product.deactivate(req.params.id);
    res.json({ success: true });
  });
}

module.exports = ProductsController;
