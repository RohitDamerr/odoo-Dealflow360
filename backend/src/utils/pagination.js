const { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } = require("../config/constants");

// Every page-based list endpoint (ARCHITECTURE.md §8.1) parses page/limit the
// same way — one helper instead of re-deriving skip/take + clamping per module.
function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(MAX_PAGE_SIZE, parseInt(query.limit, 10) || DEFAULT_PAGE_SIZE);
  return { page, limit, skip: (page - 1) * limit, take: limit };
}

function buildPageMeta({ page, limit }, totalCount) {
  return { page, limit, totalPages: Math.ceil(totalCount / limit) || 1, totalCount };
}

module.exports = { parsePagination, buildPageMeta };
