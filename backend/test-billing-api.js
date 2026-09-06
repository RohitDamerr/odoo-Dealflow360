require('dotenv').config();
const axios = require('axios');
const jwt = require('jsonwebtoken');

// Create a test admin token
const adminToken = jwt.sign(
  { 
    id: 'test-admin-id', 
    role: 'admin',
    customerId: null
  },
  process.env.JWT_SECRET,
  { expiresIn: '1h' }
);

const baseURL = 'http://localhost:5000/api';

async function testBillingAPI() {
  const headers = {
    'Authorization': `Bearer ${adminToken}`,
    'Content-Type': 'application/json'
  };

  try {
    console.log('🧪 Testing Admin Billing API endpoints...\n');

    // Test 1: Get Billing Dashboard
    console.log('1. Testing GET /admin/billing/dashboard');
    try {
      const dashboardResponse = await axios.get(`${baseURL}/admin/billing/dashboard`, { headers });
      console.log('✅ Dashboard API working');
      console.log(`   MRR: $${dashboardResponse.data.data.mrr}`);
      console.log(`   ARR: $${dashboardResponse.data.data.arr}`);
      console.log(`   New Subscriptions: ${dashboardResponse.data.data.newSubscriptions}`);
    } catch (error) {
      console.log('❌ Dashboard API failed:', error.response?.status, error.response?.data?.message);
    }

    // Test 2: Get Subscription Plans
    console.log('\n2. Testing GET /admin/billing/plans');
    try {
      const plansResponse = await axios.get(`${baseURL}/admin/billing/plans`, { headers });
      console.log('✅ Plans API working');
      console.log(`   Found ${plansResponse.data.data.length} plans`);
      plansResponse.data.data.forEach(plan => {
        console.log(`   - ${plan.name}: $${plan.monthlyPrice}/month`);
      });
    } catch (error) {
      console.log('❌ Plans API failed:', error.response?.status, error.response?.data?.message);
    }

    // Test 3: Get Subscriptions
    console.log('\n3. Testing GET /admin/billing/subscriptions');
    try {
      const subscriptionsResponse = await axios.get(`${baseURL}/admin/billing/subscriptions`, { headers });
      console.log('✅ Subscriptions API working');
      console.log(`   Found ${subscriptionsResponse.data.data.subscriptions.length} subscriptions`);
    } catch (error) {
      console.log('❌ Subscriptions API failed:', error.response?.status, error.response?.data?.message);
    }

    // Test 4: Get Invoices  
    console.log('\n4. Testing GET /admin/billing/invoices');
    try {
      const invoicesResponse = await axios.get(`${baseURL}/admin/billing/invoices`, { headers });
      console.log('✅ Invoices API working');
      console.log(`   Found ${invoicesResponse.data.data.invoices.length} invoices`);
    } catch (error) {
      console.log('❌ Invoices API failed:', error.response?.status, error.response?.data?.message);
    }

    console.log('\n🎉 Admin Billing API testing completed!');

  } catch (error) {
    console.error('💥 Unexpected error:', error.message);
  }
}

// Run the tests
testBillingAPI();