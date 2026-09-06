const prisma = require('../config/prisma');
const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
const stripe = stripeSecretKey ? require('stripe')(stripeSecretKey) : null;

class SubscriptionService {
  /**
   * Get all subscription plans (active only)
   */
  async getPlans() {
    return prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { monthlyPrice: 'asc' }
    });
  }

  /**
   * Get a specific plan by ID
   */
  async getPlanById(planId) {
    return prisma.subscriptionPlan.findUnique({
      where: { id: planId }
    });
  }

  /**
   * Get customer's current subscription with plan details
   */
  async getCustomerSubscription(customerId) {
    const subscription = await prisma.customerSubscription.findUnique({
      where: { customerId },
      include: {
        plan: true,
        customer: {
          select: { id: true, name: true, email: true }
        }
      }
    });

    if (!subscription) return null;

    // Calculate usage percentage
    const usagePercent = subscription.plan.quotationLimit
      ? Math.round((subscription.quotationsUsedThisPeriod / subscription.plan.quotationLimit) * 100)
      : 0;

    return {
      ...subscription,
      usagePercent,
      isUnlimited: !subscription.plan.quotationLimit,
      quotationsRemaining: subscription.plan.quotationLimit
        ? Math.max(0, subscription.plan.quotationLimit - subscription.quotationsUsedThisPeriod)
        : null
    };
  }

  /**
   * Create a new subscription for a customer
   * @param {string} customerId 
   * @param {string} planId 
   * @param {string} billingCycle - 'monthly' or 'yearly'
   * @param {string} paymentMethodId - Stripe payment method ID
   */
  async createSubscription(customerId, planId, billingCycle = 'monthly', paymentMethodId = null) {
    const plan = await this.getPlanById(planId);
    if (!plan) throw new Error('Plan not found');

    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new Error('Customer not found');

    // Check if customer already has a subscription
    const existing = await prisma.customerSubscription.findUnique({
      where: { customerId }
    });
    if (existing) {
      throw new Error('Customer already has an active subscription');
    }

    const now = new Date();
    const periodEnd = new Date(now);
    if (billingCycle === 'monthly') {
      periodEnd.setMonth(periodEnd.getMonth() + 1);
    } else {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    }

    const trialEndsAt = plan.trialDays > 0 
      ? new Date(now.getTime() + plan.trialDays * 24 * 60 * 60 * 1000)
      : null;

    const price = billingCycle === 'monthly' ? plan.monthlyPrice : plan.yearlyPrice;
    const isFree = plan.type === 'free' || price === 0;

    let stripeSubscriptionId = null;

    // Create Stripe subscription for paid plans
    if (!isFree && paymentMethodId && stripe) {
      const stripeCustomer = await this._getOrCreateStripeCustomer(customer);
      
      await stripe.paymentMethods.attach(paymentMethodId, {
        customer: stripeCustomer.id
      });

      await stripe.customers.update(stripeCustomer.id, {
        invoice_settings: {
          default_payment_method: paymentMethodId
        }
      });

      const stripeSub = await stripe.subscriptions.create({
        customer: stripeCustomer.id,
        items: [{ price: this._getStripePriceId(plan, billingCycle) }],
        trial_period_days: plan.trialDays,
        metadata: {
          customerId,
          planId
        }
      });

      stripeSubscriptionId = stripeSub.id;
    }

    // Create subscription in database
    return prisma.customerSubscription.create({
      data: {
        customerId,
        planId,
        billingCycle,
        status: trialEndsAt ? 'trialing' : 'active',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        trialEndsAt,
        stripeSubscriptionId
      },
      include: { plan: true }
    });
  }

  /**
   * Upgrade subscription (immediate with proration)
   */
  async upgradeSubscription(customerId, newPlanId, newBillingCycle) {
    return prisma.$transaction(async (tx) => {
      const subscription = await tx.customerSubscription.findUnique({
        where: { customerId },
        include: { plan: true }
      });

      if (!subscription) throw new Error('No active subscription found');

      const newPlan = await tx.subscriptionPlan.findUnique({
        where: { id: newPlanId }
      });
      if (!newPlan) throw new Error('Plan not found');

      const oldPrice = subscription.billingCycle === 'monthly' 
        ? subscription.plan.monthlyPrice 
        : subscription.plan.yearlyPrice;
      const newPrice = newBillingCycle === 'monthly' 
        ? newPlan.monthlyPrice 
        : newPlan.yearlyPrice;

      if (newPrice <= oldPrice) {
        throw new Error('Use downgradeSubscription for downgrades');
      }

      // Calculate proration credit
      const now = new Date();
      const periodLength = subscription.currentPeriodEnd.getTime() - subscription.currentPeriodStart.getTime();
      const timeRemaining = subscription.currentPeriodEnd.getTime() - now.getTime();
      const prorationCredit = (timeRemaining / periodLength) * oldPrice;

      // Immediate upgrade
      const periodEnd = new Date(now);
      if (newBillingCycle === 'monthly') {
        periodEnd.setMonth(periodEnd.getMonth() + 1);
      } else {
        periodEnd.setFullYear(periodEnd.getFullYear() + 1);
      }

      // Update Stripe subscription if exists
      if (subscription.stripeSubscriptionId) {
        await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
          items: [{
            id: (await stripe.subscriptions.retrieve(subscription.stripeSubscriptionId)).items.data[0].id,
            price: this._getStripePriceId(newPlan, newBillingCycle)
          }],
          proration_behavior: 'create_prorations'
        });
      }

      // Update subscription
      const updated = await tx.customerSubscription.update({
        where: { customerId },
        data: {
          planId: newPlanId,
          billingCycle: newBillingCycle,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          quotationsUsedThisPeriod: 0 // Reset usage on upgrade
        },
        include: { plan: true }
      });

      // Create proration invoice if credit > $1
      if (prorationCredit > 1) {
        await this._createProrationInvoice(tx, subscription.id, prorationCredit, newPrice);
      }

      return updated;
    });
  }

  /**
   * Downgrade subscription (scheduled for period end)
   */
  async downgradeSubscription(customerId, newPlanId, newBillingCycle) {
    const subscription = await prisma.customerSubscription.findUnique({
      where: { customerId },
      include: { plan: true }
    });

    if (!subscription) throw new Error('No active subscription found');

    const newPlan = await this.getPlanById(newPlanId);
    if (!newPlan) throw new Error('Plan not found');

    const oldPrice = subscription.billingCycle === 'monthly' 
      ? subscription.plan.monthlyPrice 
      : subscription.plan.yearlyPrice;
    const newPrice = newBillingCycle === 'monthly' 
      ? newPlan.monthlyPrice 
      : newPlan.yearlyPrice;

    if (newPrice >= oldPrice) {
      throw new Error('Use upgradeSubscription for upgrades');
    }

    // Schedule downgrade for period end
    return prisma.customerSubscription.update({
      where: { customerId },
      data: {
        scheduledPlanId: newPlanId,
        scheduledBillingCycle: newBillingCycle
      },
      include: { plan: true }
    });
  }

  /**
   * Cancel subscription (soft cancel - access until period end)
   */
  async cancelSubscription(customerId) {
    const subscription = await prisma.customerSubscription.findUnique({
      where: { customerId }
    });

    if (!subscription) throw new Error('No active subscription found');

    // Cancel in Stripe
    if (subscription.stripeSubscriptionId) {
      await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
        cancel_at_period_end: true
      });
    }

    return prisma.customerSubscription.update({
      where: { customerId },
      data: { status: 'canceled' },
      include: { plan: true }
    });
  }

  /**
   * Increment quotation usage counter
   */
  async incrementQuotationUsage(customerId) {
    const subscription = await prisma.customerSubscription.findUnique({
      where: { customerId },
      include: { plan: true }
    });

    if (!subscription) {
      throw new Error('No active subscription found');
    }

    // Check if limit exceeded
    if (subscription.plan.quotationLimit && 
        subscription.quotationsUsedThisPeriod >= subscription.plan.quotationLimit) {
      throw new Error('Quotation limit exceeded for current billing period');
    }

    // Increment usage
    await prisma.customerSubscription.update({
      where: { customerId },
      data: {
        quotationsUsedThisPeriod: {
          increment: 1
        }
      }
    });

    // Log usage event
    await prisma.usageLog.create({
      data: {
        subscriptionId: subscription.id,
        eventType: 'quotation_created',
        eventData: { timestamp: new Date().toISOString() }
      }
    });
  }

  /**
   * Check if customer can create quotations
   */
  async canCreateQuotation(customerId) {
    const subscription = await prisma.customerSubscription.findUnique({
      where: { customerId },
      include: { plan: true }
    });

    if (!subscription) return { allowed: false, reason: 'No active subscription' };
    if (subscription.status === 'canceled') return { allowed: false, reason: 'Subscription canceled' };
    if (subscription.status === 'past_due') return { allowed: false, reason: 'Payment overdue' };

    // Unlimited plan
    if (!subscription.plan.quotationLimit) {
      return { allowed: true, remaining: null };
    }

    // Check limit
    const remaining = subscription.plan.quotationLimit - subscription.quotationsUsedThisPeriod;
    if (remaining <= 0) {
      return { 
        allowed: false, 
        reason: 'Quotation limit reached',
        limit: subscription.plan.quotationLimit
      };
    }

    return { allowed: true, remaining };
  }

  /**
   * Get or create Stripe customer
   * @private
   */
  async _getOrCreateStripeCustomer(customer) {
    if (!stripe) {
      throw new Error('Stripe is not configured');
    }
    
    // Check if customer has existing Stripe ID (you might want to add this field to Customer model)
    // For now, create new or retrieve existing by email
    const existingCustomers = await stripe.customers.list({
      email: customer.email,
      limit: 1
    });

    if (existingCustomers.data.length > 0) {
      return existingCustomers.data[0];
    }

    return stripe.customers.create({
      email: customer.email,
      name: customer.name,
      metadata: { customerId: customer.id }
    });
  }

  /**
   * Get Stripe price ID for plan
   * @private
   */
  _getStripePriceId(plan, billingCycle) {
    // In production, you'd store these in the plan model
    // For now, generate based on plan type
    const prefix = process.env.STRIPE_PRICE_PREFIX || 'price_';
    return `${prefix}${plan.type}_${billingCycle}`;
  }

  /**
   * Create proration invoice
   * @private
   */
  async _createProrationInvoice(tx, subscriptionId, credit, newAmount) {
    const invoiceNumber = `INV-${new Date().toISOString().split('T')[0].replace(/-/g, '')}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
    
    return tx.invoice.create({
      data: {
        subscriptionId,
        invoiceNumber,
        status: 'draft',
        subtotal: newAmount - credit,
        tax: 0,
        total: newAmount - credit,
        currency: 'USD',
        billingPeriodStart: new Date(),
        billingPeriodEnd: new Date(),
        dueDate: new Date(),
        lineItems: {
          create: [
            {
              description: 'Proration credit',
              quantity: 1,
              unitPrice: -credit,
              amount: -credit
            },
            {
              description: 'New plan charge',
              quantity: 1,
              unitPrice: newAmount,
              amount: newAmount
            }
          ]
        }
      }
    });
  }
}

module.exports = new SubscriptionService();
