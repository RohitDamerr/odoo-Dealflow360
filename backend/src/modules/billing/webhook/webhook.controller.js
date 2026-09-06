const prisma = require('../../../config/prisma');
const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
const stripe = stripeSecretKey ? require('stripe')(stripeSecretKey) : null;
const paymentService = require('../../../services/payment.service');

class WebhookController {
  /**
   * POST /api/billing/webhook - Stripe webhook handler
   */
  async handleStripeWebhook(req, res) {
    // If Stripe is not configured, just return success (dev mode)
    if (!stripe) {
      console.log('Stripe not configured, skipping webhook verification');
      return res.json({ received: true, dev_mode: true });
    }

    const sig = req.headers['stripe-signature'];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!webhookSecret) {
      console.log('Webhook secret not configured, skipping verification');
      return res.json({ received: true, no_secret: true });
    }

    let event;

    try {
      // Verify webhook signature
      event = stripe.webhooks.constructEvent(req.body, sig, webhookSecret);
    } catch (err) {
      console.error('Webhook signature verification failed:', err.message);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    // Check if event already processed (idempotency)
    const existing = await prisma.processedWebhook.findUnique({
      where: { stripeEventId: event.id }
    });

    if (existing) {
      console.log(`Event ${event.id} already processed, skipping`);
      return res.json({ received: true, duplicate: true });
    }

    // Handle event
    try {
      switch (event.type) {
        case 'invoice.payment_succeeded':
          await this.handleInvoicePaymentSucceeded(event.data.object);
          break;

        case 'invoice.payment_failed':
          await this.handleInvoicePaymentFailed(event.data.object);
          break;

        case 'customer.subscription.updated':
          await this.handleSubscriptionUpdated(event.data.object);
          break;

        case 'customer.subscription.deleted':
          await this.handleSubscriptionDeleted(event.data.object);
          break;

        case 'payment_method.attached':
          await this.handlePaymentMethodAttached(event.data.object);
          break;

        default:
          console.log(`Unhandled event type: ${event.type}`);
      }

      // Mark event as processed
      await prisma.processedWebhook.create({
        data: {
          stripeEventId: event.id,
          eventType: event.type
        }
      });

      res.json({ received: true });
    } catch (error) {
      console.error('Webhook handler error:', error);
      res.status(500).json({ error: 'Webhook handler failed' });
    }
  }

  /**
   * Handle successful invoice payment
   */
  async handleInvoicePaymentSucceeded(stripeInvoice) {
    console.log('Payment succeeded for invoice:', stripeInvoice.id);

    const invoice = await prisma.invoice.findUnique({
      where: { stripeInvoiceId: stripeInvoice.id },
      include: { subscription: true }
    });

    if (!invoice) {
      console.warn('Invoice not found in database:', stripeInvoice.id);
      return;
    }

    await prisma.$transaction(async (tx) => {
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

      // Create payment record
      await tx.payment.create({
        data: {
          invoiceId: invoice.id,
          amount: invoice.total,
          currency: invoice.currency,
          status: 'succeeded',
          stripePaymentIntentId: stripeInvoice.payment_intent
        }
      });

      // Update subscription status if was past_due
      if (invoice.subscription.status === 'past_due') {
        await tx.customerSubscription.update({
          where: { id: invoice.subscription.id },
          data: { status: 'active' }
        });
      }
    });
  }

  /**
   * Handle failed invoice payment
   */
  async handleInvoicePaymentFailed(stripeInvoice) {
    console.log('Payment failed for invoice:', stripeInvoice.id);

    const invoice = await prisma.invoice.findUnique({
      where: { stripeInvoiceId: stripeInvoice.id },
      include: { subscription: true }
    });

    if (!invoice) {
      console.warn('Invoice not found in database:', stripeInvoice.id);
      return;
    }

    await prisma.$transaction(async (tx) => {
      // Create failed payment record
      await tx.payment.create({
        data: {
          invoiceId: invoice.id,
          amount: invoice.total,
          currency: invoice.currency,
          status: 'failed',
          failureReason: stripeInvoice.last_payment_error?.message || 'Payment failed',
          stripePaymentIntentId: stripeInvoice.payment_intent
        }
      });

      // Schedule retry with smart backoff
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
          where: { id: invoice.subscription.id },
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
          where: { id: invoice.subscription.id },
          data: { status: 'canceled' }
        });
      }
    });
  }

  /**
   * Handle subscription update
   */
  async handleSubscriptionUpdated(stripeSubscription) {
    console.log('Subscription updated:', stripeSubscription.id);

    const subscription = await prisma.customerSubscription.findUnique({
      where: { stripeSubscriptionId: stripeSubscription.id }
    });

    if (!subscription) {
      console.warn('Subscription not found in database:', stripeSubscription.id);
      return;
    }

    // Update subscription status based on Stripe status
    const statusMap = {
      active: 'active',
      past_due: 'past_due',
      canceled: 'canceled',
      trialing: 'trialing'
    };

    const status = statusMap[stripeSubscription.status] || 'active';

    await prisma.customerSubscription.update({
      where: { id: subscription.id },
      data: {
        status,
        currentPeriodStart: new Date(stripeSubscription.current_period_start * 1000),
        currentPeriodEnd: new Date(stripeSubscription.current_period_end * 1000)
      }
    });
  }

  /**
   * Handle subscription deletion
   */
  async handleSubscriptionDeleted(stripeSubscription) {
    console.log('Subscription deleted:', stripeSubscription.id);

    const subscription = await prisma.customerSubscription.findUnique({
      where: { stripeSubscriptionId: stripeSubscription.id }
    });

    if (!subscription) {
      console.warn('Subscription not found in database:', stripeSubscription.id);
      return;
    }

    await prisma.customerSubscription.update({
      where: { id: subscription.id },
      data: { status: 'canceled' }
    });
  }

  /**
   * Handle payment method attached
   */
  async handlePaymentMethodAttached(paymentMethod) {
    console.log('Payment method attached:', paymentMethod.id);
    // Payment method handling is done in paymentService.addPaymentMethod
    // This webhook is just for logging/auditing
  }
}

module.exports = new WebhookController();
