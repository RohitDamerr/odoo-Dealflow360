const cron = require('node-cron');
const prisma = require('../config/prisma');
const paymentService = require('../services/payment.service');
const invoiceService = require('../services/invoice.service');

class BillingCronJobs {
  /**
   * Initialize all billing cron jobs
   */
  init() {
    console.log('Initializing billing cron jobs...');

    // Process invoices hourly
    this.scheduleInvoiceProcessing();

    // Generate new subscription invoices (daily)
    this.scheduleInvoiceGeneration();

    // Retry failed payments daily
    this.schedulePaymentRetries();

    // Reset usage counters at period start (daily check)
    this.scheduleUsageReset();

    // Apply scheduled downgrades (daily)
    this.scheduleDowngradeApplication();

    // Check expired cards (weekly)
    this.scheduleExpiredCardCheck();

    // Clean up old processed webhooks (weekly)
    this.scheduleWebhookCleanup();

    console.log('Billing cron jobs initialized successfully');
  }

  /**
   * Process pending invoices hourly
   */
  scheduleInvoiceProcessing() {
    // Run at minute 0 of every hour
    cron.schedule('0 * * * *', async () => {
      console.log('[Cron] Processing pending invoices...');
      
      try {
        const pendingInvoices = await prisma.invoice.findMany({
          where: {
            status: 'pending',
            dueDate: {
              lte: new Date()
            }
          },
          include: { subscription: true }
        });

        console.log(`Found ${pendingInvoices.length} pending invoices to process`);

        for (const invoice of pendingInvoices) {
          try {
            const result = await paymentService.processPayment(invoice.id);
            console.log(`Invoice ${invoice.invoiceNumber}: ${result.success ? 'SUCCESS' : 'FAILED'}`);
          } catch (err) {
            console.error(`Error processing invoice ${invoice.invoiceNumber}:`, err);
          }
        }
      } catch (error) {
        console.error('[Cron] Invoice processing error:', error);
      }
    });

    console.log('✓ Invoice processing cron scheduled (hourly)');
  }

  /**
   * Generate new subscription invoices daily at 1 AM
   */
  scheduleInvoiceGeneration() {
    // Run daily at 1 AM
    cron.schedule('0 1 * * *', async () => {
      console.log('[Cron] Generating subscription invoices...');
      
      try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        // Find subscriptions where current period ends today
        const subscriptionsDue = await prisma.customerSubscription.findMany({
          where: {
            status: { in: ['active', 'trialing'] },
            currentPeriodEnd: {
              gte: today,
              lt: new Date(today.getTime() + 24 * 60 * 60 * 1000)
            }
          }
        });

        console.log(`Found ${subscriptionsDue.length} subscriptions due for invoice generation`);

        for (const subscription of subscriptionsDue) {
          try {
            await invoiceService.generateSubscriptionInvoice(subscription.id);
            console.log(`Generated invoice for subscription ${subscription.id}`);
          } catch (error) {
            console.error(`Failed to generate invoice for subscription ${subscription.id}:`, error.message);
          }
        }
        
        console.log('Invoice generation completed');
      } catch (error) {
        console.error('Invoice generation cron error:', error);
      }
    });
    
