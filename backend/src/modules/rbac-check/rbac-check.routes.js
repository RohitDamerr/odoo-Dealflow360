// Diagnostic-only routes — NOT a real module. Exercises the permission keys
// that don't have a real gated route yet (approvals/portal modules aren't
// built), purely to prove PermissionGuard actually differentiates
// sales_manager / finance_ops / customer_portal over real HTTP requests.
// Delete this file once modules/approvals and modules/portal exist for real.
const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const CustomerScopeGuard = require("../../middleware/scopeToCustomer.middleware");

const router = express.Router();

router.get("/manager", AuthGuard.verify, PermissionGuard.can("approvals:act:manager"), (req, res) => {
  res.json({ success: true, data: { checkedPermission: "approvals:act:manager", user: req.user } });
});

router.get("/finance", AuthGuard.verify, PermissionGuard.can("approvals:act:finance"), (req, res) => {
  res.json({ success: true, data: { checkedPermission: "approvals:act:finance", user: req.user } });
});

router.get("/portal", AuthGuard.verify, PermissionGuard.can("portal:own"), CustomerScopeGuard.apply, (req, res) => {
  res.json({ success: true, data: { checkedPermission: "portal:own", user: req.user, customerScope: req.customerScope } });
});

module.exports = router;
