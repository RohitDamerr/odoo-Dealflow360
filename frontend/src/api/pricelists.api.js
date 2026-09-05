import api from "./client";

export const PricelistsApi = {
  async list(params = {}) {
    const { data } = await api.get("/pricelists", { params });
    return data;
  },
  async upsert(payload) {
    const { data } = await api.put("/pricelists", payload);
    return data.data.priceList;
  },
  async remove(id) {
    await api.delete(`/pricelists/${id}`);
  },
};