    console.log('✓ Invoice generation cron scheduled (daily at 1 AM)');
  }

  /**
   * Retry failed payments daily
   */
  schedulePaymentRetries() {
    // Run at 2 AM daily
    cron.schedule('0 2 * * *', async () => {
      console.log('[Cron] Retrying failed payments...');

      try {
        const invoicesToRetry = await prisma.invoice.findMany({
          where: {
            status: 'failed',
            nextRetryAt: {
              lte: new Date()
            }
          }
        });

        console.log(`Found ${invoicesToRetry.length} invoices to retry`);

        for (const invoice of invoicesToRetry) {
          try {
            const result = await paymentService.retryPayment(invoice.id);
            console.log(`Retry invoice ${invoice.invoiceNumber}: ${result.success ? 'SUCCESS' : 'FAILED'}`);
          } catch (err) {
            console.error(`Error retrying invoice ${invoice.invoiceNumber}:`, err);
          }
        }
      } catch (error) {
        console.error('[Cron] Payment retry error:', error);
      }
    });

    console.log('✓ Payment retry cron scheduled (daily at 2 AM)');
  }

  /**
   * Reset usage counters at period start (daily check)
   */
  scheduleUsageReset() {
    // Run at 3 AM daily
    cron.schedule('0 3 * * *', async () => {
      console.log('[Cron] Resetting usage counters...');

      try {
        const now = new Date();
        
        // Find subscriptions where current period has ended
        const subscriptions = await prisma.customerSubscription.findMany({
          where: {
            currentPeriodEnd: {
              lte: now
            },
            status: {
              in: ['active', 'trialing']
            }
          },
          include: { plan: true }
        });

        console.log(`Found ${subscriptions.length} subscriptions to reset`);

        for (const subscription of subscriptions) {
          try {
            const newPeriodStart = new Date(subscription.currentPeriodEnd);
            const newPeriodEnd = new Date(newPeriodStart);

            if (subscription.billingCycle === 'monthly') {
              newPeriodEnd.setMonth(newPeriodEnd.getMonth() + 1);
            } else {
              newPeriodEnd.setFullYear(newPeriodEnd.getFullYear() + 1);
            }

            await prisma.customerSubscription.update({
              where: { id: subscription.id },
              data: {
                currentPeriodStart: newPeriodStart,
                currentPeriodEnd: newPeriodEnd,
                quotationsUsedThisPeriod: 0
              }
            });

            // Create new invoice for next period
            if (subscription.plan.monthlyPrice > 0 || subscription.plan.yearlyPrice > 0) {
              await paymentService.createInvoice(subscription.id);
            }

            console.log(`Reset usage for subscription ${subscription.id}`);
          } catch (err) {
            console.error(`Error resetting subscription ${subscription.id}:`, err);
          }
        }
      } catch (error) {
        console.error('[Cron] Usage reset error:', error);
      }
    });

    console.log('✓ Usage reset cron scheduled (daily at 3 AM)');
  }

  /**
   * Apply scheduled downgrades (daily)
   */
  scheduleDowngradeApplication() {
    // Run at 4 AM daily
    cron.schedule('0 4 * * *', async () => {
      console.log('[Cron] Applying scheduled downgrades...');

      try {
        const now = new Date();

        const subscriptions = await prisma.customerSubscription.findMany({
          where: {
            scheduledPlanId: {
              not: null
            },
            currentPeriodEnd: {
              lte: now
            }
          }
        });

        console.log(`Found ${subscriptions.length} scheduled downgrades to apply`);

        for (const subscription of subscriptions) {
          try {
            const newPeriodStart = new Date(subscription.currentPeriodEnd);
            const newPeriodEnd = new Date(newPeriodStart);

            if (subscription.scheduledBillingCycle === 'monthly') {
              newPeriodEnd.setMonth(newPeriodEnd.getMonth() + 1);
            } else {
              newPeriodEnd.setFullYear(newPeriodEnd.getFullYear() + 1);
            }

            await prisma.customerSubscription.update({
              where: { id: subscription.id },
              data: {
                planId: subscription.scheduledPlanId,
                billingCycle: subscription.scheduledBillingCycle,
                scheduledPlanId: null,
                scheduledBillingCycle: null,
                currentPeriodStart: newPeriodStart,
                currentPeriodEnd: newPeriodEnd,
                quotationsUsedThisPeriod: 0
              }
            });

            console.log(`Applied downgrade for subscription ${subscription.id}`);
          } catch (err) {
            console.error(`Error applying downgrade for ${subscription.id}:`, err);
          }
        }
      } catch (error) {
        console.error('[Cron] Downgrade application error:', error);
      }
    });

    console.log('✓ Downgrade application cron scheduled (daily at 4 AM)');
  }

  /**
   * Check for expired cards (weekly)
   */
  scheduleExpiredCardCheck() {
    // Run every Monday at 9 AM
    cron.schedule('0 9 * * 1', async () => {
      console.log('[Cron] Checking for expired cards...');

      try {
        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonth = now.getMonth() + 1;

        const expiredCards = await prisma.paymentMethod.findMany({
          where: {
            OR: [
              {
                cardExpYear: {
                  lt: currentYear
                }
              },
              {
                AND: [
                  { cardExpYear: currentYear },
                  { cardExpMonth: { lt: currentMonth } }
                ]
              }
            ]
          },
          include: {
            customer: {
              select: { email: true, name: true }
            }
          }
        });

        console.log(`Found ${expiredCards.length} expired cards`);

        for (const card of expiredCards) {
          console.log(`Expired card for customer ${card.customer.name}: **** ${card.cardLast4}`);
          // TODO: Send email notification to customer
          // You can implement email sending here using nodemailer or similar
        }
      } catch (error) {
        console.error('[Cron] Expired card check error:', error);
      }
    });

    console.log('✓ Expired card check cron scheduled (weekly on Monday at 9 AM)');
  }

  /**
   * Clean up old processed webhooks (weekly)
   */
  scheduleWebhookCleanup() {
    // Run every Sunday at 1 AM
    cron.schedule('0 1 * * 0', async () => {
      console.log('[Cron] Cleaning up old processed webhooks...');

      try {
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const result = await prisma.processedWebhook.deleteMany({
          where: {
            processedAt: {
              lt: thirtyDaysAgo
            }
          }
        });

        console.log(`Deleted ${result.count} old webhook records`);
      } catch (error) {
        console.error('[Cron] Webhook cleanup error:', error);
      }
    });

    console.log('✓ Webhook cleanup cron scheduled (weekly on Sunday at 1 AM)');
  }
}

module.exports = new BillingCronJobs();
