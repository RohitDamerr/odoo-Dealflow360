const prisma = require('../config/prisma');

class PricingService {
  /**
   * Calculate pricing for a quotation with tier-based discounts
   */
  async calculateQuotationPricing(customerId, lines) {
    const customer = await prisma.customer.findUnique({ 
      where: { id: customerId },
      include: { subscription: { include: { plan: true } } }
    });
    
    if (!customer) throw new Error('Customer not found');

    const pricedLines = [];
    let totalAmount = 0;
    let totalDiscount = 0;
    let blendedRiskScore = 0;

    for (const line of lines) {
      const pricedLine = await this.calculateLinePricing(customer, line);
      pricedLines.push(pricedLine);
      
      totalAmount += pricedLine.totalPrice;
      totalDiscount += pricedLine.discountAmount;
      blendedRiskScore += pricedLine.riskScore || 0;
    }

    // Calculate blended risk score (average weighted by line value)
    const finalRiskScore = pricedLines.length > 0 
      ? blendedRiskScore / pricedLines.length 
      : 0;

    return {
      lines: pricedLines,
      subtotal: totalAmount + totalDiscount,
      totalDiscount,
      totalAmount,
      customerTier: customer.tier,
      subscriptionPlan: customer.subscription?.plan?.type || null,
      blendedRiskScore: Math.round(finalRiskScore * 100) / 100,
      requiresApproval: finalRiskScore > 0
    };
  }

  /**
   * Calculate pricing for individual line with tier-based discounts
   */
  async calculateLinePricing(customer, line) {
    const { productId, quantity, requestedDiscount = 0, lineType = 'one_time', subscriptionPlanId } = line;

    const product = await prisma.product.findUnique({ 
      where: { id: productId }
    });
    
    if (!product) throw new Error(`Product ${productId} not found`);

    // Get base price (with tier-based pricing if applicable)
    const basePrice = await this.getBasePrice(product, customer.tier, lineType, subscriptionPlanId);
    
    // Calculate maximum allowed discount
    const maxDiscount = await this.getMaxAllowedDiscount(customer, product, lineType);
    
    // Calculate applied discount and risk score
    const appliedDiscount = Math.min(requestedDiscount, 100); // Cap at 100%
    const discountAmount = (basePrice * quantity * appliedDiscount) / 100;
    const totalPrice = (basePrice * quantity) - discountAmount;
    
    // Calculate risk score (how much over the allowed limit)
    let riskScore = 0;
    if (appliedDiscount > maxDiscount.percentage) {
      riskScore = appliedDiscount - maxDiscount.percentage;
    }

    return {
      productId,
      productName: product.name,
      quantity,
      basePrice,
      requestedDiscount: appliedDiscount,
      maxAllowedDiscount: maxDiscount.percentage,
      discountReason: maxDiscount.reason,
      discountAmount,
      totalPrice,
      lineType,
      subscriptionPlanId,
      riskScore,
      category: product.category || 'Uncategorized'
    };
  }

  /**
   * Get base price with tier-based pricing
   */
  async getBasePrice(product, customerTier, lineType, subscriptionPlanId = null) {
    // For subscription lines, get price from subscription plan
    if (lineType === 'subscription' && subscriptionPlanId) {
      const plan = await prisma.subscriptionPlan.findUnique({ 
        where: { id: subscriptionPlanId } 
      });
      if (plan) {
        return plan.monthlyPrice; // Default to monthly price for line calculations
      }
    }

    // Check for tier-based price lists
    const priceList = await prisma.priceList.findFirst({
      where: {
        productId: product.id,
        tier: customerTier,
        currency: 'USD' // TODO: Support multiple currencies
      }
    });

    if (priceList) {
      // Apply price adjustments
      let adjustedPrice = product.price;
      
      if (priceList.adjustmentType === 'percent_off' && priceList.adjustmentValue) {
        adjustedPrice = product.price * (1 - priceList.adjustmentValue / 100);
      } else if (priceList.adjustmentType === 'fixed_price' && priceList.adjustmentValue) {
        adjustedPrice = priceList.adjustmentValue;
      }
      
      return adjustedPrice;
    }

    // Fallback to product base price
    return product.price;
  }

  /**
   * Get maximum allowed discount based on customer tier and product category
   */
  async getMaxAllowedDiscount(customer, product, lineType) {
    // Get discount config (singleton with JSON data)
    const discountConfig = await prisma.discountConfig.findUnique({
      where: { id: 'singleton' }
    });

    let percentage = 5; // Default fallback
    let reason = `Default ${customer.tier} tier limit`;

    if (discountConfig) {
      // Check tier-based limits
      const tierLimit = discountConfig.tierCeilings.find(
        tier => tier.tier === customer.tier
      );
      
      if (tierLimit) {
        percentage = tierLimit.maxDiscount;
        reason = `${customer.tier} tier limit`;
      }

      // Check category-specific limits (override tier limits)
      const categoryLimit = discountConfig.categoryCeilings.find(
        cat => cat.category === product.category
      );
      
      if (categoryLimit) {
        percentage = Math.min(percentage, categoryLimit.maxDiscount);
        reason += `, ${product.category} category limit`;
      }
    }

    // Apply subscription multiplier if applicable
    if (lineType === 'subscription' && customer.subscription?.plan?.type) {
      const multiplier = this.getSubscriptionDiscountMultiplier(customer.subscription.plan.type);
      percentage = Math.min(percentage * multiplier, 50); // Cap at 50% for subscriptions
      reason += `, ${customer.subscription.plan.type} plan`;
    }

    return { percentage, reason };
  }

