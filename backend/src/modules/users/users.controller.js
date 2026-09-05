const asyncHandler = require("../../utils/asyncHandler");
const User = require("../../models/User");

// Page-based pagination — small, bounded, admin-managed collection. See ARCHITECTURE.md §8.1.
exports.list = asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, parseInt(req.query.limit, 10) || 20);

  const [data, totalCount] = await Promise.all([
    User.find().select("name email role customerId createdAt").sort("-createdAt").skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(),
  ]);

  res.json({
    success: true,
    data,
    meta: { page, limit, totalPages: Math.ceil(totalCount / limit), totalCount },
  });
});
