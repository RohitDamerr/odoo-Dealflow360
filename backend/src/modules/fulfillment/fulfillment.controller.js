const asyncHandler = require("../../utils/asyncHandler");
const Quotation = require("../../models/Quotation");
const FulfillmentSplit = require("../../models/FulfillmentSplit");
const FulfillmentSplitService = require("../../services/fulfillmentSplit.service");
const ApiError = require("../../utils/ApiError");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

class FulfillmentController {
  constructor(fulfillmentSplitService = new FulfillmentSplitService()) {
    this.fulfillmentSplitService = fulfillmentSplitService;
  }

  // PS: sales_rep only reads fulfillment status for THEIR OWN quotations
  // (read-only, no override — enforced separately via fulfillment:override
  // not including sales_rep). Every read here goes through this one loader
  // so the ownership check can't be missed on any route.
  async _loadQuotation(id, user) {
    const quotation = await Quotation.findById(id);
    if (!quotation) throw new ApiError(404, "Quotation not found");
    if (user.role === "sales_rep" && quotation.repId !== user.id) {
      throw new ApiError(403, "Insufficient permissions");
    }
    return quotation;
  }

  suggestion = asyncHandler(async (req, res) => {
    const quotation = await this._loadQuotation(req.params.quotationId, req.user);
    const suggestion = await this.fulfillmentSplitService.suggest(quotation);
    res.json({ success: true, data: { suggestion } });
  });

  accept = asyncHandler(async (req, res) => {
    const quotation = await this._loadQuotation(req.params.quotationId, req.user);
    const splits = await this.fulfillmentSplitService.accept(quotation, req.user);
    res.status(201).json({ success: true, data: { splits } });
  });

  override = asyncHandler(async (req, res) => {
    const quotation = await this._loadQuotation(req.params.quotationId, req.user);
    const splits = await this.fulfillmentSplitService.override(quotation, req.body.lines, req.user);
    res.status(201).json({ success: true, data: { splits } });
  });

  detail = asyncHandler(async (req, res) => {
    await this._loadQuotation(req.params.quotationId, req.user);
    const splits = await FulfillmentSplit.findByQuotationId(req.params.quotationId);
    res.json({ success: true, data: { splits } });
  });

  // sales_rep's own-only scope is enforced via `repId` on the underlying
  // quotation (FulfillmentSplit has no repId of its own, only a quotationId
  // FK) — see FulfillmentSplit._where's `quotation: {repId}` nested filter.
  list = asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.validatedQuery);
    const filters = {
      status: req.validatedQuery.status,
      warehouseId: req.validatedQuery.warehouseId,
      repId: req.user.role === "sales_rep" ? req.user.id : undefined,
    };

    const [data, totalCount] = await Promise.all([
      FulfillmentSplit.list({ ...pagination, ...filters }),
      FulfillmentSplit.count(filters),
    ]);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });
}

module.exports = FulfillmentController;
