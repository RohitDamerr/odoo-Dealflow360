import api from './client';

export const adminBillingApi = {
  // Dashboard
  async getDashboard() {
    const { data } = await api.get('/admin/billing/dashboard');
    return data;
  },

  // Subscription Plans
  async getPlans() {
    const { data } = await api.get('/admin/billing/plans');
    return data;
  },

  async createPlan(planData) {
    const { data } = await api.post('/admin/billing/plans', planData);
    return data;
  },

  async updatePlan(planId, planData) {
    const { data } = await api.put(`/admin/billing/plans/${planId}`, planData);
    return data;
  },

  async deactivatePlan(planId) {
    const { data } = await api.delete(`/admin/billing/plans/${planId}`);
    return data;
  },

  // Subscriptions
  async getSubscriptions(params = {}) {
    const { data } = await api.get('/admin/billing/subscriptions', { params });
    return data;
  },

  async cancelSubscription(subscriptionId, reason) {
    const { data } = await api.post(`/admin/billing/subscriptions/${subscriptionId}/cancel`, { reason });
    return data;
  },

  // Invoices
  async getInvoices(params = {}) {
    const { data } = await api.get('/admin/billing/invoices', { params });
    return data;
  }
};