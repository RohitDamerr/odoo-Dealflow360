const express = require('express');
const router = express.Router();
const controller = require('./webhook.controller');

// Webhook route - NO authentication (Stripe calls this)
// Raw body is needed for signature verification
// The raw body middleware is applied in app.js before this route
router.post('/stripe', controller.handleStripeWebhook.bind(controller));

module.exports = router;
