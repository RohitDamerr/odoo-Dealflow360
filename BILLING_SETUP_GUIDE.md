# Quick Setup Guide - Billing & Subscription

## 🚀 Getting Started (5 Minutes)

### Step 1: Install Dependencies

```bash
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install
```

### Step 2: Configure Environment Variables

#### Backend `.env`
Add these lines to `backend/.env`:
```env
# Stripe Configuration (use test keys for development)
STRIPE_SECRET_KEY=sk_test_51xxxxx
STRIPE_PUBLISHABLE_KEY=pk_test_51xxxxx
STRIPE_WEBHOOK_SECRET=whsec_xxxxx

# Optional: Override default trial days
TRIAL_DAYS=14
```

#### Frontend `.env`
Create/update `frontend/.env`:
```env
VITE_STRIPE_PUBLISHABLE_KEY=pk_test_51xxxxx
```

### Step 3: Database Migration (Already Done ✅)

The migration has already been run during implementation. If you need to re-run:

```bash
cd backend
npm run prisma:migrate
```

### Step 4: Seed Subscription Plans (Already Done ✅)

The seed script has already populated the 4 subscription plans. If you need to re-seed:

```bash
cd backend
npm run seed
```

This creates:
- ✅ 4 subscription plans (Free, Starter, Professional, Enterprise)
- ✅ Free subscription for Acme Corp customer

---

## 🧪 Testing the Implementation

### Start the Backend

```bash
cd backend
npm run dev
```

You should see:
```
Initializing billing cron jobs...
✓ Invoice processing cron scheduled (hourly)
✓ Payment retry cron scheduled (daily at 2 AM)
✓ Usage reset cron scheduled (daily at 3 AM)
✓ Downgrade application cron scheduled (daily at 4 AM)
✓ Expired card check cron scheduled (weekly on Monday at 9 AM)
✓ Webhook cleanup cron scheduled (weekly on Sunday at 1 AM)
Billing cron jobs initialized successfully
DealFlow360 API running on port 5000
```

### Start the Frontend

```bash
cd frontend
npm run dev
```

### Login as Customer Portal User

1. Navigate to `http://localhost:5173/login`
2. Login with:
   - **Email**: `portal@acme.example.com`
   - **Password**: `password123`

### Test Billing Features

1. **View Current Subscription**
   - Click "Billing" in sidebar
   - Should see "Free Plan" with 3 quotations/month limit
   - Usage: 0/3 used

2. **Browse Plans**
   - Click "Change Plan"
   - Should see 4 plans: Free, Starter, Professional, Enterprise
   - Toggle Monthly/Yearly to see price changes

3. **Test Quotation Limits**
   - Go to "Products" → Add 3 items to cart → "Request Quote"
   - Repeat 3 times (Free plan limit)
   - 4th attempt should show: "Quotation limit exceeded"
   - Return to Billing → Usage shows 3/3 (red progress bar)

4. **Upgrade Plan** (requires Stripe test card)
   - Go to "Billing" → "Change Plan"
   - Click "Select Plan" on Starter
   - Redirected to Payment Methods page
   - Click "Add Payment Method"
   - Enter Stripe test card:
     - **Card**: `4242 4242 4242 4242`
     - **Expiry**: Any future date (e.g., 12/25)
     - **CVC**: Any 3 digits (e.g., 123)
   - Check "Set as default"
   - Click "Subscribe"
   - Should see success message
   - Return to Billing → Now on "Starter Plan" (20 quotations/month)

5. **View Invoices**
   - Click "View Invoices"
   - Should see generated invoices
   - Filter by status (All, Paid, Pending, Failed)

6. **Manage Payment Methods**
   - Go to Billing → "Manage Payment Methods"
   - Should see added card
   - Test "Set as Default" and "Delete" buttons

---

## 🧾 Testing with Stripe Test Cards

### Successful Payment
```
Card: 4242 4242 4242 4242
Exp: 12/25
CVC: 123
```

### Payment Declined
```
Card: 4000 0000 0000 0002
Exp: 12/25
CVC: 123
```

### Insufficient Funds
```
Card: 4000 0000 0000 9995
Exp: 12/25
CVC: 123
```

### Card Requires Authentication (3D Secure)
```
Card: 4000 0025 0000 3155
Exp: 12/25
CVC: 123
```

More test cards: https://stripe.com/docs/testing

---

## 🔍 API Testing (Optional)

### Using cURL

