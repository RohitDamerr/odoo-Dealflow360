const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { createProductSchema, updateProductSchema, listProductsQuerySchema } = require("./products.validation");
const ProductsController = require("./products.controller");

const router = express.Router();
const controller = new ProductsController();

router.post("/", AuthGuard.verify, PermissionGuard.can("products:write"), RequestValidator.body(createProductSchema), controller.create);
router.get("/", AuthGuard.verify, PermissionGuard.can("products:read"), RequestValidator.query(listProductsQuerySchema), controller.list);
router.get("/:id", AuthGuard.verify, PermissionGuard.can("products:read"), controller.getOne);
router.patch("/:id", AuthGuard.verify, PermissionGuard.can("products:write"), RequestValidator.body(updateProductSchema), controller.update);
router.delete("/:id", AuthGuard.verify, PermissionGuard.can("products:write"), controller.deactivate);

module.exports = router;
