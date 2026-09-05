const express = require("express");
const auth = require("../../middleware/auth.middleware");
const validate = require("../../middleware/validate.middleware");
const { signupSchema, loginSchema } = require("./auth.validation");
const controller = require("./auth.controller");

const router = express.Router();

router.post("/signup", validate(signupSchema), controller.signup);
router.post("/login", validate(loginSchema), controller.login);
router.post("/logout", controller.logout);
router.get("/me", auth, controller.me);

module.exports = router;
