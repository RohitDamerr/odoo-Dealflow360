const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { createRoleSchema, updateRoleSchema } = require("./roles.validation");
const RolesController = require("./roles.controller");

const router = express.Router();
const controller = new RolesController();

// All admin-only ("roles:manage") — creating/editing/deleting a custom role
// is a platform-config action, same tier as discount-tiers config or
// upsell-rules, not something any custom role could ever grant itself
// (roles:manage is intentionally absent from CUSTOM_ROLE_ELIGIBLE_KEYS).
router.post("/", AuthGuard.verify, PermissionGuard.can("roles:manage"), RequestValidator.body(createRoleSchema), controller.create);
router.get("/", AuthGuard.verify, PermissionGuard.can("roles:manage"), controller.list);
router.patch("/:id", AuthGuard.verify, PermissionGuard.can("roles:manage"), RequestValidator.body(updateRoleSchema), controller.update);
router.delete("/:id", AuthGuard.verify, PermissionGuard.can("roles:manage"), controller.remove);

module.exports = router;
