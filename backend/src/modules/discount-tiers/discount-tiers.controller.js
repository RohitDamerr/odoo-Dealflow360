const asyncHandler = require("../../utils/asyncHandler");
const DiscountConfig = require("../../models/DiscountConfig");
const ApprovalChainRule = require("../../models/ApprovalChainRule");

// Shapes both singleton config docs into the one payload the config screen
// reads and writes as a unit — the split into two Prisma models is an internal
// detail (RISK_SCORE.md §2 vs §6), callers only ever see one combined object.
function toConfigDTO(discountConfig, approvalChainRule) {
  return {
    tierCeilings: discountConfig.tierCeilings,
    categoryCeilings: discountConfig.categoryCeilings,
    financeEscalationThreshold: approvalChainRule.financeEscalationThreshold,
  };
}

class DiscountTiersController {
  getConfig = asyncHandler(async (req, res) => {
    const [discountConfig, approvalChainRule] = await Promise.all([DiscountConfig.get(), ApprovalChainRule.get()]);
    res.json({ success: true, data: toConfigDTO(discountConfig, approvalChainRule) });
  });

  saveConfig = asyncHandler(async (req, res) => {
    const { tierCeilings, categoryCeilings, financeEscalationThreshold } = req.body;
    const [discountConfig, approvalChainRule] = await Promise.all([
      DiscountConfig.save({ tierCeilings, categoryCeilings }),
      ApprovalChainRule.save({ financeEscalationThreshold }),
    ]);
    res.json({ success: true, data: toConfigDTO(discountConfig, approvalChainRule) });
  });
}

module.exports = DiscountTiersController;
