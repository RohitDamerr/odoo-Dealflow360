import api from "./client";

export const CustomersApi = {
  async list(params = {}) {
    const { data } = await api.get("/customers", { params });
    return data;
  },
  async getOne(id) {
    const { data } = await api.get(`/customers/${id}`);
    return data.data.customer;
  },
  async create(payload) {
    const { data } = await api.post("/customers", payload);
    return data.data.customer;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/customers/${id}`, payload);
    return data.data.customer;
  },
  async invitePortal(id) {
    const { data } = await api.post(`/customers/${id}/portal-invite`);
    return data.data;
  },
};
