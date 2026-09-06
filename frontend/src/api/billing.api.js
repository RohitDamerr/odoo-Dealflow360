import api from './client';

export const billingApi = {
  // Plans
  async getPlans() {
    const { data } = await api.get('/portal/billing/plans');
    return data.data;
  },

  // Subscription
  async getSubscription() {
    const { data } = await api.get('/portal/billing/subscription');
    return data.data;
  },

  async createSubscription(planId, billingCycle, paymentMethodId = null) {
    const { data } = await api.post('/portal/billing/subscription', {
      planId,
      billingCycle,
      paymentMethodId
    });
    return data.data;
  },

  async upgradeSubscription(planId, billingCycle) {
    const { data } = await api.put('/portal/billing/subscription/upgrade', {
      planId,
      billingCycle
    });
    return data.data;
  },

  async downgradeSubscription(planId, billingCycle) {
    const { data } = await api.put('/portal/billing/subscription/downgrade', {
      planId,
      billingCycle
    });
    return data.data;
  },

  async cancelSubscription() {
    const { data } = await api.delete('/portal/billing/subscription');
    return data.data;
  },

  // Payment Methods
  async getPaymentMethods() {
    const { data } = await api.get('/portal/billing/payment-methods');
    return data.data;
  },

  async addPaymentMethod(paymentMethodId, isDefault = false) {
    const { data } = await api.post('/portal/billing/payment-methods', {
      paymentMethodId,
      isDefault
    });
    return data.data;
  },

  async setDefaultPaymentMethod(paymentMethodId) {
    const { data } = await api.put(`/portal/billing/payment-methods/${paymentMethodId}/default`);
    return data.data;
  },

  async deletePaymentMethod(paymentMethodId) {
    const { data } = await api.delete(`/portal/billing/payment-methods/${paymentMethodId}`);
    return data.data;
  },

  // Invoices
  async getInvoices(params = {}) {
    const { data } = await api.get('/portal/billing/invoices', { params });
    return data.data;
  },

  async getInvoiceById(invoiceId) {
    const { data } = await api.get(`/portal/billing/invoices/${invoiceId}`);
    return data.data;
  },

  async retryPayment(invoiceId) {
    const { data } = await api.post(`/portal/billing/invoices/${invoiceId}/retry`);
    return data.data;
  }
};

export default billingApi;
