import api from "./client";

export const PortalApi = {
  async catalog() {
    const { data } = await api.get("/portal/products");
    return data.data;
  },
  async listQuotations(params = {}) {
    const { data } = await api.get("/portal/quotations", { params });
    return data;
  },
  // Self-service — picks products+qty straight from the catalog, no rep
  // needed to create it first. Comes back already "approved" (0% discount
  // auto-approves) so it's immediately visible in listQuotations above.
  async requestQuote(lines, comment) {
    const { data } = await api.post("/portal/quotations", { lines, comment: comment || undefined });
    return data.data.quotation;
  },
  async getQuotation(id) {
    const { data } = await api.get(`/portal/quotations/${id}`);
    return data.data.quotation;
  },
  async messages(id) {
    const { data } = await api.get(`/portal/quotations/${id}/messages`);
    return data.data.messages;
  },
  async comment(id, payload) {
    const { data } = await api.post(`/portal/quotations/${id}/comment`, payload);
    return data.data.message;
  },
  async counterDiscount(id, payload) {
    const { data } = await api.post(`/portal/quotations/${id}/counter-discount`, payload);
    return data.data.message;
  },
  async confirm(id) {
    const { data } = await api.post(`/portal/quotations/${id}/confirm`);
    return data.data;
  },
};
