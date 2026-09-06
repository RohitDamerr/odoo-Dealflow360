const asyncHandler = require("../../../utils/asyncHandler");
const subscriptionService = require("../../../services/subscription.service");
const prisma = require("../../../config/prisma");

class AdminBillingController {
  /**
   * GET /api/admin/billing/plans - List all subscription plans (including inactive)
   */
  getPlans = asyncHandler(async (req, res) => {
    const plans = await prisma.subscriptionPlan.findMany({
      orderBy: { monthlyPrice: 'asc' },
      include: {
        _count: {
          select: { customerSubscriptions: true }
        }
      }
    });
    
    res.json({ success: true, data: plans });
  });

  /**
   * POST /api/admin/billing/plans - Create new subscription plan
   */
  createPlan = asyncHandler(async (req, res) => {
    const {
      name,
      type,
      monthlyPrice,
      yearlyPrice,
      quotationLimit,
      features,
      trialDays,
      isActive
    } = req.body;

    const plan = await prisma.subscriptionPlan.create({
      data: {
        name,
        type,
        monthlyPrice: monthlyPrice || 0,
        yearlyPrice: yearlyPrice || 0,
        quotationLimit,
        features: features || {},
        trialDays: trialDays || 0,
        isActive: isActive !== false
      }
    });

    res.status(201).json({ 
      success: true, 
      message: "Subscription plan created successfully",
      data: plan 
    });
  });

  /**
   * PUT /api/admin/billing/plans/:id - Update subscription plan
   */
  updatePlan = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const {
      name,
      monthlyPrice,
      yearlyPrice,
      quotationLimit,
      features,
      trialDays,
      isActive
    } = req.body;

