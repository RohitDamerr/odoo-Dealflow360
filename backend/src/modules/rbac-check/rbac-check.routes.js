// Diagnostic-only routes — NOT a real module. modules/approvals now exists
// for real (manager/finance checks retired from here), so only the
// customer_portal check remains until modules/portal is built. Delete this
// file entirely once modules/portal exists.
const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const CustomerScopeGuard = require("../../middleware/scopeToCustomer.middleware");

const router = express.Router();

router.get("/portal", AuthGuard.verify, PermissionGuard.can("portal:own"), CustomerScopeGuard.apply, (req, res) => {
  res.json({ success: true, data: { checkedPermission: "portal:own", user: req.user, customerScope: req.customerScope } });
});

module.exports = router;
