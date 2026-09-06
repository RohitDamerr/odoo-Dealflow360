const subscriptionService = require('../../../services/subscription.service');
const paymentService = require('../../../services/payment.service');

class PortalBillingController {
  /**
   * GET /api/portal/billing/plans - Get all available plans
   */
  async getPlans(req, res, next) {
    try {
      const plans = await subscriptionService.getPlans();
      res.json({ success: true, data: plans });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/portal/billing/subscription - Get current subscription
   */
  async getSubscription(req, res, next) {
    try {
      const customerId = req.user.customerId;
      if (!customerId) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not associated with a customer' 
        });
      }

      const subscription = await subscriptionService.getCustomerSubscription(customerId);
      res.json({ success: true, data: subscription });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/portal/billing/subscription - Create new subscription
   */
  async createSubscription(req, res, next) {
    try {
      const customerId = req.user.customerId;
      if (!customerId) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not associated with a customer' 
        });
      }

      const { planId, billingCycle, paymentMethodId } = req.body;
      const subscription = await subscriptionService.createSubscription(
        customerId,
        planId,
        billingCycle,
        paymentMethodId
      );

      res.status(201).json({ success: true, data: subscription });
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /api/portal/billing/subscription/upgrade - Upgrade subscription
   */
  async upgradeSubscription(req, res, next) {
    try {
      const customerId = req.user.customerId;
      if (!customerId) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not associated with a customer' 
        });
      }

      const { planId, billingCycle } = req.body;
      const subscription = await subscriptionService.upgradeSubscription(
        customerId,
        planId,
        billingCycle
      );

      res.json({ success: true, data: subscription });
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /api/portal/billing/subscription/downgrade - Downgrade subscription
   */
  async downgradeSubscription(req, res, next) {
    try {
      const customerId = req.user.customerId;
      if (!customerId) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not associated with a customer' 
        });
      }

      const { planId, billingCycle } = req.body;
      const subscription = await subscriptionService.downgradeSubscription(
        customerId,
        planId,
        billingCycle
      );

      res.json({ 
        success: true, 
        data: subscription,
        message: 'Downgrade scheduled for end of billing period'
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /api/portal/billing/subscription - Cancel subscription
   */
  async cancelSubscription(req, res, next) {
    try {
      const customerId = req.user.customerId;
      if (!customerId) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not associated with a customer' 
        });
      }

      const subscription = await subscriptionService.cancelSubscription(customerId);
      res.json({ 
        success: true, 
        data: subscription,
        message: 'Subscription canceled. Access will continue until period end.'
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/portal/billing/payment-methods - Get payment methods
   */
  async getPaymentMethods(req, res, next) {
    try {
      const customerId = req.user.customerId;
      if (!customerId) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not associated with a customer' 
        });
      }

      const paymentMethods = await paymentService.getPaymentMethods(customerId);
      res.json({ success: true, data: paymentMethods });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/portal/billing/payment-methods - Add payment method
   */
  async addPaymentMethod(req, res, next) {
    try {
      const customerId = req.user.customerId;
      if (!customerId) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not associated with a customer' 
        });
      }

      const { paymentMethodId, isDefault } = req.body;
      const paymentMethod = await paymentService.addPaymentMethod(
        customerId,
        paymentMethodId,
        isDefault
      );

      res.status(201).json({ success: true, data: paymentMethod });
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /api/portal/billing/payment-methods/:paymentMethodId/default - Set default
   */
  async setDefaultPaymentMethod(req, res, next) {
    try {
      const customerId = req.user.customerId;
      if (!customerId) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not associated with a customer' 
        });
      }

      const { paymentMethodId } = req.params;
      const paymentMethod = await paymentService.setDefaultPaymentMethod(
        customerId,
        paymentMethodId
      );

      res.json({ success: true, data: paymentMethod });
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /api/portal/billing/payment-methods/:paymentMethodId - Delete payment method
   */
  async deletePaymentMethod(req, res, next) {
    try {
      const customerId = req.user.customerId;
      if (!customerId) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not associated with a customer' 
        });
      }

      const { paymentMethodId } = req.params;
      await paymentService.deletePaymentMethod(customerId, paymentMethodId);

      res.json({ success: true, message: 'Payment method deleted' });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/portal/billing/invoices - Get invoices
   */
  async getInvoices(req, res, next) {
    try {
      const customerId = req.user.customerId;
      if (!customerId) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not associated with a customer' 
        });
      }

      const { status, limit, offset } = req.query;
      const result = await paymentService.getInvoices(customerId, {
        status,
        limit: parseInt(limit),
        offset: parseInt(offset)
      });

      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/portal/billing/invoices/:invoiceId - Get invoice by ID
   */
  async getInvoiceById(req, res, next) {
    try {
      const customerId = req.user.customerId;
      if (!customerId) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not associated with a customer' 
        });
      }

      const { invoiceId } = req.params;
      const invoice = await paymentService.getInvoiceById(invoiceId, customerId);

      res.json({ success: true, data: invoice });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/portal/billing/invoices/:invoiceId/retry - Retry payment
   */
  async retryPayment(req, res, next) {
    try {
      const customerId = req.user.customerId;
      if (!customerId) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not associated with a customer' 
        });
      }

      const { invoiceId } = req.params;
      
      // Verify invoice belongs to customer
      const invoice = await paymentService.getInvoiceById(invoiceId, customerId);
      if (!invoice) {
        return res.status(404).json({ 
          success: false, 
          message: 'Invoice not found' 
        });
      }

      const result = await paymentService.retryPayment(invoiceId);

      if (result.success) {
        res.json({ success: true, data: result.payment, message: 'Payment successful' });
      } else {
        res.status(400).json({ 
          success: false, 
          message: result.error,
          data: result.payment 
        });
      }
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new PortalBillingController();
