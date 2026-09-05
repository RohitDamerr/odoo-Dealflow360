const prisma = require("../config/prisma");
const Quotation = require("../models/Quotation");
const DealHealthAlert = require("../models/DealHealthAlert");
const AuditLog = require("../models/AuditLog");

const STALLED_STATUSES = [Quotation.Status.draft, Quotation.Status.pending_approval, Quotation.Status.sent, Quotation.Status.negotiation];
const DEFAULT_STALLED_DAYS = 7;
const ANOMALY_MULTIPLIER = 1.5;

// Query-driven job (no cron/scheduler infra in this scope — triggered
// on-demand via POST /api/deal-health/scan) — flags stalled quotations and
// discount anomalies vs. a rep's own historical average. Delivery-promise
// slippage from the PS is NOT implemented: nothing in the schema tracks a
// promised delivery date yet (that would need the Billing module's shipping
// commitments), so this is a deliberate scope cut, not an oversight.
class DealHealthService {
  async scanStalledDeals(thresholdDays = DEFAULT_STALLED_DAYS) {
    const cutoff = new Date(Date.now() - thresholdDays * 24 * 60 * 60 * 1000);
    const stalled = await prisma.quotation.findMany({
      where: { status: { in: STALLED_STATUSES }, updatedAt: { lt: cutoff } },
      select: { id: true, updatedAt: true },
    });

    const created = [];
    for (const q of stalled) {
      const existing = await DealHealthAlert.findOpenFor(q.id, DealHealthAlert.Type.stalled_deal);
      if (existing) continue;
      const idleDays = Math.floor((Date.now() - q.updatedAt.getTime()) / (24 * 60 * 60 * 1000));
      created.push(await DealHealthAlert.create({ quotationId: q.id, type: DealHealthAlert.Type.stalled_deal, detail: `Idle for ${idleDays} days` }));
    }
    return created;
  }

  // "Discount anomaly" = this quotation's blended risk score is well above
  // this SAME rep's own historical average — not a fixed global cutoff,
  // matching the PS's "vs. rep's historical average" wording.
  async scanDiscountAnomalies() {
    const repAverages = await prisma.quotation.groupBy({
      by: ["repId"],
      where: { status: { not: Quotation.Status.draft } },
      _avg: { blendedRiskScore: true },
    });
    const avgByRep = new Map(repAverages.map((r) => [r.repId, r._avg.blendedRiskScore || 0]));

    const quotations = await prisma.quotation.findMany({
      where: { status: { not: Quotation.Status.draft }, blendedRiskScore: { gt: 0 } },
      select: { id: true, repId: true, blendedRiskScore: true },
    });

    const created = [];
    for (const q of quotations) {
      const repAvg = avgByRep.get(q.repId) || 0;
      if (repAvg <= 0 || q.blendedRiskScore <= repAvg * ANOMALY_MULTIPLIER) continue;

      const existing = await DealHealthAlert.findOpenFor(q.id, DealHealthAlert.Type.discount_anomaly);
      if (existing) continue;

      created.push(
        await DealHealthAlert.create({
          quotationId: q.id,
          type: DealHealthAlert.Type.discount_anomaly,
          detail: `Blended score ${q.blendedRiskScore} vs. rep average ${repAvg.toFixed(1)}`,
        })
      );
    }
    return created;
  }

  async scanAll() {
    const [stalled, anomalies] = await Promise.all([this.scanStalledDeals(), this.scanDiscountAnomalies()]);
    return { stalled, anomalies };
  }

  async nudge(alertId, actorId) {
    const alert = await DealHealthAlert.updateStatus(alertId, DealHealthAlert.Status.nudged);
    await AuditLog.write({ entityType: "DealHealthAlert", entityId: alertId, action: "nudge", actorId });
    return alert;
  }

  async escalate(alertId, actorId) {
    const alert = await DealHealthAlert.updateStatus(alertId, DealHealthAlert.Status.escalated);
    await AuditLog.write({ entityType: "DealHealthAlert", entityId: alertId, action: "escalate", actorId });
    return alert;
  }

  async resolve(alertId, actorId) {
    const alert = await DealHealthAlert.updateStatus(alertId, DealHealthAlert.Status.resolved);
    await AuditLog.write({ entityType: "DealHealthAlert", entityId: alertId, action: "resolve", actorId });
    return alert;
  }
}

module.exports = DealHealthService;
