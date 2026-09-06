// Seeds enough data to exercise every module end to end without manually
// creating everything via curl first — all 5 roles, catalog, pricing,
// warehouses/stock, and a spread of quotations at different lifecycle stages
// (draft / pending manager / pending finance / approved+fulfilled+negotiated).
// Idempotent (re-runnable) — looks records up by their natural business key
// (email/name), never by a hand-picked id (real ids are Prisma's cuid()
// format, which every request validator checks against).
//
// The quotation/approval/fulfillment/negotiation flow is created by calling
// the REAL service classes (not raw prisma writes) — that's the only way the
// blended risk score, approval routing, stock reservation, and audit log
// trail all come out correct and consistent with what the live API would do.
require("dotenv").config();
const prisma = require("./config/prisma");
const User = require("./models/User");
const Quotation = require("./models/Quotation");
const QuotationService = require("./modules/quotations/quotation.service");
const ApprovalRoutingService = require("./services/approvalRouting.service");
const FulfillmentSplitService = require("./services/fulfillmentSplit.service");
const PortalNegotiationService = require("./services/portalNegotiation.service");

const quotationService = new QuotationService();
const approvalRoutingService = new ApprovalRoutingService();
const fulfillmentSplitService = new FulfillmentSplitService();
const portalNegotiationService = new PortalNegotiationService();

async function findOrCreateProduct(data) {
  const existing = await prisma.product.findFirst({ where: { name: data.name } });
  if (existing) return existing;
  return prisma.product.create({ data });
}

async function findOrCreateWarehouse(data) {
  const existing = await prisma.warehouse.findFirst({ where: { name: data.name } });
  if (existing) return existing;
  return prisma.warehouse.create({ data });
}

async function findOrCreateVariant({ productId, attribute, value, extraPrice }) {
  const existing = await prisma.productVariant.findFirst({ where: { productId, attribute, value } });
  if (existing) return existing;
  return prisma.productVariant.create({ data: { productId, attribute, value, extraPrice } });
}

