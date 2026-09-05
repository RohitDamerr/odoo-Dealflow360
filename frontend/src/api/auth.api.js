import api, { tokenStore } from "./client";

export const AuthApi = {
  // No `role` — every self-signup lands as "customer_portal" immediately
  // (backend's auth.service.js decides that, not the client). A staff role
  // comes later via an admin/sales_manager invitation the user accepts
  // themselves (RoleInvitationsApi), not this endpoint.
  async signup({ name, email, password }) {
    const { data } = await api.post("/auth/signup", { name, email, password });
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

  // Merges `effectivePermissions` onto the user object — real per-role
  // capability list from the backend (config/permissions.js's keysForRole,
  // or CustomRole.permissionsFor for a custom_role user), not a second,
  // hand-maintained frontend copy. Drives nav/route/button gating for
  // custom roles (constants/roles.js's hardcoded per-role arrays only ever
  // cover the 5 real roles).
  async me() {
    const { data } = await api.get("/auth/me");
    return { ...data.data.user, effectivePermissions: data.data.effectivePermissions };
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

  async verifyPortalLink(token) {
    const { data } = await api.get("/auth/portal/verify", { params: { token } });
    tokenStore.set(data.data.accessToken, data.data.refreshToken);
    return data.data.user;
  },

  // Same generic-response-either-way shape as signup/login — `link` is only
  // ever present because this demo has no real email delivery.
  async forgotPassword(email) {
    const { data } = await api.post("/auth/forgot-password", { email });
    return data.data.link;
  },

  async resetPassword(token, newPassword) {
    await api.post("/auth/reset-password", { token, newPassword });
  },
};
