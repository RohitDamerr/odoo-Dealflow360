import api from "./client";

export const WarehousesApi = {
  async list() {
    const { data } = await api.get("/warehouses");
    return data.data;
  },
  async create(payload) {
    const { data } = await api.post("/warehouses", payload);
    return data.data.warehouse;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/warehouses/${id}`, payload);
    return data.data.warehouse;
  },
  async deactivate(id) {
    await api.delete(`/warehouses/${id}`);
  },
  async listStock(id, params = {}) {
    const { data } = await api.get(`/warehouses/${id}/stock`, { params });
    return data;
  },
  async upsertStock(id, payload) {
    const { data } = await api.put(`/warehouses/${id}/stock`, payload);
    return data.data.stockItem;
  },
};
