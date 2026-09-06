const express = require('express');
const AuthGuard = require('../../../middleware/auth.middleware');
const PermissionGuard = require('../../../middleware/role.middleware');
const RequestValidator = require('../../../middleware/validate.middleware');
const AdminBillingController = require('./admin-billing.controller');
const {
  createPlanSchema,
  updatePlanSchema,
  getSubscriptionsSchema,
  getInvoicesSchema,
  cancelSubscriptionSchema
} = require('./admin-billing.validation');

const router = express.Router();
const controller = new AdminBillingController();

// All routes require admin permissions
router.use(AuthGuard.verify, PermissionGuard.can('billing:admin'));

// Subscription Plans Management
router.get('/plans', controller.getPlans);
router.post('/plans', RequestValidator.body(createPlanSchema), controller.createPlan);
router.put('/plans/:id', RequestValidator.body(updatePlanSchema), controller.updatePlan);
router.delete('/plans/:id', controller.deactivatePlan);

// Dashboard & Analytics
router.get('/dashboard', controller.getDashboard);

// Subscription Management
router.get('/subscriptions', RequestValidator.query(getSubscriptionsSchema), controller.getSubscriptions);
router.post('/subscriptions/:id/cancel', RequestValidator.body(cancelSubscriptionSchema), controller.cancelSubscription);

// Invoice Management
router.get('/invoices', RequestValidator.query(getInvoicesSchema), controller.getInvoices);

module.exports = router;