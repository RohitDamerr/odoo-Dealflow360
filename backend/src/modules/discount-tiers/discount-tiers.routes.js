const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { saveConfigSchema } = require("./discount-tiers.validation");
const DiscountTiersController = require("./discount-tiers.controller");

const router = express.Router();
const controller = new DiscountTiersController();

router.get("/config", AuthGuard.verify, PermissionGuard.can("discount-tiers:config"), controller.getConfig);
router.put("/config", AuthGuard.verify, PermissionGuard.can("discount-tiers:config"), RequestValidator.body(saveConfigSchema), controller.saveConfig);

module.exports = router;
