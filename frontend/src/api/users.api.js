import api from "./client";

export const UsersApi = {
  async list(params = {}) {
    const { data } = await api.get("/users", { params });
    return data;
  },
  // Admin-only, any role including customer_portal (needs customerId then).
  // Does NOT log in as the new account (unlike /auth/register) — just provisions it.
  async create(payload) {
    const { data } = await api.post("/users", payload);
    return data.data.user;
  },
};
