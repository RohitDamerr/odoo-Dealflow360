const prisma = require('../config/prisma');
const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

class InvoiceService {
  /**
   * Generate invoice for subscription billing period
   */
  async generateSubscriptionInvoice(subscriptionId) {
    const subscription = await prisma.customerSubscription.findUnique({
      where: { id: subscriptionId },
      include: {
        customer: true,
        plan: true
      }
    });

    if (!subscription) throw new Error('Subscription not found');

    // Check if invoice already exists for current period
    const existingInvoice = await prisma.invoice.findFirst({
      where: {
        subscriptionId,
        periodStart: subscription.currentPeriodStart,
        periodEnd: subscription.currentPeriodEnd
      }
    });

    if (existingInvoice) {
      return existingInvoice;
    }

    const invoiceNumber = await this.generateInvoiceNumber();
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 30); // 30 days payment terms

    // Calculate subscription amount
    const subscriptionAmount = subscription.billingCycle === 'yearly' 
      ? subscription.plan.yearlyPrice 
      : subscription.plan.monthlyPrice;

    // Calculate usage-based charges if applicable
    const usageCharges = await this.calculateUsageCharges(subscription);

    const subtotal = subscriptionAmount + usageCharges.amount;
    const taxRate = 0; // TODO: Implement tax calculation
    const taxAmount = (subtotal * taxRate) / 100;
    const total = subtotal + taxAmount;

    const invoice = await prisma.invoice.create({
      data: {
        invoiceNumber,
        subscriptionId,
        amount: total,
        taxAmount,
        currency: 'USD', // TODO: Multi-currency support
        status: 'pending',
        dueDate,
        periodStart: subscription.currentPeriodStart,
        periodEnd: subscription.currentPeriodEnd,
        lineItems: {
          create: [
            {
              description: `${subscription.plan.name} - ${subscription.billingCycle} subscription`,
              quantity: 1,
              unitPrice: subscriptionAmount,
              amount: subscriptionAmount,
              periodStart: subscription.currentPeriodStart,
              periodEnd: subscription.currentPeriodEnd
            },
            ...(usageCharges.amount > 0 ? [{
              description: `Usage charges - ${usageCharges.description}`,
              quantity: usageCharges.quantity,
              unitPrice: usageCharges.unitPrice,
              amount: usageCharges.amount,
              periodStart: subscription.currentPeriodStart,
              periodEnd: subscription.currentPeriodEnd
            }] : [])
          ]
        }
      },
      include: {
        lineItems: true,
        subscription: {
          include: { customer: true, plan: true }
        }
      }
    });

