const DiscountConfig = require("../models/DiscountConfig");
const ApprovalChainRule = require("../models/ApprovalChainRule");
const ApiError = require("../utils/ApiError");

// The blended discount risk score — the one engine this whole project is
// actually judged on. Full spec/worked examples were in RISK_SCORE.md;
// summarized here at each step.
class RiskScoreService {
  // effectiveCeiling = min(tierCeiling, categoryCeiling) — the stricter wins.
  // overage = max(0, given - effectiveCeiling) — never negative, so a safe
  // line can never offset a risky one elsewhere in the order.
  computeLineRisk(discountPercent, category, tier, config) {
    const tierCeiling = config.tierCeilings.find((t) => t.tier === tier)?.maxDiscount;
    if (tierCeiling === undefined) throw new ApiError(500, `No tier ceiling configured for tier: ${tier}`);

    const categoryCeiling = config.categoryCeilings.find((c) => c.category === category)?.maxDiscount;
    const effectiveCeiling = categoryCeiling !== undefined ? Math.min(tierCeiling, categoryCeiling) : tierCeiling;

    const overage = Math.max(0, discountPercent - effectiveCeiling);
    return { limit: effectiveCeiling, given: discountPercent, overage, status: overage > 0 ? "OVER" : "OK" };
  }

  // blendedScore = SUM of every line's overage, not just the worst line — so
  // several small violations (2+3+2=7) get caught even though none looks
  // alarming alone. `lines` must already have `product.category` populated.
  async computeBlendedRiskScore(lines, tier) {
    const config = await DiscountConfig.get();

    const lineRiskSnapshot = lines.map((line) => ({
      productId: line.productId,
      productName: line.product.name,
      ...this.computeLineRisk(line.discountPercent, line.product.category, tier, config),
    }));

    const blendedRiskScore = lineRiskSnapshot.reduce((sum, l) => sum + l.overage, 0);
    return { blendedRiskScore, lineRiskSnapshot };
  }

  // 0 -> auto-approved. 0 < score <= threshold -> Manager. > threshold -> Manager then Finance.
  async determineApprovalLevel(blendedRiskScore) {
    const rule = await ApprovalChainRule.get();
    if (blendedRiskScore === 0) return { riskLevel: "none", levels: [] };
    if (blendedRiskScore <= rule.financeEscalationThreshold) return { riskLevel: "medium", levels: ["manager"] };
    return { riskLevel: "high", levels: ["manager", "finance"] };
  }

  // Live, per-keystroke check — no DB write, powers the inline "0 pt - OK" /
  // "8 pt OVER" badge in the builder as the rep types, before the line is even saved.
  async checkLineDiscount(discountPercent, category, tier) {
    const config = await DiscountConfig.get();
    return this.computeLineRisk(discountPercent, category, tier, config);
  }
}

module.exports = RiskScoreService;
