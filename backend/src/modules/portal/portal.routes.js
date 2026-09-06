const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const CustomerScopeGuard = require("../../middleware/scopeToCustomer.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { commentSchema, counterDiscountSchema, listMyQuotationsQuerySchema, requestQuoteSchema } = require("./portal.validation");
const PortalController = require("./portal.controller");

const router = express.Router();
const controller = new PortalController();

// customer_portal only — every route here forces req.customerScope via
// CustomerScopeGuard, applied after PermissionGuard on every route.
router.get("/products", AuthGuard.verify, PermissionGuard.can("portal:own"), CustomerScopeGuard.apply, controller.catalog);
router.get("/quotations", AuthGuard.verify, PermissionGuard.can("portal:own"), CustomerScopeGuard.apply, RequestValidator.query(listMyQuotationsQuerySchema), controller.listMyQuotations);
router.post("/quotations", AuthGuard.verify, PermissionGuard.can("portal:own"), CustomerScopeGuard.apply, RequestValidator.body(requestQuoteSchema), controller.requestQuote);
router.get("/quotations/:id", AuthGuard.verify, PermissionGuard.can("portal:own"), CustomerScopeGuard.apply, controller.getMyQuotation);
router.get("/quotations/:id/messages", AuthGuard.verify, PermissionGuard.can("portal:own"), CustomerScopeGuard.apply, controller.messages);
router.post("/quotations/:id/comment", AuthGuard.verify, PermissionGuard.can("portal:own"), CustomerScopeGuard.apply, RequestValidator.body(commentSchema), controller.comment);
router.post("/quotations/:id/counter-discount", AuthGuard.verify, PermissionGuard.can("portal:own"), CustomerScopeGuard.apply, RequestValidator.body(counterDiscountSchema), controller.counterDiscount);
router.post("/quotations/:id/confirm", AuthGuard.verify, PermissionGuard.can("portal:own"), CustomerScopeGuard.apply, controller.confirm);

module.exports = router;
