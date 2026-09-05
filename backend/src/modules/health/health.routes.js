const express = require("express");
const router = express.Router();

router.get("/", (req, res) => res.json({ success: true, message: "DealFlow360 API is up" }));

module.exports = router;
