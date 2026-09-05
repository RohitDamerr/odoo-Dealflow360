const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { upsertPriceListSchema, listPriceListsQuerySchema } = require("./pricelists.validation");
const PriceListsController = require("./pricelists.controller");

const router = express.Router();
const controller = new PriceListsController();

router.put("/", AuthGuard.verify, PermissionGuard.can("pricelists:write"), RequestValidator.body(upsertPriceListSchema), controller.upsert);
router.get("/", AuthGuard.verify, PermissionGuard.can("pricelists:read"), RequestValidator.query(listPriceListsQuerySchema), controller.list);
router.delete("/:id", AuthGuard.verify, PermissionGuard.can("pricelists:write"), controller.remove);

module.exports = router;
