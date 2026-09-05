const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { listAlertsQuerySchema } = require("./deal-health.validation");
const DealHealthController = require("./deal-health.controller");

const router = express.Router();
const controller = new DealHealthController();

router.post("/scan", AuthGuard.verify, PermissionGuard.can("deal-health:act"), controller.scan);
router.get("/alerts", AuthGuard.verify, PermissionGuard.can("deal-health:read"), RequestValidator.query(listAlertsQuerySchema), controller.list);
router.post("/alerts/:id/nudge", AuthGuard.verify, PermissionGuard.can("deal-health:act"), controller.nudge);
router.post("/alerts/:id/escalate", AuthGuard.verify, PermissionGuard.can("deal-health:act"), controller.escalate);
router.post("/alerts/:id/resolve", AuthGuard.verify, PermissionGuard.can("deal-health:act"), controller.resolve);

module.exports = router;
