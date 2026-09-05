const express = require("express");
const auth = require("../../middleware/auth.middleware");
const can = require("../../middleware/role.middleware");
const controller = require("./users.controller");

const router = express.Router();

// RBAC smoke test: only "admin" can hit this — see config/permissions.js "users:manage"
router.get("/", auth, can("users:manage"), controller.list);

module.exports = router;