    return invoice;
  }

  /**
   * Generate invoice for one-time quotation
   */
  async generateQuotationInvoice(quotationId) {
    const quotation = await prisma.quotation.findUnique({
      where: { id: quotationId },
      include: {
        customer: true,
        lines: {
          include: { product: true }
        }
      }
    });

    if (!quotation) throw new Error('Quotation not found');
    if (quotation.status !== 'confirmed') throw new Error('Quotation not confirmed');

    // Check if invoice already exists
    const existingInvoice = await prisma.invoice.findFirst({
      where: { quotationId }
    });

    if (existingInvoice) {
      return existingInvoice;
    }

    const invoiceNumber = await this.generateInvoiceNumber();
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 30);

    // Calculate totals from quotation lines
    let subtotal = 0;
    const lineItems = [];

    for (const line of quotation.lines) {
      if (line.lineType === 'one_time') {
        const lineTotal = line.finalPrice * line.quantity;
        subtotal += lineTotal;
        
        lineItems.push({
          description: `${line.product.name} x${line.quantity}`,
          quantity: line.quantity,
          unitPrice: line.finalPrice,
          amount: lineTotal
        });
      }
    }

    const taxRate = 0; // TODO: Implement tax calculation
    const taxAmount = (subtotal * taxRate) / 100;
    const total = subtotal + taxAmount;

    const invoice = await prisma.invoice.create({
      data: {
        invoiceNumber,
        quotationId,
        amount: total,
        taxAmount,
        currency: 'USD',
        status: 'pending',
        dueDate,
        lineItems: {
          create: lineItems
        }
      },
      include: {
        lineItems: true,
        quotation: {
          include: { customer: true }
        }
      }
    });

    return invoice;
  }

  /**
   * Calculate usage-based charges for subscription
   */
  async calculateUsageCharges(subscription) {
    // Base implementation - can be extended for different usage metrics
    const quotationsUsed = subscription.quotationsUsedThisPeriod;
    const quotationLimit = subscription.plan.quotationLimit;

    if (!quotationLimit || quotationsUsed <= quotationLimit) {
      return { amount: 0, quantity: 0, unitPrice: 0, description: 'No overage' };
    }

    // Calculate overage charges
    const overageQuotations = quotationsUsed - quotationLimit;
    const overageRate = this.getOverageRate(subscription.plan.type);
    const overageAmount = overageQuotations * overageRate;

    return {
      amount: overageAmount,
      quantity: overageQuotations,
      unitPrice: overageRate,
      description: `${overageQuotations} quotation(s) over limit of ${quotationLimit}`
    };
  }

  /**
   * Get overage rate by plan type
   */
  getOverageRate(planType) {
    const rates = {
      starter: 5.00,      // $5 per extra quotation
      professional: 3.00, // $3 per extra quotation
      enterprise: 2.00     // $2 per extra quotation
    };
    
    return rates[planType] || 5.00;
  }

  /**
   * Generate unique invoice number
   */
  async generateInvoiceNumber() {
    const year = new Date().getFullYear();
    const prefix = `INV-${year}-`;
    
    // Get the last invoice number for this year
    const lastInvoice = await prisma.invoice.findFirst({
      where: {
        invoiceNumber: {
          startsWith: prefix
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    let nextNumber = 1;
    if (lastInvoice) {
      const lastNumber = parseInt(lastInvoice.invoiceNumber.split('-')[2]);
      nextNumber = lastNumber + 1;
    }

    return `${prefix}${nextNumber.toString().padStart(6, '0')}`;
  }

  /**
   * Process invoice payment
   */
  async processPayment(invoiceId, paymentIntentId, amount, paymentMethodId) {
    return prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({
        where: { id: invoiceId },
        include: { subscription: true }
      });

      if (!invoice) throw new Error('Invoice not found');
      if (invoice.status === 'paid') throw new Error('Invoice already paid');

      // Create payment record
      const payment = await tx.payment.create({
        data: {
          invoiceId,
          amount,
          currency: invoice.currency,
          status: 'succeeded',
          stripePaymentIntentId: paymentIntentId,
          paymentMethodId,
          processedAt: new Date()
        }
      });

      // Update invoice status
      await tx.invoice.update({
        where: { id: invoiceId },
        data: { 
          status: 'paid',
          paidAt: new Date()
        }
      });

      // Update subscription status if applicable
      if (invoice.subscription && invoice.subscription.status === 'past_due') {
        await tx.customerSubscription.update({
          where: { id: invoice.subscriptionId },
          data: { status: 'active' }
        });
      }

      return payment;
    });
  }

  /**
   * Mark invoice as failed
   */
  async markPaymentFailed(invoiceId, reason = null) {
    return prisma.$transaction(async (tx) => {
      await tx.invoice.update({
        where: { id: invoiceId },
        data: { status: 'failed' }
      });

      // Update subscription status to past_due
      const invoice = await tx.invoice.findUnique({
        where: { id: invoiceId },
        include: { subscription: true }
      });

      if (invoice.subscription) {
        await tx.customerSubscription.update({
          where: { id: invoice.subscriptionId },
          data: { status: 'past_due' }
        });
      }

      // Create payment record for failed attempt
      await tx.payment.create({
        data: {
          invoiceId,
          amount: invoice.amount,
          currency: invoice.currency,
          status: 'failed',
          failureReason: reason
        }
      });
    });
  }

  /**
   * Generate PDF invoice
   */
  async generateInvoicePDF(invoiceId) {
    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        lineItems: true,
        subscription: {
          include: { customer: true, plan: true }
        },
        quotation: {
          include: { customer: true }
        }
      }
    });

    if (!invoice) throw new Error('Invoice not found');

    const doc = new PDFDocument({ margin: 50 });
    
    // Company header
    doc.fontSize(20).text('DealFlow360', 50, 50);
    doc.fontSize(10).text('Sales Operations Platform', 50, 75);
    
    // Invoice details
    doc.fontSize(16).text('INVOICE', 400, 50);
    doc.fontSize(10)
       .text(`Invoice #: ${invoice.invoiceNumber}`, 400, 75)
       .text(`Date: ${invoice.createdAt.toLocaleDateString()}`, 400, 90)
       .text(`Due Date: ${invoice.dueDate.toLocaleDateString()}`, 400, 105);

    // Customer details
    const customer = invoice.subscription?.customer || invoice.quotation?.customer;
    doc.fontSize(12).text('Bill To:', 50, 130);
    doc.fontSize(10)
       .text(customer.name, 50, 150)
       .text(customer.email, 50, 165);

    // Line items table
    const tableTop = 200;
    doc.fontSize(10);
    
    // Table headers
    doc.text('Description', 50, tableTop)
       .text('Quantity', 200, tableTop)
       .text('Unit Price', 280, tableTop)
       .text('Amount', 400, tableTop);
    
    // Draw line under headers
    doc.moveTo(50, tableTop + 15).lineTo(500, tableTop + 15).stroke();
    
    let currentY = tableTop + 25;
    
    // Line items
    for (const item of invoice.lineItems) {
      doc.text(item.description, 50, currentY)
         .text(item.quantity.toString(), 200, currentY)
         .text(`$${item.unitPrice.toFixed(2)}`, 280, currentY)
         .text(`$${item.amount.toFixed(2)}`, 400, currentY);
      currentY += 20;
    }
    
    // Totals
    const totalsY = currentY + 20;
    doc.moveTo(300, totalsY).lineTo(500, totalsY).stroke();
    
    const subtotal = invoice.amount - invoice.taxAmount;
    doc.text(`Subtotal: $${subtotal.toFixed(2)}`, 350, totalsY + 10);
    
    if (invoice.taxAmount > 0) {
      doc.text(`Tax: $${invoice.taxAmount.toFixed(2)}`, 350, totalsY + 25);
    }
    
    doc.fontSize(12).text(`Total: $${invoice.amount.toFixed(2)}`, 350, totalsY + 40);
    
    // Payment terms
    doc.fontSize(8).text('Payment Terms: Net 30 days', 50, doc.page.height - 100);
    
    return doc;
  }

  /**
   * Get invoice with all details
   */
  async getInvoiceDetails(invoiceId) {
    return prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        lineItems: true,
        payments: {
          orderBy: { createdAt: 'desc' }
        },
        subscription: {
          include: { customer: true, plan: true }
        },
        quotation: {
          include: { customer: true }
        }
      }
    });
  }
}

module.exports = new InvoiceService();