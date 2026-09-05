const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { createCustomerSchema, updateCustomerSchema, listCustomersQuerySchema } = require("./customers.validation");
const CustomersController = require("./customers.controller");

const router = express.Router();
const controller = new CustomersController();

router.post("/", AuthGuard.verify, PermissionGuard.can("customers:write"), RequestValidator.body(createCustomerSchema), controller.create);
router.get("/", AuthGuard.verify, PermissionGuard.can("customers:read"), RequestValidator.query(listCustomersQuerySchema), controller.list);
router.get("/:id", AuthGuard.verify, PermissionGuard.can("customers:read"), controller.getOne);
router.patch("/:id", AuthGuard.verify, PermissionGuard.can("customers:write"), RequestValidator.body(updateCustomerSchema), controller.update);
router.post("/:id/portal-invite", AuthGuard.verify, PermissionGuard.can("customers:write"), controller.invitePortal);

module.exports = router;