    const plan = await prisma.subscriptionPlan.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(monthlyPrice !== undefined && { monthlyPrice }),
        ...(yearlyPrice !== undefined && { yearlyPrice }),
        ...(quotationLimit !== undefined && { quotationLimit }),
        ...(features && { features }),
        ...(trialDays !== undefined && { trialDays }),
        ...(isActive !== undefined && { isActive })
      }
    });

    res.json({ 
      success: true, 
      message: "Subscription plan updated successfully",
      data: plan 
    });
  });

  /**
   * DELETE /api/admin/billing/plans/:id - Deactivate subscription plan
   */
  deactivatePlan = asyncHandler(async (req, res) => {
    const { id } = req.params;

    // Check if plan has active subscriptions
    const activeSubscriptions = await prisma.customerSubscription.count({
      where: { 
        planId: id, 
        status: { in: ['active', 'trialing'] }
      }
    });

    if (activeSubscriptions > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot deactivate plan with ${activeSubscriptions} active subscriptions`
      });
    }

    const plan = await prisma.subscriptionPlan.update({
      where: { id },
      data: { isActive: false }
    });

    res.json({ 
      success: true, 
      message: "Subscription plan deactivated successfully",
      data: plan 
    });
  });

  /**
   * GET /api/admin/billing/subscriptions - List all customer subscriptions with filters
   */
  getSubscriptions = asyncHandler(async (req, res) => {
    const { 
      status, 
      planType, 
      page = 1, 
      limit = 20,
      customerId,
      overdue 
    } = req.validatedQuery || req.query;

    const skip = (page - 1) * limit;
    const where = {};

    if (status) where.status = status;
    if (customerId) where.customerId = customerId;
    if (planType) where.plan = { type: planType };

    // Filter overdue subscriptions
    if (overdue === 'true') {
      where.status = 'past_due';
    }

    const [subscriptions, total] = await Promise.all([
      prisma.customerSubscription.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, email: true, tier: true } },
          plan: true,
          _count: { select: { invoices: true } }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: parseInt(limit)
      }),
      prisma.customerSubscription.count({ where })
    ]);

    res.json({
      success: true,
      data: {
        subscriptions,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / limit)
        }
      }
    });
  });

  /**
   * GET /api/admin/billing/dashboard - Billing dashboard metrics
   */
  getDashboard = asyncHandler(async (req, res) => {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0);

    // Monthly Recurring Revenue (MRR)
    const activeSubscriptions = await prisma.customerSubscription.findMany({
      where: { status: { in: ['active', 'trialing'] } },
      include: { plan: true }
    });

    let currentMRR = 0;
    activeSubscriptions.forEach(sub => {
      const monthlyRevenue = sub.billingCycle === 'yearly' 
        ? sub.plan.yearlyPrice / 12 
        : sub.plan.monthlyPrice;
      currentMRR += monthlyRevenue;
    });

    // New subscriptions this month
    const newSubscriptionsCount = await prisma.customerSubscription.count({
      where: {
        createdAt: { gte: startOfMonth },
        status: { in: ['active', 'trialing'] }
      }
    });

    // Canceled subscriptions this month
    const canceledSubscriptionsCount = await prisma.customerSubscription.count({
      where: {
        status: 'canceled',
        updatedAt: { gte: startOfMonth }
      }
    });

    // Revenue this month
    const monthlyRevenue = await prisma.payment.aggregate({
      where: {
        status: 'succeeded',
        createdAt: { gte: startOfMonth }
      },
      _sum: { amount: true }
    });

    // Failed payments this month
    const failedPayments = await prisma.payment.count({
      where: {
        status: 'failed',
        createdAt: { gte: startOfMonth }
      }
    });

    // Overdue invoices
    const overdueInvoices = await prisma.invoice.count({
      where: {
        status: 'pending',
        dueDate: { lt: now }
      }
    });

    // Plan distribution
    const planDistribution = await prisma.customerSubscription.groupBy({
      by: ['planId'],
      where: { status: { in: ['active', 'trialing'] } },
      _count: { planId: true },
      orderBy: { _count: { planId: 'desc' } }
    });

    const planDetails = await prisma.subscriptionPlan.findMany({
      where: { id: { in: planDistribution.map(p => p.planId) } }
    });

    const planStats = planDistribution.map(stat => {
      const plan = planDetails.find(p => p.id === stat.planId);
      return {
        planName: plan?.name || 'Unknown',
        planType: plan?.type || 'unknown',
        count: stat._count.planId
      };
    });

    res.json({
      success: true,
      data: {
        mrr: Math.round(currentMRR * 100) / 100,
        arr: Math.round(currentMRR * 12 * 100) / 100,
        newSubscriptions: newSubscriptionsCount,
        canceledSubscriptions: canceledSubscriptionsCount,
        monthlyRevenue: monthlyRevenue._sum.amount || 0,
        failedPayments,
        overdueInvoices,
        planDistribution: planStats,
        churnRate: activeSubscriptions.length > 0 
          ? Math.round((canceledSubscriptionsCount / activeSubscriptions.length) * 100 * 100) / 100 
          : 0
      }
    });
  });

  /**
   * POST /api/admin/billing/subscriptions/:id/cancel - Cancel customer subscription
   */
  cancelSubscription = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { reason } = req.body;

    const subscription = await subscriptionService.cancelSubscription(id, reason);

    res.json({
      success: true,
      message: "Subscription canceled successfully",
      data: subscription
    });
  });

  /**
   * GET /api/admin/billing/invoices - List all invoices with filters
   */
  getInvoices = asyncHandler(async (req, res) => {
    const { 
      status, 
      customerId,
      page = 1, 
      limit = 20,
      startDate,
      endDate,
      overdue
    } = req.validatedQuery || req.query;

    const skip = (page - 1) * limit;
    const where = {};

    if (status) where.status = status;
    if (customerId) where.subscription = { customerId };
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }
    if (overdue === 'true') {
      where.status = 'pending';
      where.dueDate = { lt: new Date() };
    }

    const [invoices, total] = await Promise.all([
      prisma.invoice.findMany({
        where,
        include: {
          subscription: {
            include: {
              customer: { select: { id: true, name: true, email: true } },
              plan: { select: { name: true, type: true } }
            }
          },
          payments: true
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: parseInt(limit)
      }),
      prisma.invoice.count({ where })
    ]);

    res.json({
      success: true,
      data: {
        invoices,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / limit)
        }
      }
    });
  });
}

module.exports = AdminBillingController;