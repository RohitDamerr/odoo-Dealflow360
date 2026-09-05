const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { createUpsellRuleSchema, listUpsellRulesQuerySchema } = require("./upsell-rules.validation");
const UpsellRulesController = require("./upsell-rules.controller");

const router = express.Router();
const controller = new UpsellRulesController();

router.post("/", AuthGuard.verify, PermissionGuard.can("upsell-rules:config"), RequestValidator.body(createUpsellRuleSchema), controller.create);
router.get("/", AuthGuard.verify, PermissionGuard.can("upsell-rules:config"), RequestValidator.query(listUpsellRulesQuerySchema), controller.list);
router.delete("/:id", AuthGuard.verify, PermissionGuard.can("upsell-rules:config"), controller.remove);

module.exports = router;
