const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const PermissionGuard = require("../../middleware/role.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { createUserSchema } = require("./users.validation");
const UsersController = require("./users.controller");

const router = express.Router();
const controller = new UsersController();

// both admin-only — see config/permissions.js "users:manage"
router.post("/", AuthGuard.verify, PermissionGuard.can("users:manage"), RequestValidator.body(createUserSchema), controller.create);
router.get("/", AuthGuard.verify, PermissionGuard.can("users:manage"), controller.list);

module.exports = router;
