const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const {
  createQuotationSchema,
  replaceLinesSchema,
  listQuotationsQuerySchema,
  discountCheckQuerySchema,
  postMessageSchema,
} = require("./quotations.validation");
const QuotationsController = require("./quotations.controller");

const router = express.Router();
const controller = new QuotationsController();

// Live per-line check — mounted before "/:id" so "discount-check" isn't swallowed by that param route.
router.get(
  "/discount-check",
  AuthGuard.verify,
  PermissionGuard.can("quotations:read"),
  RequestValidator.query(discountCheckQuerySchema),
  controller.checkDiscount
);

router.post("/", AuthGuard.verify, PermissionGuard.can("quotations:create"), RequestValidator.body(createQuotationSchema), controller.create);
router.get("/", AuthGuard.verify, PermissionGuard.can("quotations:read"), RequestValidator.query(listQuotationsQuerySchema), controller.list);
router.get("/:id", AuthGuard.verify, PermissionGuard.can("quotations:read"), controller.getOne);
router.get("/:id/upsell-suggestions", AuthGuard.verify, PermissionGuard.can("quotations:read"), controller.upsellSuggestions);
router.get("/:id/messages", AuthGuard.verify, PermissionGuard.can("quotations:read"), controller.messages);
router.post("/:id/messages", AuthGuard.verify, PermissionGuard.can("quotations:create"), RequestValidator.body(postMessageSchema), controller.postMessage);
router.patch("/:id/lines", AuthGuard.verify, PermissionGuard.can("quotations:create"), RequestValidator.body(replaceLinesSchema), controller.replaceLines);
router.post("/:id/submit", AuthGuard.verify, PermissionGuard.can("quotations:submit"), controller.submit);

module.exports = router;
