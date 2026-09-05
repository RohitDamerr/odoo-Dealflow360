import api from "./client";

export const DiscountTiersApi = {
  async get() {
    const { data } = await api.get("/discount-tiers/config");
    return data.data;
  },
  async save(payload) {
    const { data } = await api.put("/discount-tiers/config", payload);
    return data.data;
  },
};
