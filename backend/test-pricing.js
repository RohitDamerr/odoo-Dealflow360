require('dotenv').config();
const PricingService = require('./src/services/pricing.service');
const prisma = require('./src/config/prisma');

async function testPricingService() {
  try {
    console.log('🧪 Testing Pricing Service...\n');

    // Get a test customer
    const customer = await prisma.customer.findFirst({
      include: { subscription: { include: { plan: true } } }
    });

    if (!customer) {
      console.log('❌ No customer found for testing');
      return;
    }

    console.log(`📋 Testing with customer: ${customer.name} (${customer.tier})`);

    // Get a test product
    const product = await prisma.product.findFirst();
    if (!product) {
      console.log('❌ No product found for testing');
      return;
    }

    console.log(`📦 Testing with product: ${product.name} ($${product.price})`);

    // Test pricing calculation
    const testLines = [
      {
        productId: product.id,
        quantity: 2,
        requestedDiscount: 15, // 15% discount
        lineType: 'one_time'
      },
      {
        productId: product.id,
        quantity: 1,
        requestedDiscount: 5, // 5% discount
        lineType: 'one_time'
      }
    ];

    console.log('\n💰 Calculating quotation pricing...');
    const pricing = await PricingService.calculateQuotationPricing(customer.id, testLines);

    console.log('\n📊 Pricing Results:');
    console.log(`   Customer Tier: ${pricing.customerTier}`);
    console.log(`   Subscription Plan: ${pricing.subscriptionPlan || 'None'}`);
    console.log(`   Subtotal: $${pricing.subtotal.toFixed(2)}`);
    console.log(`   Total Discount: $${pricing.totalDiscount.toFixed(2)}`);
    console.log(`   Total Amount: $${pricing.totalAmount.toFixed(2)}`);
    console.log(`   Blended Risk Score: ${pricing.blendedRiskScore}`);
    console.log(`   Requires Approval: ${pricing.requiresApproval}`);

    console.log('\n📋 Line Items:');
    pricing.lines.forEach((line, index) => {
      console.log(`   ${index + 1}. ${line.productName}`);
      console.log(`      Quantity: ${line.quantity}`);
      console.log(`      Base Price: $${line.basePrice.toFixed(2)}`);
      console.log(`      Requested Discount: ${line.requestedDiscount}%`);
      console.log(`      Max Allowed: ${line.maxAllowedDiscount}%`);
      console.log(`      Risk Score: ${line.riskScore}`);
      console.log(`      Total: $${line.totalPrice.toFixed(2)}`);
      console.log('');
    });

    // Test subscription plan pricing
    if (customer.subscription) {
      console.log('🔄 Testing subscription plan pricing...');
      const planPricing = await PricingService.getSubscriptionPlanPricing(
        customer.subscription.planId,
        customer.tier
      );
      
      console.log(`   Plan: ${planPricing.plan.name}`);
      console.log(`   Monthly: $${planPricing.pricing.monthly}`);
      console.log(`   Yearly: $${planPricing.pricing.yearly}`);
      console.log(`   Annual Discount: ${planPricing.pricing.annualDiscount}%`);
      console.log(`   Discount Multiplier: ${planPricing.discounting.multiplier}x`);
    }

    console.log('\n✅ Pricing Service test completed successfully!');

  } catch (error) {
    console.error('❌ Pricing test failed:', error.message);
    console.error(error.stack);
  } finally {
    await prisma.$disconnect();
  }
}

testPricingService();