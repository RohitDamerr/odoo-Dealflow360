import api from "./client";

export const ProductsApi = {
  async list(params = {}) {
    const { data } = await api.get("/products", { params });
    return data;
  },
  async getOne(id) {
    const { data } = await api.get(`/products/${id}`);
    return data.data.product;
  },
  async create(payload) {
    const { data } = await api.post("/products", payload);
    return data.data.product;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/products/${id}`, payload);
    return data.data.product;
  },
  async deactivate(id) {
    await api.delete(`/products/${id}`);
  },
};
