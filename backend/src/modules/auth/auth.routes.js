const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const RequestValidator = require("../../middleware/validate.middleware");
const { signupSchema, loginSchema } = require("./auth.validation");
const AuthController = require("./auth.controller");

const router = express.Router();
const controller = new AuthController();

router.post("/signup", RequestValidator.body(signupSchema), controller.signup);
router.post("/login", RequestValidator.body(loginSchema), controller.login);
router.post("/logout", controller.logout);
router.get("/me", AuthGuard.verify, controller.me);

module.exports = router;
