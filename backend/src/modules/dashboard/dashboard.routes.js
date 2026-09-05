const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { reportsQuerySchema } = require("./dashboard.validation");
const DashboardController = require("./dashboard.controller");

const router = express.Router();
const controller = new DashboardController();

router.get("/reports", AuthGuard.verify, PermissionGuard.can("dashboard:read"), RequestValidator.query(reportsQuerySchema), controller.reports);
router.get("/reports/export.pdf", AuthGuard.verify, PermissionGuard.can("dashboard:read"), RequestValidator.query(reportsQuerySchema), controller.exportPdf);
router.get("/reports/export.xlsx", AuthGuard.verify, PermissionGuard.can("dashboard:read"), RequestValidator.query(reportsQuerySchema), controller.exportXlsx);

module.exports = router;
