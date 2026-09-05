import api from "./client";

export const UsersApi = {
  async list(params = {}) {
    const { data } = await api.get("/users", { params });
    return data;
  },

  // Pending self-signups awaiting a role — reachable by anyone who can
  // assign a role at all (admin/sales_manager/finance_ops/sales_rep), not
  // just admin (backend's "users:assign-role" permission).
  async listPending(params = {}) {
    const { data } = await api.get("/users/pending", { params });
    return data;
  },

  // A pending target now gets an invitation instead of an instant change
  // (backend's users.controller.js) — the response is `{invitation}`, not
  // `{user}`, in that case. Callers branch on which key came back.
  async assignRole(id, role) {
    const { data } = await api.patch(`/users/${id}/role`, { role });
    return data.data;
  },

  // Admin's ongoing "re-provision anyone" tool — unlike assignRole above
  // (pending -> real role, one-time), this changes an ALREADY-provisioned
  // user's role (any of the 5 real roles, or a custom_role + customRoleId).
  // Same `{invitation}` vs `{user}` branching as assignRole when the target
  // is still pending.
  async updateUser(id, payload) {
    const { data } = await api.patch(`/users/${id}`, payload);
    return data.data;
  },
};