async function main() {
  console.log("Seeding...");
  const passwordHash = await User.hashPassword("password123");

  // --- Users: all 5 roles ---
  const [, rep, manager, finance] = await Promise.all([
    // "Admin User", not bare "Admin" — the profile menu shows Username AND
    // Role as separate rows (ProfileMenu.jsx); naming the account exactly
    // "Admin" made those two rows read as a literal duplicate ("Admin" /
    // "Admin"), which is just this seed row's name choice, not a UI bug.
    prisma.user.upsert({ where: { email: "admin@dealflow360.com" }, update: {}, create: { name: "Admin User", email: "admin@dealflow360.com", passwordHash, role: "admin" } }),
    prisma.user.upsert({ where: { email: "rep@dealflow360.com" }, update: {}, create: { name: "Sales Rep", email: "rep@dealflow360.com", passwordHash, role: "sales_rep" } }),
    prisma.user.upsert({ where: { email: "manager@dealflow360.com" }, update: {}, create: { name: "Sales Manager", email: "manager@dealflow360.com", passwordHash, role: "sales_manager" } }),
    prisma.user.upsert({ where: { email: "finance@dealflow360.com" }, update: {}, create: { name: "Finance Ops", email: "finance@dealflow360.com", passwordHash, role: "finance_ops" } }),
  ]);

  await prisma.discountConfig.upsert({
    where: { id: "singleton" },
    update: {},
    create: {
      id: "singleton",
      tierCeilings: [
        { tier: "bronze", maxDiscount: 10 },
        { tier: "silver", maxDiscount: 20 },
        { tier: "gold", maxDiscount: 30 },
        { tier: "platinum", maxDiscount: 40 },
      ],
      categoryCeilings: [
        { category: "hardware", maxDiscount: 15 },
        { category: "services", maxDiscount: 10 },
      ],
    },
  });
  await prisma.approvalChainRule.upsert({ where: { id: "singleton" }, update: {}, create: { id: "singleton", financeEscalationThreshold: 5 } });

  // --- Subscription Plans (Customer billing) ---
  const freePlan = await prisma.subscriptionPlan.upsert({
    where: { name: "Free" },
    update: {},
    create: {
      name: "Free",
      type: "free",
      monthlyPrice: 0,
      yearlyPrice: 0,
      quotationLimit: 3,
      features: ["3 quotations per month", "Basic support", "Email notifications"],
      trialDays: 0,
      isActive: true
    }
  });

  await prisma.subscriptionPlan.upsert({
    where: { name: "Starter" },
    update: {},
    create: {
      name: "Starter",
      type: "starter",
      monthlyPrice: 49,
      yearlyPrice: 490,
      quotationLimit: 20,
      features: ["20 quotations per month", "Priority support", "Email & SMS notifications", "Basic analytics"],
      trialDays: 14,
      isActive: true
    }
  });

  await prisma.subscriptionPlan.upsert({
    where: { name: "Professional" },
    update: {},
    create: {
      name: "Professional",
      type: "professional",
      monthlyPrice: 149,
      yearlyPrice: 1490,
      quotationLimit: null, // unlimited
      features: ["Unlimited quotations", "24/7 premium support", "All notifications", "Advanced analytics", "Custom branding"],
      trialDays: 14,
      isActive: true
    }
  });

  await prisma.subscriptionPlan.upsert({
    where: { name: "Enterprise" },
    update: {},
    create: {
      name: "Enterprise",
      type: "enterprise",
      monthlyPrice: 499,
      yearlyPrice: 4990,
      quotationLimit: null, // unlimited
      features: ["Unlimited quotations", "Dedicated account manager", "Custom integrations", "SLA guarantees", "White-label solution", "API access"],
      trialDays: 30,
      isActive: true
    }
  });

  console.log("✓ Subscription plans seeded (Free, Starter, Professional, Enterprise)");

  const customer = await prisma.customer.upsert({ where: { email: "acme@example.com" }, update: {}, create: { name: "Acme Corp", email: "acme@example.com", tier: "gold" } });

  // Create free subscription for the seeded customer
  const existingSubscription = await prisma.customerSubscription.findUnique({ where: { customerId: customer.id } });
  if (!existingSubscription) {
    const now = new Date();
    const periodEnd = new Date(now);
    periodEnd.setMonth(periodEnd.getMonth() + 1);

    await prisma.customerSubscription.create({
      data: {
        customerId: customer.id,
        planId: freePlan.id,
        status: 'active',
        billingCycle: 'monthly',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        quotationsUsedThisPeriod: 0
      }
    });

    console.log(`✓ Free subscription created for ${customer.name}`);
  }

  // customer_portal signs up exactly like every other role now (real
  // password) — see auth.service.js's signup(). Seeded directly here with
  // customerId already known, same end state that flow produces.
  const portalUser = await prisma.user.upsert({
    where: { email: "portal@acme.example.com" },
    update: {},
    create: { name: "Acme Portal User", email: "portal@acme.example.com", passwordHash, role: "customer_portal", customerId: customer.id },
  });

  const laptop = await findOrCreateProduct({ name: "Laptop Pro 14", category: "hardware", price: 1200, cost: 800, unit: "each" });
  const setup = await findOrCreateProduct({ name: "Onsite Setup Service", category: "services", price: 450, cost: 200, unit: "each" });
  const mouse = await findOrCreateProduct({ name: "Wireless Mouse", category: "hardware", price: 25, cost: 10, unit: "each" });

  await findOrCreateVariant({ productId: laptop.id, attribute: "Color", value: "Black", extraPrice: 0 });
  await findOrCreateVariant({ productId: laptop.id, attribute: "Color", value: "Blue", extraPrice: 30 });

  await prisma.priceList.upsert({
    where: { productId_tier_currency: { productId: laptop.id, tier: "gold", currency: "USD" } },
    update: {},
    create: { productId: laptop.id, tier: "gold", currency: "USD", adjustmentType: "percent_off", adjustmentValue: 10 },
  });

  const existingRule = await prisma.upsellRule.findFirst({ where: { sourceProductId: laptop.id, suggestedProductId: mouse.id } });
  if (!existingRule) {
    await prisma.upsellRule.create({ data: { sourceProductId: laptop.id, suggestedProductId: mouse.id, coPurchaseWeight: 5, promoted: true, minMarginThreshold: 20 } });
  }

  const mainWh = await findOrCreateWarehouse({ name: "Main Warehouse", shippingCostWeight: 2 });
  const eastWh = await findOrCreateWarehouse({ name: "East Depot", shippingCostWeight: 5 });

  await prisma.stockItem.upsert({
    where: { warehouseId_productId: { warehouseId: mainWh.id, productId: laptop.id } },
    update: { quantityOnHand: 40 },
    create: { warehouseId: mainWh.id, productId: laptop.id, quantityOnHand: 40 },
  });
  await prisma.stockItem.upsert({
    where: { warehouseId_productId: { warehouseId: eastWh.id, productId: laptop.id } },
    update: { quantityOnHand: 10 },
    create: { warehouseId: eastWh.id, productId: laptop.id, quantityOnHand: 10 },
  });
  await prisma.stockItem.upsert({
    where: { warehouseId_productId: { warehouseId: mainWh.id, productId: mouse.id } },
    update: { quantityOnHand: 100 },
    create: { warehouseId: mainWh.id, productId: mouse.id, quantityOnHand: 100 },
  });

  // --- Quotations, at 4 different lifecycle stages — built through the real
  // services so risk-score/approval-routing/stock-reservation/audit-log all
  // come out exactly as they would from a live API call. Skipped on re-run
  // (idempotent) once any quotation exists for this customer.
  const repActor = { id: rep.id, role: "sales_rep" };
  const managerActor = { id: manager.id, role: "sales_manager" };
  const financeActor = { id: finance.id, role: "finance_ops" };

  const alreadySeeded = (await prisma.quotation.count({ where: { customerId: customer.id } })) > 0;

  if (!alreadySeeded) {
    // Q1 — draft, untouched. Use to test "submit" manually from the UI.
    await quotationService.create({
      customerId: customer.id,
      repId: rep.id,
      lines: [{ productId: mouse.id, qty: 3, discountPercent: 0 }],
    });

    // Q2 — 20% off hardware (gold ceiling 15%) -> overage 5 -> blended score
    // 5 -> manager-only, threshold is exactly 5. Left pending — test the
    // Approvals page as sales_manager.
    const q2 = await quotationService.create({
      customerId: customer.id,
      repId: rep.id,
      lines: [
        { productId: laptop.id, qty: 1, discountPercent: 20 },
        { productId: mouse.id, qty: 1, discountPercent: 0 },
      ],
    });
    await quotationService.submit(q2.id, repActor);

    // Q3 — 30% off hardware -> overage 15 -> above threshold -> manager+finance.
    // Approve the manager step here so it's sitting at finance-pending —
    // test the Approvals page as finance_ops.
    const q3 = await quotationService.create({
      customerId: customer.id,
      repId: rep.id,
      lines: [{ productId: laptop.id, qty: 2, discountPercent: 30 }],
    });
    await quotationService.submit(q3.id, repActor);
    const q3ManagerRequest = await prisma.approvalRequest.findFirst({ where: { quotationId: q3.id, status: "pending" } });
    await approvalRoutingService.approve(q3ManagerRequest.id, managerActor);

    // Q4 — 5% off hardware, under ceiling -> 0 overage -> auto-approved on
    // submit, no approval chain needed at all. Carried all the way through
    // fulfillment + a portal negotiation exchange, so there's real data to
    // look at on the Fulfillment and Portal pages too.
    const q4 = await quotationService.create({
      customerId: customer.id,
      repId: rep.id,
      lines: [
        { productId: laptop.id, qty: 1, discountPercent: 5 },
        { productId: mouse.id, qty: 2, discountPercent: 0 },
      ],
    });
    await quotationService.submit(q4.id, repActor);

    const q4Approved = await Quotation.findById(q4.id);
    await fulfillmentSplitService.accept(q4Approved, repActor);

    const mouseLine = q4Approved.lines.find((l) => l.productId === mouse.id);
    await portalNegotiationService.comment(q4.id, customer.id, { comment: "Can you confirm the delivery timeline for this order?" });
    await portalNegotiationService.counterDiscount(q4.id, customer.id, {
      quotationLineId: mouseLine.id,
      discountPercent: 10,
      comment: "Any chance of a bit more off the mouse if we confirm today?",
    });

    // A deal-health alert needs real elapsed time to surface via a scan
    // (nothing seeded is actually stalled yet) — inserted directly so the
    // Deal Health page has something to show without waiting days.
    await prisma.dealHealthAlert.create({
      data: { quotationId: q2.id, type: "stalled_deal", detail: "Idle for 9 days", status: "open" },
    });

    console.log("Quotations seeded: Q1 draft, Q2 pending (manager), Q3 pending (finance), Q4 approved+fulfilled+negotiated");
  } else {
    console.log("Quotations already seeded for Acme Corp — skipped (re-run is idempotent).");
  }

  console.log("\nSeed complete. Login with (password: password123):");
  console.log("  admin@dealflow360.com       (admin)");
  console.log("  rep@dealflow360.com         (sales_rep)");
  console.log("  manager@dealflow360.com     (sales_manager)");
  console.log("  finance@dealflow360.com     (finance_ops)");
  console.log("  portal@acme.example.com     (customer_portal)");
  console.log(`\nCustomer: Acme Corp (${customer.id})`);
  console.log(`Products: Laptop Pro 14 (${laptop.id}), Onsite Setup Service (${setup.id}), Wireless Mouse (${mouse.id})`);
  console.log(`Warehouses: Main Warehouse (${mainWh.id}), East Depot (${eastWh.id})`);
  console.log(`Portal user's customerId: ${portalUser.customerId}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
