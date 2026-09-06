const asyncHandler = require("../../utils/asyncHandler");
const Quotation = require("../../models/Quotation");
const NegotiationMessage = require("../../models/NegotiationMessage");
const Customer = require("../../models/Customer");
const Product = require("../../models/Product");
const PriceList = require("../../models/PriceList");
const PortalNegotiationService = require("../../services/portalNegotiation.service");
const PricingService = require("../../services/pricing.service");
const ApiError = require("../../utils/ApiError");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

// Same default this app's other pricelist lookup (services/pricing.service.js's
// priceLines) uses — multi-currency isn't built out for real yet.
const DEFAULT_CURRENCY = "USD";

// Never fed to the portal — risk-scoring internals (discount ceilings,
// overage, the blended score itself) would hand a negotiating customer
// exactly how far over policy their own ask was; `repId`/`lastApprovedSnapshot`
// are internal actor/mechanism identifiers with no customer-facing meaning.
// The INTERNAL quotations API (quotation.service.js) keeps all of these —
// this stripping only ever happens on the way out of THIS controller.
const INTERNAL_ONLY_FIELDS = ["repId", "blendedRiskScore", "riskLevel", "lineRiskSnapshot", "lastApprovedSnapshot"];
function toCustomerFacing(quotation) {
  const safe = { ...quotation };
  for (const field of INTERNAL_ONLY_FIELDS) delete safe[field];
  return safe;
}

// `draft` is a rep-internal work-in-progress state (per quotation.service.js's
// EDITABLE_STATUSES — a rep can still be actively rewriting numbers on it) —
// never visible to the customer, not even as "exists but not ready." Returns
// null for both "doesn't exist"/"not theirs" AND "still draft" so the
// controller can 404 uniformly — same "don't confirm/deny" posture the
// cross-customer case already used, now covering the draft case too.
async function loadOwnVisibleQuotation(id, customerId) {
  const quotation = await Quotation.findById(id);
  if (!quotation || quotation.customerId !== customerId || quotation.status === Quotation.Status.draft) {
    return null;
  }
  return quotation;
}

class PortalController {
  constructor(portalNegotiationService = new PortalNegotiationService(), pricingService = new PricingService()) {
    this.portalNegotiationService = portalNegotiationService;
    this.pricingService = pricingService;
  }

  // GET /portal/products — the customer's own read-only view of the
  // catalog: base price, THEIR tier's price-list discount (if any), tax, and
  // a computed total — so they can see roughly what they'd actually pay
  // before ever creating/negotiating a quotation. Reuses
  // PricingService.resolveUnitPrice (the exact same discount-resolution
  // quotation lines use — never a second, parallel pricing formula), and
  // adds tax on top of the already-discounted price (tax isn't applied
  // anywhere else in this app yet — quotation lines never compute an
  // all-in total either — so this is a new, self-contained computation, not
  // a change to how quotations/approvals/risk-scoring work).
  catalog = asyncHandler(async (req, res) => {
    const customer = await Customer.findById(req.customerScope);
    // No take/skip — the catalog is the customer's full browsable range, not
    // a paginated screen; a hardcoded cap here silently hid every product
    // past it once the catalog grew past that count.
    const products = await Product.list({});
    const priceLists = await PriceList.findManyFor(products.map((p) => p.id), customer.tier, DEFAULT_CURRENCY);
    const priceListByProductId = new Map(priceLists.map((pl) => [pl.productId, pl]));

    const items = products.map((p) => {
      const priceRow = priceListByProductId.get(p.id);
      const unitPrice = this.pricingService.resolveUnitPrice(p.price, priceRow);
      const discountPercent = p.price > 0 ? Math.round((1 - unitPrice / p.price) * 1000) / 10 : 0;
      const total = unitPrice * (1 + p.taxPercent / 100);
      return {
        id: p.id,
        name: p.name,
        category: p.category,
        unit: p.unit,
        price: p.price,
        discountPercent,
        taxPercent: p.taxPercent,
        total,
      };
    });

    res.json({ success: true, data: { tier: customer.tier, items } });
  });

  // req.customerScope comes from CustomerScopeGuard — every query here is
  // forced to that customer's own data, never client-supplied.
  // `mine=true` narrows to self-service-only (the customer's own "My
  // Quotations" tab) — omitted entirely, this returns every quotation of
  // theirs, rep-created included (the "Quotations" browse board).
  listMyQuotations = asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.validatedQuery);
    const { status, mine } = req.validatedQuery;
    const scope = { customerId: req.customerScope, ...(mine ? { selfService: true } : {}) };

    // An explicit `?status=draft` gets an empty result, not an error or a
    // leak — same reasoning as loadOwnVisibleQuotation below.
    if (status === Quotation.Status.draft) {
      return res.json({ success: true, data: [], meta: buildPageMeta(pagination, 0) });
    }

    const [data, totalCount] = await Promise.all([
      Quotation.list({ ...pagination, scope, status, excludeStatuses: [Quotation.Status.draft] }),
      Quotation.count({ scope, status, excludeStatuses: [Quotation.Status.draft] }),
    ]);

    res.json({ success: true, data: data.map(toCustomerFacing), meta: buildPageMeta(pagination, totalCount) });
  });

  getMyQuotation = asyncHandler(async (req, res) => {
    const quotation = await loadOwnVisibleQuotation(req.params.id, req.customerScope);
    if (!quotation) throw new ApiError(404, "Quotation not found");
    res.json({ success: true, data: { quotation: toCustomerFacing(quotation) } });
  });

  messages = asyncHandler(async (req, res) => {
    const quotation = await loadOwnVisibleQuotation(req.params.id, req.customerScope);
    if (!quotation) throw new ApiError(404, "Quotation not found");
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

  // POST /portal/quotations — self-service: customer picks products+qty
  // straight from the catalog above, no rep needed to create it first. See
  // portalNegotiation.service.js's requestQuote for why this shows up
  // approved/visible immediately instead of sitting as an invisible draft.
  requestQuote = asyncHandler(async (req, res) => {
    const quotation = await this.portalNegotiationService.requestQuote(req.customerScope, req.body.lines, req.body.comment);
    res.status(201).json({ success: true, data: { quotation: toCustomerFacing(quotation) } });
  });
}

module.exports = PortalController;
