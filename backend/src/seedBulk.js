// Massive bulk data seed — reuses the SAME real service classes as seed.js
// (never raw/faked writes for anything that has business logic: quotation
// creation/submission/approval/rejection/negotiation/confirmation, stock
// reservation, deal-health scanning) so risk scores, approval chains,
// fulfillment splits, and audit-log entries all come out exactly as the live
// API would produce them. Bulk reference data (users/customers/products/
// warehouses/upsell rules/price lists) has no business logic worth routing
// through a service, so those are plain Prisma writes.
require("dotenv").config();
const prisma = require("./config/prisma");
const User = require("./models/User");
const Quotation = require("./models/Quotation");
const QuotationService = require("./modules/quotations/quotation.service");
const ApprovalRoutingService = require("./services/approvalRouting.service");
const FulfillmentSplitService = require("./services/fulfillmentSplit.service");
const PortalNegotiationService = require("./services/portalNegotiation.service");
const DealHealthService = require("./services/dealHealth.service");

const quotationService = new QuotationService();
const approvalRoutingService = new ApprovalRoutingService();
const fulfillmentSplitService = new FulfillmentSplitService();
const portalNegotiationService = new PortalNegotiationService();
const dealHealthService = new DealHealthService();

const CATEGORIES = ["hardware", "services", "cotton", "decor", "touchscreen"];
const TIERS = ["bronze", "silver", "gold", "platinum"];
const TIER_DISCOUNT = { bronze: 0, silver: 5, gold: 10, platinum: 15 };

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function randFloat(min, max, decimals = 2) { return Number((Math.random() * (max - min) + min).toFixed(decimals)); }

async function inChunks(items, size, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    const chunk = items.slice(i, i + size);
    out.push(...(await Promise.all(chunk.map(fn))));
  }
  return out;
}

// Product/Warehouse have no unique business-key column in the schema (only
// email/name-on-a-scoped-model do) — same findOrCreate-by-name pattern
// seed.js already uses, not a real upsert.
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

