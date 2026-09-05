const asyncHandler = require("../../utils/asyncHandler");
const DealHealthAlert = require("../../models/DealHealthAlert");
const DealHealthService = require("../../services/dealHealth.service");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

class DealHealthController {
  constructor(dealHealthService = new DealHealthService()) {
    this.dealHealthService = dealHealthService;
  }

  // No cron/scheduler in this scope — query-driven, triggered on demand
  // (matches the PS's "scheduled/query-driven job" wording).
  scan = asyncHandler(async (req, res) => {
    const result = await this.dealHealthService.scanAll();
    res.json({ success: true, data: result });
  });

  list = asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.validatedQuery);
    const filters = { status: req.validatedQuery.status };

    const [data, totalCount] = await Promise.all([
      DealHealthAlert.list({ ...pagination, ...filters }),
      DealHealthAlert.count(filters),
    ]);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });

  nudge = asyncHandler(async (req, res) => {
    const alert = await this.dealHealthService.nudge(req.params.id, req.user.id);
    res.json({ success: true, data: { alert } });
  });

  escalate = asyncHandler(async (req, res) => {
    const alert = await this.dealHealthService.escalate(req.params.id, req.user.id);
    res.json({ success: true, data: { alert } });
  });

  resolve = asyncHandler(async (req, res) => {
    const alert = await this.dealHealthService.resolve(req.params.id, req.user.id);
    res.json({ success: true, data: { alert } });
  });
}

module.exports = DealHealthController;
