import api from "./client";

export const FulfillmentApi = {
  async list(params = {}) {
    const { data } = await api.get("/fulfillment", { params });
    return data;
  },
  async detail(quotationId) {
    const { data } = await api.get(`/fulfillment/${quotationId}`);
    return data.data.splits;
  },
  async suggestion(quotationId) {
    const { data } = await api.get(`/fulfillment/${quotationId}/suggestion`);
    return data.data.suggestion;
  },
  async accept(quotationId) {
    const { data } = await api.post(`/fulfillment/${quotationId}/accept`);
    return data.data.splits;
  },
  async override(quotationId, lines) {
    const { data } = await api.post(`/fulfillment/${quotationId}/override`, { lines });
    return data.data.splits;
  },
};
