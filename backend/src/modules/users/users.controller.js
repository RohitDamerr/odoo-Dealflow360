const asyncHandler = require("../../utils/asyncHandler");
const User = require("../../models/User");
const ApiError = require("../../utils/ApiError");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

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
    const pagination = parsePagination(req.query);

    const [data, totalCount] = await Promise.all([User.list(pagination), User.count()]);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });
}

module.exports = UsersController;
