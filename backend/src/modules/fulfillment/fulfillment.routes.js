const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { overrideSchema, listFulfillmentQuerySchema } = require("./fulfillment.validation");
const FulfillmentController = require("./fulfillment.controller");

const router = express.Router();
const controller = new FulfillmentController();

router.get("/", AuthGuard.verify, PermissionGuard.can("fulfillment:read"), RequestValidator.query(listFulfillmentQuerySchema), controller.list);
router.get("/:quotationId", AuthGuard.verify, PermissionGuard.can("fulfillment:read"), controller.detail);
router.get("/:quotationId/suggestion", AuthGuard.verify, PermissionGuard.can("fulfillment:read"), controller.suggestion);
router.post("/:quotationId/accept", AuthGuard.verify, PermissionGuard.can("fulfillment:override"), controller.accept);
router.post("/:quotationId/override", AuthGuard.verify, PermissionGuard.can("fulfillment:override"), RequestValidator.body(overrideSchema), controller.override);

module.exports = router;
