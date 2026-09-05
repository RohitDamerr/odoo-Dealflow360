const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const {
  createWarehouseSchema,
  updateWarehouseSchema,
  upsertStockSchema,
  listStockQuerySchema,
} = require("./warehouses.validation");
const WarehousesController = require("./warehouses.controller");

const router = express.Router();
const controller = new WarehousesController();

router.post("/", AuthGuard.verify, PermissionGuard.can("warehouses:config"), RequestValidator.body(createWarehouseSchema), controller.create);
router.get("/", AuthGuard.verify, PermissionGuard.can("warehouses:read"), controller.list);
router.patch("/:id", AuthGuard.verify, PermissionGuard.can("warehouses:config"), RequestValidator.body(updateWarehouseSchema), controller.update);
router.delete("/:id", AuthGuard.verify, PermissionGuard.can("warehouses:config"), controller.deactivate);

router.put("/:id/stock", AuthGuard.verify, PermissionGuard.can("warehouses:config"), RequestValidator.body(upsertStockSchema), controller.upsertStock);
router.get("/:id/stock", AuthGuard.verify, PermissionGuard.can("warehouses:read"), RequestValidator.query(listStockQuerySchema), controller.listStock);

module.exports = router;