```bash
# 1. Login to get access token
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"portal@acme.example.com","password":"password123"}'

# Save the accessToken from response

# 2. Get subscription plans
curl http://localhost:5000/api/portal/billing/plans \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"

# 3. Get current subscription
curl http://localhost:5000/api/portal/billing/subscription \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"

# 4. Get invoices
curl http://localhost:5000/api/portal/billing/invoices \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"

# 5. Get payment methods
curl http://localhost:5000/api/portal/billing/payment-methods \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

---

## 📊 Database Inspection

### View Subscription Plans
```bash
cd backend
npx prisma studio
```

Navigate to:
- **SubscriptionPlan** → See 4 plans
- **CustomerSubscription** → See Acme Corp's subscription
- **Customer** → See relation to subscription

---

## 🐛 Troubleshooting

### "Stripe is not configured" Error
**Solution**: Add `STRIPE_SECRET_KEY` to `backend/.env`

### Webhook Signature Verification Failed
**Solution**: 
1. For local testing, you don't need webhooks (payments work without them)
2. To test webhooks locally, use Stripe CLI:
   ```bash
   stripe listen --forward-to localhost:5000/api/billing/webhook/stripe
   ```

### Frontend Shows "Failed to load subscription"
**Cause**: Customer doesn't have a subscription yet
**Solution**: Free subscription should be created automatically by seed script

### Quotation Limit Not Enforced
**Check**: 
1. Does customer have a subscription? 
   ```sql
   SELECT * FROM customer_subscriptions WHERE customerId = 'xxx';
   ```
2. Is subscription active?
3. Check backend logs for errors

### Cron Jobs Not Running
**Check**: Server logs should show initialization messages
**Solution**: Ensure `billing.cron.js` is imported in `server.js`

---

## 🎯 What to Test

### Happy Path ✅
1. ✅ Login as customer portal user
2. ✅ View current subscription (Free)
3. ✅ Browse available plans
4. ✅ Add payment method
5. ✅ Upgrade to Starter plan
6. ✅ Create quotations within limit
7. ✅ View invoices
8. ✅ Downgrade plan (scheduled)
9. ✅ Cancel subscription

### Edge Cases ⚠️
1. ⚠️ Create quotation when at limit → Should block
2. ⚠️ Upgrade without payment method → Should redirect
3. ⚠️ Payment failure → Should schedule retry
4. ⚠️ Delete default payment method → Should block if has active subscription
5. ⚠️ Webhook duplicate → Should ignore (idempotency)

### Security 🔒
1. 🔒 Access billing as non-customer user → Should deny
2. 🔒 Access another customer's invoice → Should deny
3. 🔒 Invalid Stripe token → Should reject
4. 🔒 Tampered webhook signature → Should reject

---

## 📱 User Flow Examples

### New Customer Onboarding
1. Customer registers → Gets Free plan automatically
2. Customer explores products
3. Customer reaches 3 quotation limit
4. Customer clicks "Upgrade"
5. Customer selects Starter plan
6. Customer adds payment method
7. Customer starts 14-day trial
8. After trial, automatic charge

### Existing Customer Upgrade
1. Customer on Starter (20 quotes)
2. Customer needs more, clicks "Change Plan"
3. Customer selects Professional (unlimited)
4. System shows proration calculation
5. Customer confirms upgrade
6. Immediate charge with credit
7. Usage counter resets
8. Unlimited quotations available

### Payment Failure Recovery
1. Monthly renewal date arrives
2. Payment fails (expired card)
3. Customer gets notification (implement email)
4. Subscription status → "Past Due"
5. System retries after 3 days (automatic)
6. If fails again, retry after 5 days
7. If fails again, retry after 7 days
8. If all retries fail → Cancel subscription
9. Customer can manually retry from invoices page

---

## 🎨 UI Theme Verification

The implementation uses the requested color scheme:

- **Background**: Beige (`#f7f5f0`)
- **Primary Color**: Olive Green (`#283b2b`)
- **Buttons**: Golden (`#c59b4b`)

Check that all billing pages follow this theme.

---

## ✅ Success Indicators

You'll know everything is working when:

1. ✅ Backend starts without errors
2. ✅ Cron jobs initialize successfully
3. ✅ Billing link appears in customer portal navigation
4. ✅ Subscription dashboard loads showing Free plan
5. ✅ 4 plans displayed on plan selection page
6. ✅ Payment method form loads with Stripe Elements
7. ✅ Quotation limit enforcement blocks 4th creation attempt
8. ✅ Usage progress bar updates after each quotation
9. ✅ Invoices list shows generated invoices
10. ✅ Plan upgrade completes successfully

---

## 📞 Need Help?

### Common Commands

```bash
# Reset database (WARNING: Deletes all data)
cd backend
npx prisma migrate reset

# View database in browser
npx prisma studio

# Generate Prisma client (after schema changes)
npx prisma generate

# Check backend logs
npm run dev

# Run seed script
npm run seed
```

### Check Implementation
- Read `BILLING_IMPLEMENTATION.md` for complete technical details
- All files are documented with inline comments
- Follow the exact flow described above

---

## 🚀 Ready to Deploy?

Before deploying to production:

1. ✅ Replace test Stripe keys with live keys
2. ✅ Configure production webhook URL in Stripe
3. ✅ Test payment retry flow
4. ✅ Test webhook handling
5. ✅ Set up monitoring/alerts
6. ✅ Test all edge cases
7. ✅ Backup database
8. ✅ Configure email notifications (not yet implemented)

---

**Happy Testing! 🎉**

If you encounter any issues, check:
1. Backend console logs
2. Browser console (F12)
3. Network tab for API errors
4. Database records in Prisma Studio