  /**
   * Get subscription discount multiplier based on plan type
   */
  getSubscriptionDiscountMultiplier(planType) {
    const multipliers = {
      free: 0.5,      // 50% of normal discount
      starter: 0.8,   // 80% of normal discount
      professional: 1.0,  // 100% (normal)
      enterprise: 1.2     // 120% of normal discount
    };
    
    return multipliers[planType] || 1.0;
  }

  /**
   * Calculate subscription proration for mid-cycle changes
   */
  async calculateProration(subscriptionId, newPlanId, newBillingCycle) {
    const subscription = await prisma.customerSubscription.findUnique({
      where: { id: subscriptionId },
      include: { plan: true }
    });

    if (!subscription) throw new Error('Subscription not found');

    const newPlan = await prisma.subscriptionPlan.findUnique({
      where: { id: newPlanId }
    });

    if (!newPlan) throw new Error('New plan not found');

    const now = new Date();
    const periodStart = new Date(subscription.currentPeriodStart);
    const periodEnd = new Date(subscription.currentPeriodEnd);
    
    // Calculate remaining days in current period
    const totalPeriodDays = (periodEnd - periodStart) / (1000 * 60 * 60 * 24);
    const remainingDays = (periodEnd - now) / (1000 * 60 * 60 * 24);
    const usedDays = totalPeriodDays - remainingDays;
    
    // Calculate current plan daily rate
    const currentDailyRate = subscription.billingCycle === 'yearly' 
      ? subscription.plan.yearlyPrice / 365
      : subscription.plan.monthlyPrice / 30;
    
    // Calculate new plan daily rate
    const newDailyRate = newBillingCycle === 'yearly'
      ? newPlan.yearlyPrice / 365
      : newPlan.monthlyPrice / 30;

    // Calculate prorated amounts
    const creditForUnusedPeriod = remainingDays * currentDailyRate;
    const chargeForNewPlan = remainingDays * newDailyRate;
    const prorationAmount = chargeForNewPlan - creditForUnusedPeriod;

    return {
      currentPlan: {
        name: subscription.plan.name,
        dailyRate: Math.round(currentDailyRate * 100) / 100,
        unusedAmount: Math.round(creditForUnusedPeriod * 100) / 100
      },
      newPlan: {
        name: newPlan.name,
        dailyRate: Math.round(newDailyRate * 100) / 100,
        chargeAmount: Math.round(chargeForNewPlan * 100) / 100
      },
      proration: {
        amount: Math.round(prorationAmount * 100) / 100,
        isCredit: prorationAmount < 0,
        remainingDays: Math.ceil(remainingDays),
        usedDays: Math.floor(usedDays)
      }
    };
  }

  /**
   * Calculate annual discount percentage for yearly billing
   */
  calculateAnnualDiscount(monthlyPrice, yearlyPrice) {
    if (monthlyPrice <= 0) return 0;
    
    const annualMonthlyEquivalent = monthlyPrice * 12;
    if (yearlyPrice >= annualMonthlyEquivalent) return 0;
    
    const savings = annualMonthlyEquivalent - yearlyPrice;
    return Math.round((savings / annualMonthlyEquivalent) * 100 * 100) / 100;
  }

  /**
   * Get pricing summary for a subscription plan
   */
  async getSubscriptionPlanPricing(planId, customerTier = 'bronze') {
    const plan = await prisma.subscriptionPlan.findUnique({
      where: { id: planId }
    });

    if (!plan) throw new Error('Subscription plan not found');

    const annualDiscount = this.calculateAnnualDiscount(plan.monthlyPrice, plan.yearlyPrice);
    const discountMultiplier = this.getSubscriptionDiscountMultiplier(plan.type);

    return {
      plan: {
        id: plan.id,
        name: plan.name,
        type: plan.type
      },
      pricing: {
        monthly: plan.monthlyPrice,
        yearly: plan.yearlyPrice,
        annualDiscount,
        annualSavings: (plan.monthlyPrice * 12) - plan.yearlyPrice
      },
      features: plan.features,
      limits: {
        quotationLimit: plan.quotationLimit,
        trialDays: plan.trialDays
      },
      discounting: {
        multiplier: discountMultiplier,
        description: `${Math.round(discountMultiplier * 100)}% of standard discount limits`
      }
    };
  }
}

module.exports = new PricingService();