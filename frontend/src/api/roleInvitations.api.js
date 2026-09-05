import api from "./client";

// Every logged-in user's own inbox — see backend's roleInvitations.routes.js
// (no permission gate, ownership-checked inside the controller instead).
export const RoleInvitationsApi = {
  async listMine() {
    const { data } = await api.get("/role-invitations/mine");
    return data.data.invitations;
  },

  // Returns a fresh {accessToken, refreshToken} — the caller's currently-
  // active token still carries their pre-accept role (see backend's
  // roleInvitations.controller.js), so NotificationBell.jsx must store these
  // before its next API call, not just update React state.
  async accept(id) {
    const { data } = await api.patch(`/role-invitations/${id}/accept`);
    return data.data;
  },

  async decline(id) {
    const { data } = await api.patch(`/role-invitations/${id}/decline`);
    return data.data.invitation;
  },
};
