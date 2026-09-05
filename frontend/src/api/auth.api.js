import api, { tokenStore } from "./client";

export const AuthApi = {
  // `role` is a real, required choice — any internal password-based role
  // (admin included). Open/unauthenticated by design (backend's auth.validation.js).
  async signup({ name, email, password, role }) {
    const { data } = await api.post("/auth/signup", { name, email, password, role });
    tokenStore.set(data.data.accessToken, data.data.refreshToken);
    return data.data.user;
  },

  // `role` is optional — a client-side sanity check only (checked by the
  // backend after the password already verifies), never trusted for the
  // actual JWT role. Omit it (undefined) to skip the check entirely.
  async login({ email, password, role }) {
    const { data } = await api.post("/auth/login", { email, password, role });
    tokenStore.set(data.data.accessToken, data.data.refreshToken);
  },

  async me() {
    const { data } = await api.get("/auth/me");
    return data.data.user;
  },

  async logout() {
    const refreshToken = tokenStore.getRefresh();
    tokenStore.clear();
    try {
      await api.post("/auth/logout", refreshToken ? { refreshToken } : {});
    } catch {
      // token already invalid server-side — client is logged out either way
    }
  },

  // Admin-only: create a user of any internal role, logs in as it immediately.
  async register({ name, email, password, role }) {
    const { data } = await api.post("/auth/register", { name, email, password, role });
    return data.data.user;
  },

  async requestPortalLink(email) {
    const { data } = await api.post("/auth/portal/request-link", { email });
    return data.data.link;
  },

  async verifyPortalLink(token) {
    const { data } = await api.get("/auth/portal/verify", { params: { token } });
    tokenStore.set(data.data.accessToken, data.data.refreshToken);
    return data.data.user;
  },
};
