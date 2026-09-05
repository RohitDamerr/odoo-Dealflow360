const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { listAuditLogQuerySchema } = require("./audit-log.validation");
const AuditLogController = require("./audit-log.controller");

const router = express.Router();
const controller = new AuditLogController();

router.get("/", AuthGuard.verify, PermissionGuard.can("audit-log:read"), RequestValidator.query(listAuditLogQuerySchema), controller.list);

module.exports = router;
