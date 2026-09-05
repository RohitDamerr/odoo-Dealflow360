const asyncHandler = require("../../utils/asyncHandler");
const Quotation = require("../../models/Quotation");
const NegotiationMessage = require("../../models/NegotiationMessage");
const PortalNegotiationService = require("../../services/portalNegotiation.service");
const ApiError = require("../../utils/ApiError");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

class PortalController {
  constructor(portalNegotiationService = new PortalNegotiationService()) {
    this.portalNegotiationService = portalNegotiationService;
  }

  // req.customerScope comes from CustomerScopeGuard — every query here is
  // forced to that customer's own data, never client-supplied.
  listMyQuotations = asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.validatedQuery);
    const scope = { customerId: req.customerScope };

    const [data, totalCount] = await Promise.all([
      Quotation.list({ ...pagination, scope, status: req.validatedQuery.status }),
      Quotation.count({ scope, status: req.validatedQuery.status }),
    ]);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });

  getMyQuotation = asyncHandler(async (req, res) => {
    const quotation = await Quotation.findById(req.params.id);
    if (!quotation || quotation.customerId !== req.customerScope) throw new ApiError(404, "Quotation not found");
    res.json({ success: true, data: { quotation } });
  });

  messages = asyncHandler(async (req, res) => {
    const quotation = await Quotation.findById(req.params.id);
    if (!quotation || quotation.customerId !== req.customerScope) throw new ApiError(404, "Quotation not found");
    const messages = await NegotiationMessage.findByQuotationId(req.params.id);
    res.json({ success: true, data: { messages } });
  });

  comment = asyncHandler(async (req, res) => {
    const message = await this.portalNegotiationService.comment(req.params.id, req.customerScope, req.body);
    res.status(201).json({ success: true, data: { message } });
  });

  counterDiscount = asyncHandler(async (req, res) => {
    const message = await this.portalNegotiationService.counterDiscount(req.params.id, req.customerScope, req.body);
    res.status(201).json({ success: true, data: { message } });
  });

  confirm = asyncHandler(async (req, res) => {
    const result = await this.portalNegotiationService.confirm(req.params.id, req.customerScope, req.user.id);
    res.json({ success: true, data: result });
  });
}

module.exports = PortalController;
