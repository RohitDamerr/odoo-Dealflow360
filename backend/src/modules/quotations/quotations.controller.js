const asyncHandler = require("../../utils/asyncHandler");
const QuotationService = require("./quotation.service");
const UpsellService = require("../../services/upsell.service");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

class QuotationsController {
  constructor(quotationService = new QuotationService(), upsellService = new UpsellService()) {
    this.quotationService = quotationService;
    this.upsellService = upsellService;
  }

  create = asyncHandler(async (req, res) => {
    const quotation = await this.quotationService.create({ ...req.body, repId: req.user.id });
    res.status(201).json({ success: true, data: { quotation } });
  });

  list = asyncHandler(async (req, res) => {
    // req.validatedQuery, not req.query — see products.controller.js's comment.
    const pagination = parsePagination(req.validatedQuery);
    const [data, totalCount] = await this.quotationService.list(req.user, { ...pagination, status: req.validatedQuery.status, customerId: req.validatedQuery.customerId });
    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });

  getOne = asyncHandler(async (req, res) => {
    const quotation = await this.quotationService.getOne(req.params.id, req.user);
    res.json({ success: true, data: { quotation } });
  });

  replaceLines = asyncHandler(async (req, res) => {
    const quotation = await this.quotationService.replaceLines(req.params.id, req.body.lines, req.user);
    res.json({ success: true, data: { quotation } });
  });

  submit = asyncHandler(async (req, res) => {
    const { quotation, levels } = await this.quotationService.submit(req.params.id, req.user);
    res.json({
      success: true,
      data: { quotation, requiresApproval: levels.length > 0, approvalLevels: levels },
    });
  });

  messages = asyncHandler(async (req, res) => {
    const messages = await this.quotationService.getMessages(req.params.id, req.user);
    res.json({ success: true, data: { messages } });
  });

  postMessage = asyncHandler(async (req, res) => {
    const message = await this.quotationService.postMessage(req.params.id, req.user, req.body);
    res.status(201).json({ success: true, data: { message } });
  });

  upsellSuggestions = asyncHandler(async (req, res) => {
    const quotation = await this.quotationService.getOne(req.params.id, req.user);
    const cartProductIds = [...new Set(quotation.lines.map((l) => l.productId))];
    const suggestions = await this.upsellService.suggest(cartProductIds);
    res.json({ success: true, data: { suggestions } });
  });

  checkDiscount = asyncHandler(async (req, res) => {
    // req.validatedQuery, not req.query — this one matters most here: without
    // it discountPercent stays a raw string (Joi's number coercion never
    // reaches the controller), which is exactly the bug that surfaced this.
    const { productId, customerId, discountPercent } = req.validatedQuery;
    const result = await this.quotationService.checkDiscount({ productId, customerId, discountPercent });
    res.json({ success: true, data: result });
  });
}

module.exports = QuotationsController;
