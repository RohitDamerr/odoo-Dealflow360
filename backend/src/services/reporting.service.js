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

    const [quotesCreated, byStatus, avgAgg] = await Promise.all([
      prisma.quotation.count({ where }),
      prisma.quotation.groupBy({ by: ["status"], where, _count: { _all: true } }),
      prisma.quotation.aggregate({ where, _avg: { blendedRiskScore: true } }),
    ]);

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
      byStatus: byStatus.map((s) => ({ status: s.status, count: s._count._all })),
      avgBlendedRiskScore: avgAgg._avg.blendedRiskScore || 0,
      topDiscountedProduct,
    };
  }
}

module.exports = ReportingService;
