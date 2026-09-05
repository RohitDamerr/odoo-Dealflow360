const prisma = require("../config/prisma");

// Dashboard aggregates — one Mongo/Postgres aggregation pipeline per metric,
// never fetch-then-reduce in Node (ARCHITECTURE.md §8.5's rule, still applies
// under Postgres via Prisma's groupBy/aggregate).
class ReportingService {
  _where({ periodDays, repId, status, productId }) {
    return {
      ...(status ? { status } : {}),
      ...(repId ? { repId } : {}),
      ...(periodDays ? { createdAt: { gte: new Date(Date.now() - periodDays * 24 * 60 * 60 * 1000) } } : {}),
      ...(productId ? { lines: { some: { productId } } } : {}),
    };
  }

  async getSummary(filters) {
    const where = this._where(filters);

    const [quotesCreated, byStatus, avgAgg, customersByStatus] = await Promise.all([
      prisma.quotation.count({ where }),
      prisma.quotation.groupBy({ by: ["status"], where, _count: { _all: true } }),
      prisma.quotation.aggregate({ where, _avg: { blendedRiskScore: true } }),
      // Distinct CUSTOMER count per status (not quotation count) — e.g. a
      // customer with 3 quotations stuck in pending_approval only counts
      // once here. Powers the dashboard's "customers pending" KPI + the
      // by-status table's extra column.
      prisma.quotation.groupBy({ by: ["status", "customerId"], where }),
    ]);

    const distinctCustomersByStatus = {};
    for (const row of customersByStatus) {
      distinctCustomersByStatus[row.status] = (distinctCustomersByStatus[row.status] || 0) + 1;
    }

    // Top-discounted product isn't scoped by the same `where` (it's a
    // catalog-wide signal, not per-report-filter) — a simple, honest scope
    // choice given the PS just asks for "top upsold/discounted product."
    const topDiscounted = await prisma.quotationLine.groupBy({
      by: ["productId"],
      _avg: { discountPercent: true },
      orderBy: { _avg: { discountPercent: "desc" } },
      take: 1,
    });

    let topDiscountedProduct = null;
    if (topDiscounted.length) {
      const product = await prisma.product.findUnique({ where: { id: topDiscounted[0].productId }, select: { name: true } });
      topDiscountedProduct = {
        productId: topDiscounted[0].productId,
        productName: product?.name,
        avgDiscountPercent: topDiscounted[0]._avg.discountPercent,
      };
    }

    return {
      quotesCreated,
      byStatus: byStatus.map((s) => ({
        status: s.status,
        count: s._count._all,
        customerCount: distinctCustomersByStatus[s.status] || 0,
      })),
      // Top-level convenience for the "Pending Approvals"/"Customers Pending"
      // KPI cards — same numbers already in byStatus, just pulled out so the
      // dashboard doesn't have to search the array for one row.
      pendingApprovalCount: byStatus.find((s) => s.status === "pending_approval")?._count._all || 0,
      pendingApprovalCustomerCount: distinctCustomersByStatus["pending_approval"] || 0,
      avgBlendedRiskScore: avgAgg._avg.blendedRiskScore || 0,
      topDiscountedProduct,
    };
  }
}

module.exports = ReportingService;
