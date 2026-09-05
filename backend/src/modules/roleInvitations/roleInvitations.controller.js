const asyncHandler = require("../../utils/asyncHandler");
const RoleInvitation = require("../../models/RoleInvitation");
const User = require("../../models/User");
const AuditLog = require("../../models/AuditLog");
const ApiError = require("../../utils/ApiError");
const AuthService = require("../auth/auth.service");
const { resolveRoleSideEffects } = require("../users/roleSideEffects");

// Shared by accept/decline below — loads the invitation and enforces the
// two invariants both actions need: it must belong to the caller (the only
// authorization check on this route at all, see roleInvitations.routes.js),
// and it must still be pending (can't accept/decline something already
// resolved, including by RoleInvitation.markAccepted's sibling auto-decline).
async function loadOwnPendingInvitation(req) {
  const invitation = await RoleInvitation.findById(req.params.id);
  if (!invitation) throw new ApiError(404, "Invitation not found");
  if (invitation.userId !== req.user.id) throw new ApiError(403, "This invitation isn't addressed to you");
  if (invitation.status !== "pending") {
    throw new ApiError(409, "This invitation has already been responded to", undefined, "INVITATION_ALREADY_RESOLVED");
  }
  return invitation;
}

class RoleInvitationsController {
  constructor(authService = new AuthService()) {
    this.authService = authService;
  }

  // GET /role-invitations/mine — every authenticated user's own inbox, no
  // PermissionGuard on this route at all (see roleInvitations.routes.js) —
  // a "pending" role user has no other permission whatsoever, but still
  // needs to see invitations addressed to them.
  listMine = asyncHandler(async (req, res) => {
    const invitations = await RoleInvitation.findPendingForUser(req.user.id);
    res.json({ success: true, data: { invitations } });
  });

  // The ownership check below (`invitation.userId !== req.user.id`) is the
  // ONLY thing standing between "any logged-in user" and "someone else's
  // invitation" — this route has no role-based gate, deliberately (see
  // routes file), so it carries the full weight of that boundary.
  accept = asyncHandler(async (req, res) => {
    const invitation = await loadOwnPendingInvitation(req);

    const target = await User.findById(invitation.userId);
    const { customerId, resolvedCustomRoleId } = await resolveRoleSideEffects(target, {
      role: invitation.role,
      customRoleId: invitation.customRoleId,
    });
    const updated = await User.update(invitation.userId, { role: invitation.role, customerId, customRoleId: resolvedCustomRoleId });
    await RoleInvitation.markAccepted(invitation.id, invitation.userId);
    await AuditLog.write({ entityType: "user", entityId: invitation.userId, action: "role_invitation_accepted", actorId: req.user.id, reason: `Accepted role "${invitation.role}"` });

    // The caller's currently-active access token still has their OLD role
    // baked in — AuthGuard.verify trusts the JWT's claims directly, no
    // per-request DB lookup (auth.middleware.js) — so without a fresh token
    // pair here, every OTHER permission-gated route would keep 403-ing this
    // same user for up to 15 more minutes despite the DB already being
    // correct. Same issueTokenPair every login path uses (auth.service.js);
    // response shape mirrors login()'s (tokens only, no `user` — the caller
    // re-fetches via GET /auth/me, see AuthContext.jsx's refreshMe).
    const { accessToken, refreshToken } = await this.authService.issueTokenPair(updated);

    res.json({ success: true, data: { accessToken, refreshToken } });
  });

  decline = asyncHandler(async (req, res) => {
    const invitation = await loadOwnPendingInvitation(req);

    await RoleInvitation.markDeclined(invitation.id);
    await AuditLog.write({ entityType: "user", entityId: invitation.userId, action: "role_invitation_declined", actorId: req.user.id, reason: `Declined role "${invitation.role}"` });

    res.json({ success: true, data: { invitation: { ...invitation, status: "declined" } } });
  });
}

module.exports = RoleInvitationsController;
