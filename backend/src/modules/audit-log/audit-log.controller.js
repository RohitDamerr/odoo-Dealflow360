const asyncHandler = require("../../utils/asyncHandler");
const AuditLog = require("../../models/AuditLog");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");

class AuditLogController {
  list = asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.validatedQuery);
    const filters = { entityType: req.validatedQuery.entityType, entityId: req.validatedQuery.entityId };

    const [data, totalCount] = await Promise.all([AuditLog.list({ ...pagination, ...filters }), AuditLog.count(filters)]);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });
}

module.exports = AuditLogController;
