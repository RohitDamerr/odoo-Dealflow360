const asyncHandler = require("../../utils/asyncHandler");
const Customer = require("../../models/Customer");
const User = require("../../models/User");
const PortalAuthService = require("../auth/portal-auth.service");
const ApiError = require("../../utils/ApiError");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

class CustomersController {
  constructor(portalAuthService = new PortalAuthService()) {
    this.portalAuthService = portalAuthService;
  }

  create = asyncHandler(async (req, res) => {
    const customer = await Customer.create(req.body);
    res.status(201).json({ success: true, data: { customer } });
  });

  list = asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.validatedQuery);
    const filters = { q: req.validatedQuery.q };

    const [data, totalCount] = await Promise.all([Customer.list({ ...pagination, ...filters }), Customer.count(filters)]);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });

  getOne = asyncHandler(async (req, res) => {
    const customer = await Customer.findById(req.params.id);
    if (!customer) throw new ApiError(404, "Customer not found");
    res.json({ success: true, data: { customer } });
  });

  update = asyncHandler(async (req, res) => {
    const customer = await Customer.update(req.params.id, req.body);
    res.json({ success: true, data: { customer } });
  });

  // Provisions the customer_portal User (idempotent — reuses the existing
  // one if already invited) and issues the first magic link right away.
  invitePortal = asyncHandler(async (req, res) => {
    const customer = await Customer.findById(req.params.id);
    if (!customer) throw new ApiError(404, "Customer not found");

    let user = await Customer.hasPortalUser(customer.id);
    if (!user) {
      const existingByEmail = await User.findByEmail(customer.email);
      if (existingByEmail) throw new ApiError(409, "This email is already used by an internal account");
      user = await User.create({ name: customer.name, email: customer.email, role: User.Role.customer_portal, customerId: customer.id });
    }

    const link = await this.portalAuthService.requestLink(customer.email);
    res.status(201).json({ success: true, data: { user, link } });
  });
}

module.exports = CustomersController;
