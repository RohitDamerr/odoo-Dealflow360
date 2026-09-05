import api from "./client";

export const ApprovalsApi = {
  async list(params = {}) {
    const { data } = await api.get("/approvals", { params });
    return data;
  },
  async getOne(id) {
    const { data } = await api.get(`/approvals/${id}`);
    return data.data.request;
  },
  async approve(id, reason) {
    const { data } = await api.post(`/approvals/${id}/approve`, reason ? { reason } : {});
    return data.data;
  },
  async reject(id, reason) {
    const { data } = await api.post(`/approvals/${id}/reject`, { reason });
    return data.data;
  },
  async returnForRevision(id, reason) {
    const { data } = await api.post(`/approvals/${id}/return`, { reason });
    return data.data;
  },
};
