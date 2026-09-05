import api from "./client";

export const QuotationsApi = {
  async list(params = {}) {
    const { data } = await api.get("/quotations", { params });
    return data;
  },
  async getOne(id) {
    const { data } = await api.get(`/quotations/${id}`);
    return data.data.quotation;
  },
  async create(payload) {
    const { data } = await api.post("/quotations", payload);
    return data.data.quotation;
  },
  async replaceLines(id, lines) {
    const { data } = await api.patch(`/quotations/${id}/lines`, { lines });
    return data.data.quotation;
  },
  // Returns {quotation, requiresApproval, approvalLevels} — submit can trigger
  // manager/finance approval routing, the caller needs to know that happened.
  async submit(id) {
    const { data } = await api.post(`/quotations/${id}/submit`);
    return data.data;
  },
  async discountCheck(params) {
    const { data } = await api.get("/quotations/discount-check", { params });
    return data.data;
  },
  async upsellSuggestions(id) {
    const { data } = await api.get(`/quotations/${id}/upsell-suggestions`);
    return data.data.suggestions;
  },
  async messages(id) {
    const { data } = await api.get(`/quotations/${id}/messages`);
    return data.data.messages;
  },
  async postMessage(id, payload) {
    const { data } = await api.post(`/quotations/${id}/messages`, payload);
    return data.data.message;
  },
};
