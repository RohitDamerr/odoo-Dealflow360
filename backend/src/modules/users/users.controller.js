const asyncHandler = require("../../utils/asyncHandler");
const User = require("../../models/User");
const ApiError = require("../../utils/ApiError");

class UsersController {
  // Admin provisions internal roles here — self-signup is locked to sales_rep.
  create = asyncHandler(async (req, res) => {
    const { name, email, role, password, customerId } = req.body;

    const existing = await User.findByEmail(email);
    if (existing) throw new ApiError(409, "Email already registered");

    const passwordHash = password ? await User.hashPassword(password) : undefined;
    const user = await User.create({ name, email, role, passwordHash, customerId });
    res.status(201).json({ success: true, data: { user } });
  });

  // Page-based pagination — small, bounded, admin-managed collection.
  list = asyncHandler(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, parseInt(req.query.limit, 10) || 20);

    const [data, totalCount] = await Promise.all([
      User.find()
        .select("name email role customerId createdAt")
        .sort("-createdAt")
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      User.countDocuments(),
    ]);

    res.json({
      success: true,
      data,
      meta: { page, limit, totalPages: Math.ceil(totalCount / limit), totalCount },
    });
  });
}

module.exports = UsersController;