async function main() {
  console.log("Bulk seeding started...");
  const passwordHash = await User.hashPassword("password123");

  // --- Internal users: 15 managers, 35 reps, 35 finance ---
  const managers = await inChunks(
    Array.from({ length: 15 }, (_, i) => i + 1),
    10,
    (i) => prisma.user.upsert({
      where: { email: `manager${i}@dealflow360.com` },
      update: {},
      create: { name: `Sales Manager ${i}`, email: `manager${i}@dealflow360.com`, passwordHash, role: "sales_manager" },
    })
  );
  const reps = await inChunks(
    Array.from({ length: 35 }, (_, i) => i + 1),
    10,
    (i) => prisma.user.upsert({
      where: { email: `rep${i}@dealflow360.com` },
      update: {},
      create: { name: `Sales Rep ${i}`, email: `rep${i}@dealflow360.com`, passwordHash, role: "sales_rep" },
    })
  );
  const financeUsers = await inChunks(
    Array.from({ length: 35 }, (_, i) => i + 1),
    10,
    (i) => prisma.user.upsert({
      where: { email: `finance${i}@dealflow360.com` },
      update: {},
      create: { name: `Finance Ops ${i}`, email: `finance${i}@dealflow360.com`, passwordHash, role: "finance_ops" },
    })
  );
  console.log(`Users: ${managers.length} managers, ${reps.length} reps, ${financeUsers.length} finance`);

  // --- Customers: 200, tier evenly distributed ---
  const customers = await inChunks(
    Array.from({ length: 200 }, (_, i) => i + 1),
    20,
    (i) => prisma.customer.upsert({
      where: { email: `customer${i}@example.com` },
      update: {},
      create: { name: `Customer Co ${i}`, email: `customer${i}@example.com`, tier: TIERS[i % TIERS.length] },
    })
  );
  console.log(`Customers: ${customers.length}`);

  // --- Products: 300, 60 per category ---
  const productSpecs = [];
  for (const category of CATEGORIES) {
    for (let i = 1; i <= 60; i++) {
      const price = randFloat(20, 2000);
      productSpecs.push({
        name: `${category} product ${i}`,
        category,
        price,
        cost: Number((price * 0.6).toFixed(2)),
        unit: "each",
        taxPercent: pick([0, 5, 8, 12]),
        isActive: true,
      });
    }
  }
  const products = await inChunks(productSpecs, 25, (data) => findOrCreateProduct(data));
  console.log(`Products: ${products.length}`);

  // --- Price lists: silver/gold/platinum percent_off per product ---
  const priceListSpecs = [];
  for (const p of products) {
    for (const tier of ["silver", "gold", "platinum"]) {
      priceListSpecs.push({ productId: p.id, tier, currency: "USD", adjustmentType: "percent_off", adjustmentValue: TIER_DISCOUNT[tier] });
    }
  }
  await inChunks(priceListSpecs, 50, (spec) =>
    prisma.priceList.upsert({
      where: { productId_tier_currency: { productId: spec.productId, tier: spec.tier, currency: spec.currency } },
      update: {},
      create: spec,
    })
  );
  console.log(`Price lists: ${priceListSpecs.length}`);

  // --- Warehouses: 50 ---
  const warehouses = await inChunks(
    Array.from({ length: 50 }, (_, i) => i + 1),
    20,
    (i) => findOrCreateWarehouse({ name: `Warehouse ${i}`, shippingCostWeight: randFloat(1, 6, 1) })
  );
  console.log(`Warehouses: ${warehouses.length}`);

  // --- Stock items: each product stocked in 3 random warehouses ---
  const stockSpecs = [];
  for (const p of products) {
    const whs = [...warehouses].sort(() => Math.random() - 0.5).slice(0, 3);
    for (const wh of whs) {
      stockSpecs.push({ warehouseId: wh.id, productId: p.id, quantityOnHand: randInt(20, 200) });
    }
  }
  await inChunks(stockSpecs, 50, (spec) =>
    prisma.stockItem.upsert({
      where: { warehouseId_productId: { warehouseId: spec.warehouseId, productId: spec.productId } },
      update: { quantityOnHand: spec.quantityOnHand },
      create: spec,
    })
  );
  console.log(`Stock items: ${stockSpecs.length}`);

  // --- Upsell rules: 150 random source/suggested pairs ---
  let upsellCount = 0;
  for (let i = 0; i < 150; i++) {
    const source = pick(products);
    const suggested = pick(products);
    if (source.id === suggested.id) continue;
    const existing = await prisma.upsellRule.findFirst({ where: { sourceProductId: source.id, suggestedProductId: suggested.id } });
    if (existing) continue;
    await prisma.upsellRule.create({
      data: {
        sourceProductId: source.id,
        suggestedProductId: suggested.id,
        coPurchaseWeight: randFloat(1, 10, 1),
        promoted: Math.random() < 0.3,
        minMarginThreshold: randFloat(0, 30, 1),
      },
    });
    upsellCount++;
  }
  console.log(`Upsell rules: ${upsellCount}`);

  // --- Discount config: make sure category ceilings cover all 5 categories ---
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
        { category: "cotton", maxDiscount: 10 },
        { category: "decor", maxDiscount: 10 },
        { category: "touchscreen", maxDiscount: 10 },
      ],
    },
  });
  await prisma.approvalChainRule.upsert({ where: { id: "singleton" }, update: {}, create: { id: "singleton", financeEscalationThreshold: 5 } });

  // --- Quotations: 300, status distribution ---
  const alreadySeeded = (await prisma.quotation.count()) >= 300 + 4; // 4 from original seed.js
  if (alreadySeeded) {
    console.log("300+ quotations already exist — skipping quotation generation (re-run is idempotent).");
  } else {
    const PLAN = [
      { status: "draft", count: 40 },
      { status: "approved_auto", count: 60 },
      { status: "approved_chain", count: 30 },
      { status: "pending_approval", count: 30 },
      { status: "rejected", count: 30 },
      { status: "confirmed", count: 60 },
      { status: "sent", count: 25 },
      { status: "negotiation", count: 25 },
    ];
    let created = 0;
    let fulfilled = 0;

    for (const step of PLAN) {
      for (let n = 0; n < step.count; n++) {
        const customer = pick(customers);
        const rep = pick(reps);
        const manager = pick(managers);
        const finance = pick(financeUsers);
        const repActor = { id: rep.id, role: "sales_rep" };
        const managerActor = { id: manager.id, role: "sales_manager" };
        const financeActor = { id: finance.id, role: "finance_ops" };

        const lineCount = randInt(1, 4);
        const lineProducts = [...products].sort(() => Math.random() - 0.5).slice(0, lineCount);

        try {
          if (step.status === "draft") {
            await quotationService.create({
              customerId: customer.id, repId: rep.id,
              lines: lineProducts.map((p) => ({ productId: p.id, qty: randInt(1, 5), discountPercent: randInt(0, 8) })),
            });
          } else if (step.status === "approved_auto") {
            // Low discount within ceiling -> 0 risk -> auto-approved on submit.
            const q = await quotationService.create({
              customerId: customer.id, repId: rep.id,
              lines: lineProducts.map((p) => ({ productId: p.id, qty: randInt(1, 5), discountPercent: randInt(0, 5) })),
            });
            await quotationService.submit(q.id, repActor);
            if (Math.random() < 0.5) {
              const full = await Quotation.findById(q.id);
              await fulfillmentSplitService.accept(full, repActor);
              fulfilled++;
            }
          } else if (step.status === "approved_chain" || step.status === "pending_approval" || step.status === "rejected") {
            // Medium/high discount -> triggers manager (+finance) approval.
            const highRisk = step.status !== "pending_approval" || Math.random() < 0.5;
            const discount = highRisk ? randInt(25, 35) : randInt(16, 22);
            const q = await quotationService.create({
              customerId: customer.id, repId: rep.id,
              lines: lineProducts.map((p) => ({ productId: p.id, qty: randInt(1, 5), discountPercent: discount })),
            });
            await quotationService.submit(q.id, repActor);

            if (step.status === "pending_approval") continue; // leave sitting in the approval queue

            let pendingReq = await prisma.approvalRequest.findFirst({ where: { quotationId: q.id, status: "pending" } });
            if (step.status === "rejected") {
              if (pendingReq) await approvalRoutingService.reject(pendingReq.id, managerActor, "Discount too aggressive for this account");
              continue;
            }
            // approved_chain: walk the chain to completion (manager, then finance if escalated)
            while (pendingReq) {
              const actor = pendingReq.level === "finance" ? financeActor : managerActor;
              await approvalRoutingService.approve(pendingReq.id, actor);
              pendingReq = await prisma.approvalRequest.findFirst({ where: { quotationId: q.id, status: "pending" } });
            }
          } else if (step.status === "confirmed" || step.status === "sent" || step.status === "negotiation") {
            // Get to approved first (auto, 0 discount), then advance further.
            const q = await quotationService.create({
              customerId: customer.id, repId: rep.id,
              lines: lineProducts.map((p) => ({ productId: p.id, qty: randInt(1, 5), discountPercent: 0 })),
            });
            await quotationService.submit(q.id, repActor);

            if (step.status === "confirmed") {
              await portalNegotiationService.confirm(q.id, customer.id, rep.id);
            } else if (step.status === "sent") {
              await Quotation.updateStatus(q.id, "sent");
            } else if (step.status === "negotiation") {
              const full = await Quotation.findById(q.id);
              const line = full.lines[0];
              await portalNegotiationService.counterDiscount(q.id, customer.id, {
                quotationLineId: line.id,
                discountPercent: randInt(5, 15),
                comment: "Could we get a bit more off if we confirm this week?",
              });
            }
          }
          created++;
        } catch (err) {
          console.error(`  skipped one ${step.status} quotation: ${err.message}`);
        }
      }
      console.log(`  ...${step.status} batch done (running total created: ${created})`);
    }
    console.log(`Quotations created: ${created}, fulfilled: ${fulfilled}`);

    // --- Deal health: backdate a subset of stalled-eligible quotations, then scan ---
    const stalledEligible = await prisma.quotation.findMany({
      where: { status: { in: ["draft", "pending_approval", "sent", "negotiation"] } },
      select: { id: true },
      take: 60,
    });
    for (const q of stalledEligible.slice(0, 40)) {
      const daysAgo = randInt(8, 30);
      await prisma.quotation.update({ where: { id: q.id }, data: { updatedAt: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000) } });
    }
    const scan = await dealHealthService.scanAll();
    console.log(`Deal health alerts created: stalled=${scan.stalled.length}, anomalies=${scan.anomalies.length}`);
  }

  console.log("\nBulk seed complete.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
