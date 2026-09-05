import api from "./client";

export const AuditLogApi = {
  async list(params = {}) {
    const { data } = await api.get("/audit-log", { params });
    return data;
  },
};
