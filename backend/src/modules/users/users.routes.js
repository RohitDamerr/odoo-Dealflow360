const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { createUserSchema, assignRoleSchema, listUsersQuerySchema, updateUserSchema } = require("./users.validation");
const UsersController = require("./users.controller");

const router = express.Router();
const controller = new UsersController();

// GET / (full directory) stays admin-only. POST / and PATCH /:id are ALSO
// reachable by sales_manager now — but only via the narrower
// "users:assign_role:sales_rep_only" (route-gate); the fine-grained "role
// must be exactly sales_rep, target must already be sales_rep/pending" check
// happens inside the controller (assertSalesRepOnlyAllowed) — see
// config/permissions.js's comment on that key.
router.post("/", AuthGuard.verify, PermissionGuard.canAny("users:manage", "users:assign_role:sales_rep_only"), RequestValidator.body(createUserSchema), controller.create);
router.get("/", AuthGuard.verify, PermissionGuard.can("users:manage"), RequestValidator.query(listUsersQuerySchema), controller.list);
// Ongoing re-provisioning (promote/reassign/rename an ALREADY-created user) —
// see users.controller.js's updateUser for how this differs from assignRole below.
router.patch("/:id", AuthGuard.verify, PermissionGuard.canAny("users:manage", "users:assign_role:sales_rep_only"), RequestValidator.body(updateUserSchema), controller.updateUser);

// Mounted before "/:id/role" — Express would otherwise never reach this
// literal path (no risk of it actually matching "/:id" first since
// "pending" isn't a valid cuid anyway, but explicit ordering avoids relying
// on that). Reachable by anyone who can assign a role at all — see
// config/permissions.js "users:assign-role".
router.get("/pending", AuthGuard.verify, PermissionGuard.can("users:assign-role"), controller.listPending);
router.patch("/:id/role", AuthGuard.verify, PermissionGuard.can("users:assign-role"), RequestValidator.body(assignRoleSchema), controller.assignRole);

module.exports = router;
