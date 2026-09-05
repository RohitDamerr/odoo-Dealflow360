import api from "./client";

export const UsersApi = {
  async list(params = {}) {
    const { data } = await api.get("/users", { params });
    return data;
  },
};
