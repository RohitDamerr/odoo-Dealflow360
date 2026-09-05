import api from "./client";

export const UpsellRulesApi = {
  async list(params = {}) {
    const { data } = await api.get("/upsell-rules", { params });
    return data;
  },
  async create(payload) {
    const { data } = await api.post("/upsell-rules", payload);
    return data.data.rule;
  },
  async remove(id) {
    await api.delete(`/upsell-rules/${id}`);
  },
};
