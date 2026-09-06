const prisma = require('../config/prisma');
const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
const stripe = stripeSecretKey ? require('stripe')(stripeSecretKey) : null;

class PaymentService {
  /**
   * Get customer's payment methods
   */
  async getPaymentMethods(customerId) {
    return prisma.paymentMethod.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' }
    });
  }

  /**
   * Add new payment method
   */
  async addPaymentMethod(customerId, stripePaymentMethodId, isDefault = false) {
    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new Error('Customer not found');

    // Retrieve payment method details from Stripe
    const stripePM = await stripe.paymentMethods.retrieve(stripePaymentMethodId);

    return prisma.$transaction(async (tx) => {
      // If setting as default, unset other defaults
      if (isDefault) {
        await tx.paymentMethod.updateMany({
          where: { customerId, isDefault: true },
          data: { isDefault: false }
        });
      }

      // Create payment method record
      return tx.paymentMethod.create({
        data: {
          customerId,
          type: 'card',
          stripePaymentMethodId,
          cardBrand: stripePM.card?.brand,
          cardLast4: stripePM.card?.last4,
          cardExpMonth: stripePM.card?.exp_month,
          cardExpYear: stripePM.card?.exp_year,
          isDefault
        }
      });
    });
  }

  /**
   * Set default payment method
   */
  async setDefaultPaymentMethod(customerId, paymentMethodId) {
    return prisma.$transaction(async (tx) => {
      // Verify payment method belongs to customer
      const pm = await tx.paymentMethod.findFirst({
        where: { id: paymentMethodId, customerId }
      });
      if (!pm) throw new Error('Payment method not found');

      // Unset all defaults
      await tx.paymentMethod.updateMany({
        where: { customerId, isDefault: true },
        data: { isDefault: false }
      });

      // Set new default
      return tx.paymentMethod.update({
        where: { id: paymentMethodId },
        data: { isDefault: true }
      });
    });
  }

  /**
   * Delete payment method
   */
  async deletePaymentMethod(customerId, paymentMethodId) {
    const pm = await prisma.paymentMethod.findFirst({
      where: { id: paymentMethodId, customerId }
    });
    if (!pm) throw new Error('Payment method not found');

    // Detach from Stripe
    try {
      await stripe.paymentMethods.detach(pm.stripePaymentMethodId);
    } catch (err) {
      console.error('Stripe detach error:', err);
      // Continue with local deletion even if Stripe fails
    }

    return prisma.paymentMethod.delete({
      where: { id: paymentMethodId }
    });
  }

  /**
   * Get customer's invoices
   */
  async getInvoices(customerId, { status, limit = 50, offset = 0 } = {}) {
    const subscription = await prisma.customerSubscription.findUnique({
      where: { customerId }
    });
    if (!subscription) return { invoices: [], total: 0 };

    const where = { subscriptionId: subscription.id };
    if (status) where.status = status;

    const [invoices, total] = await Promise.all([
      prisma.invoice.findMany({
        where,
        include: {
          lineItems: true,
          payments: {
            orderBy: { createdAt: 'desc' },
            take: 1
          }
        },
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset
      }),
      prisma.invoice.count({ where })
    ]);

    return { invoices, total };
  }

  /**
   * Get invoice by ID
   */
  async getInvoiceById(invoiceId, customerId) {
    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        lineItems: true,
        payments: {
          include: { paymentMethod: true },
          orderBy: { createdAt: 'desc' }
        },
        subscription: {
          include: { customer: true }
        }
      }
    });

    if (!invoice) throw new Error('Invoice not found');
    if (invoice.subscription.customerId !== customerId) {
      throw new Error('Unauthorized access to invoice');
    }

    return invoice;
  }

  /**
   * Process payment for invoice
   */
  async processPayment(invoiceId) {
    return prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({
        where: { id: invoiceId },
        include: {
          subscription: {
            include: { customer: true }
          },
          payments: true
        }
      });

      if (!invoice) throw new Error('Invoice not found');
      if (invoice.status === 'paid') {
        return { success: true, message: 'Invoice already paid' };
      }

      // Get default payment method
      const paymentMethod = await tx.paymentMethod.findFirst({
        where: {
          customerId: invoice.subscription.customerId,
          isDefault: true
        }
      });

      if (!paymentMethod) {
        throw new Error('No default payment method found');
      }

      // Create Stripe payment intent
      let paymentIntent;
      try {
        const customer = invoice.subscription.customer;
        const stripeCustomer = await this._getStripeCustomer(customer.email);

        paymentIntent = await stripe.paymentIntents.create({
          amount: Math.round(invoice.total * 100), // Convert to cents
          currency: invoice.currency.toLowerCase(),
          customer: stripeCustomer.id,
          payment_method: paymentMethod.stripePaymentMethodId,
          off_session: true,
          confirm: true,
          metadata: {
            invoiceId: invoice.id,
            customerId: customer.id
          }
        });
      } catch (err) {
        // Payment failed
        const payment = await tx.payment.create({
          data: {
            invoiceId: invoice.id,
            paymentMethodId: paymentMethod.id,
            amount: invoice.total,
            currency: invoice.currency,
            status: 'failed',
            failureReason: err.message
          }
        });

        // Update invoice status and retry schedule
        await this._scheduleRetry(tx, invoice);

        return { 
          success: false, 
          error: err.message,
          payment
        };
      }

      // Payment succeeded
      const payment = await tx.payment.create({
        data: {
          invoiceId: invoice.id,
          paymentMethodId: paymentMethod.id,
          amount: invoice.total,
          currency: invoice.currency,
          status: 'succeeded',
          stripePaymentIntentId: paymentIntent.id
        }
      });

      // Update invoice
      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          status: 'paid',
          paidAt: new Date(),
          retryCount: 0,
          nextRetryAt: null
        }
      });

      // Update subscription status if was past_due
      if (invoice.subscription.status === 'past_due') {
        await tx.customerSubscription.update({
          where: { id: invoice.subscription.id },
          data: { status: 'active' }
        });
      }

      return { success: true, payment };
    });
  }

  /**
   * Retry failed payment
   */
  async retryPayment(invoiceId) {
    return this.processPayment(invoiceId);
  }

  /**
   * Schedule payment retry with smart backoff
   * @private
   */
  async _scheduleRetry(tx, invoice) {
    const retryDelays = [3, 5, 7]; // days
    const retryCount = invoice.retryCount + 1;

    if (retryCount <= retryDelays.length) {
      const daysToAdd = retryDelays[retryCount - 1];
      const nextRetryAt = new Date();
      nextRetryAt.setDate(nextRetryAt.getDate() + daysToAdd);

      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          status: 'failed',
          retryCount,
          nextRetryAt
        }
      });

      // Update subscription to past_due
      await tx.customerSubscription.update({
        where: { id: invoice.subscriptionId },
        data: { status: 'past_due' }
      });
    } else {
      // Max retries exceeded - cancel subscription
      await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          status: 'failed',
          retryCount,
          nextRetryAt: null
        }
      });

      await tx.customerSubscription.update({
        where: { id: invoice.subscriptionId },
        data: { status: 'canceled' }
      });
    }
  }

  /**
   * Get Stripe customer by email
   * @private
   */
  async _getStripeCustomer(email) {
    const customers = await stripe.customers.list({
      email,
      limit: 1
    });
    
    if (customers.data.length === 0) {
      throw new Error('Stripe customer not found');
    }
    
    return customers.data[0];
  }

  /**
   * Create invoice for subscription
   */
  async createInvoice(subscriptionId) {
    return prisma.$transaction(async (tx) => {
      const subscription = await tx.customerSubscription.findUnique({
        where: { id: subscriptionId },
        include: { plan: true }
      });

      if (!subscription) throw new Error('Subscription not found');

      const price = subscription.billingCycle === 'monthly'
        ? subscription.plan.monthlyPrice
        : subscription.plan.yearlyPrice;

      const invoiceNumber = `INV-${new Date().toISOString().split('T')[0].replace(/-/g, '')}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
      
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 7); // 7 days to pay

      return tx.invoice.create({
        data: {
          subscriptionId,
          invoiceNumber,
          status: 'pending',
          subtotal: price,
          tax: 0,
          total: price,
          currency: 'USD',
          billingPeriodStart: subscription.currentPeriodStart,
          billingPeriodEnd: subscription.currentPeriodEnd,
          dueDate,
          lineItems: {
            create: {
              description: `${subscription.plan.name} - ${subscription.billingCycle}`,
              quantity: 1,
              unitPrice: price,
              amount: price
            }
          }
        },
        include: { lineItems: true }
      });
    });
  }
}

module.exports = new PaymentService();
