import api from "./client";

export const RolesApi = {
  // {systemRoles, customRoles, eligiblePermissions} — see backend's
  // roles.controller.js. systemRoles are read-only (the 5 real Prisma-enum
  // roles); customRoles are the admin-managed, permission-checklist-only ones.
  async list() {
    const { data } = await api.get("/roles");
    return data.data;
  },
  async create(payload) {
    const { data } = await api.post("/roles", payload);
    return data.data.role;
  },
  async update(id, payload) {
    const { data } = await api.patch(`/roles/${id}`, payload);
    return data.data.role;
  },
  async remove(id) {
    await api.delete(`/roles/${id}`);
  },
};
