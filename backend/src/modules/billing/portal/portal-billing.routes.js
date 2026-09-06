const express = require('express');
const router = express.Router();
const controller = require('./portal-billing.controller');
const AuthGuard = require('../../../middleware/auth.middleware');
const PermissionGuard = require('../../../middleware/role.middleware');
const RequestValidator = require('../../../middleware/validate.middleware');
const validation = require('./portal-billing.validation');

// All routes require customer_portal role
router.use(AuthGuard.verify, PermissionGuard.can('portal:own'));

// Plans
router.get('/plans', controller.getPlans.bind(controller));

// Subscription management
router.get('/subscription', controller.getSubscription.bind(controller));
router.post('/subscription', RequestValidator.body(validation.createSubscription), controller.createSubscription.bind(controller));
router.put('/subscription/upgrade', RequestValidator.body(validation.upgradeSubscription), controller.upgradeSubscription.bind(controller));
router.put('/subscription/downgrade', RequestValidator.body(validation.downgradeSubscription), controller.downgradeSubscription.bind(controller));
router.delete('/subscription', controller.cancelSubscription.bind(controller));

// Payment methods
router.get('/payment-methods', controller.getPaymentMethods.bind(controller));
router.post('/payment-methods', RequestValidator.body(validation.addPaymentMethod), controller.addPaymentMethod.bind(controller));
router.put('/payment-methods/:paymentMethodId/default', RequestValidator.body(validation.setDefaultPaymentMethod), controller.setDefaultPaymentMethod.bind(controller));
router.delete('/payment-methods/:paymentMethodId', RequestValidator.body(validation.deletePaymentMethod), controller.deletePaymentMethod.bind(controller));

// Invoices
router.get('/invoices', RequestValidator.query(validation.getInvoices), controller.getInvoices.bind(controller));
router.get('/invoices/:invoiceId', RequestValidator.body(validation.getInvoiceById), controller.getInvoiceById.bind(controller));
router.post('/invoices/:invoiceId/retry', RequestValidator.body(validation.retryPayment), controller.retryPayment.bind(controller));

module.exports = router;
