const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function seedBillingData() {
  console.log('Seeding billing data...');

  // Create subscription plans
  const plans = [
    {
      id: 'plan_free',
      name: 'Free Plan',
      type: 'free',
      monthlyPrice: 0,
      yearlyPrice: 0,
      quotationLimit: 5,
      features: {
        quotations: 5,
        users: 1,
        support: 'community',
        features: ['Basic quotations', 'Customer portal', 'Email support']
      },
      trialDays: 0,
      isActive: true
    },
    {
      id: 'plan_starter',
      name: 'Starter Plan', 
      type: 'starter',
      monthlyPrice: 29.99,
      yearlyPrice: 299.99, // 2 months free
      quotationLimit: 50,
      features: {
        quotations: 50,
        users: 3,
        support: 'email',
        features: [
          'Advanced quotations',
          'Basic approvals',
          'Discount management',
          'Customer negotiations',
          'Email support',
          'Basic reporting'
        ]
      },
      trialDays: 14,
      isActive: true
    },
    {
      id: 'plan_professional',
      name: 'Professional Plan',
      type: 'professional',
      monthlyPrice: 79.99,
      yearlyPrice: 799.99, // 2 months free
      quotationLimit: 200,
      features: {
        quotations: 200,
        users: 10,
        support: 'priority',
        features: [
          'Unlimited quotations',
          'Multi-level approvals',
          'Advanced discounting',
          'Upsell suggestions',
          'Multi-warehouse fulfillment',
          'Advanced reporting',
          'API access',
          'Priority support'
        ]
      },
      trialDays: 30,
      isActive: true
    },
    {
      id: 'plan_enterprise',
      name: 'Enterprise Plan',
      type: 'enterprise',
      monthlyPrice: 199.99,
      yearlyPrice: 1999.99, // 2 months free
      quotationLimit: null, // Unlimited
      features: {
        quotations: 'unlimited',
        users: 'unlimited',
        support: 'dedicated',
        features: [
          'Everything in Professional',
          'Custom roles & permissions',
          'Advanced deal health monitoring',
          'Custom integrations',
          'Dedicated account manager',
          'Custom SLA',
          'White-label options'
        ]
      },
      trialDays: 30,
      isActive: true
    }
  ];

  for (const plan of plans) {
    await prisma.subscriptionPlan.upsert({
      where: { id: plan.id },
      update: plan,
      create: plan
    });
  }

  // Create discount configs - singleton model with JSON data
  const discountConfig = {
    id: 'singleton',
    tierCeilings: [
      { tier: 'bronze', maxDiscount: 5 },
      { tier: 'silver', maxDiscount: 10 },
      { tier: 'gold', maxDiscount: 15 },
      { tier: 'platinum', maxDiscount: 20 }
    ],
    categoryCeilings: [
      { category: 'hardware', maxDiscount: 15 },
      { category: 'software', maxDiscount: 10 },
      { category: 'services', maxDiscount: 8 }
    ]
  };

  await prisma.discountConfig.upsert({
    where: { id: 'singleton' },
    update: discountConfig,
    create: discountConfig
  });

  // Assign subscription plans to existing customers
  const customers = await prisma.customer.findMany({ take: 5 });
  
  for (let i = 0; i < customers.length && i < plans.length; i++) {
    const customer = customers[i];
    const plan = plans[i];
    
    // Check if customer already has subscription
    const existingSubscription = await prisma.customerSubscription.findUnique({
      where: { customerId: customer.id }
    });
    
    if (!existingSubscription) {
      const now = new Date();
      const periodEnd = new Date(now);
      periodEnd.setMonth(periodEnd.getMonth() + 1);
      
      await prisma.customerSubscription.create({
        data: {
          customerId: customer.id,
          planId: plan.id,
          status: 'active',
          billingCycle: 'monthly',
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          quotationsUsedThisPeriod: Math.floor(Math.random() * (plan.quotationLimit || 10))
        }
      });
      
      console.log(`Created subscription for customer ${customer.name} with plan ${plan.name}`);
    }
  }

  console.log('Billing data seeded successfully!');
}

// Create a sample invoice for testing
async function createSampleInvoice() {
  console.log('Creating sample invoice...');
  
  const subscription = await prisma.customerSubscription.findFirst({
    where: { status: 'active' },
    include: { customer: true, plan: true }
  });
  
  if (!subscription) {
    console.log('No active subscriptions found, skipping invoice creation');
    return;
  }

  const invoiceNumber = `INV-${new Date().getFullYear()}-000001`;
  const dueDate = new Date();
  dueDate.setDate(dueDate.getDate() + 30);

  const invoice = await prisma.invoice.create({
    data: {
      invoiceNumber,
      subscriptionId: subscription.id,
      subtotal: subscription.plan.monthlyPrice,
      tax: 0,
      total: subscription.plan.monthlyPrice,
      currency: 'USD',
      status: 'pending',
      dueDate,
      billingPeriodStart: subscription.currentPeriodStart,
      billingPeriodEnd: subscription.currentPeriodEnd,
      lineItems: {
        create: [
          {
            description: `${subscription.plan.name} - Monthly Subscription`,
            quantity: 1,
            unitPrice: subscription.plan.monthlyPrice,
            amount: subscription.plan.monthlyPrice
          }
        ]
      }
    }
  });

  console.log(`Created sample invoice ${invoiceNumber} for ${subscription.customer.name}`);
}

async function main() {
  try {
    await seedBillingData();
    await createSampleInvoice();
    console.log('✅ Billing seed completed successfully');
  } catch (error) {
    console.error('❌ Error seeding billing data:', error);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main();
}

module.exports = { seedBillingData, createSampleInvoice };