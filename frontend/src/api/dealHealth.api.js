import api from "./client";

export const DealHealthApi = {
  async scan() {
    const { data } = await api.post("/deal-health/scan");
    return data.data;
  },
  async list(params = {}) {
    const { data } = await api.get("/deal-health/alerts", { params });
    return data;
  },
  async nudge(id) {
    const { data } = await api.post(`/deal-health/alerts/${id}/nudge`);
    return data.data;
  },
  async escalate(id) {
    const { data } = await api.post(`/deal-health/alerts/${id}/escalate`);
    return data.data;
  },
  async resolve(id) {
    const { data } = await api.post(`/deal-health/alerts/${id}/resolve`);
    return data.data;
  },
};
