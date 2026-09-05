const asyncHandler = require("../../utils/asyncHandler");
const AuthService = require("./auth.service");
const PortalAuthService = require("./portal-auth.service");
const RefreshToken = require("../../models/RefreshToken");
const User = require("../../models/User");
const CustomRole = require("../../models/CustomRole");
const permissions = require("../../config/permissions");

// Owns HTTP concerns only (req/res) — delegates all business rules to AuthService.
// Pure JWT auth: no cookies anywhere. The client is responsible for storing
// accessToken/refreshToken itself and sending `Authorization: Bearer <accessToken>`.
// Methods are class-field arrow functions so `this` stays bound when Express
// calls them directly (no .bind(this) needed at the route wiring).
class AuthController {
  constructor(authService = new AuthService(), portalAuthService = new PortalAuthService()) {
    this.authService = authService;
    this.portalAuthService = portalAuthService;
  }

  signup = asyncHandler(async (req, res) => {
    const { accessToken, refreshToken, user } = await this.authService.signup(req.body);
    res.status(201).json({ success: true, message: `Account created with role "${user.role}".`, data: { accessToken, refreshToken, user } });
  });

  // Admin-only (see auth.routes.js) — mints a user of any internal role and
  // logs the caller in as that new account (token pair returned immediately).
  register = asyncHandler(async (req, res) => {
    const { accessToken, refreshToken, user } = await this.authService.register(req.body);
    res.status(200).json({ success: true, message: `User created with role "${user.role}".`, data: { accessToken, refreshToken, user } });
  });

  // Response deliberately has NO `user`/`role` field — just the token pair.
  // The caller already knows whose credentials it used; if it needs the
  // name/role for a UI, that's what GET /auth/me is for.
  login = asyncHandler(async (req, res) => {
    const { accessToken, refreshToken } = await this.authService.login(req.body);
    res.json({ success: true, message: "Login successful.", data: { accessToken, refreshToken } });
  });

  // Only succeeds once, ever, per deployment (see AuthService.bootstrapAdmin).
  bootstrapAdmin = asyncHandler(async (req, res) => {
    const { accessToken, refreshToken, user } = await this.authService.bootstrapAdmin(req.body);
    res.status(201).json({ success: true, message: "First admin account created.", data: { accessToken, refreshToken, user } });
  });

  // Exchanges a still-valid refresh token for a brand new access+refresh
  // pair — no password needed. The old refresh token is revoked in the same
  // call (rotation), so it can't be reused even if it leaks afterward.
  // Same response shape as login — no `user`/`role` either.
  refresh = asyncHandler(async (req, res) => {
    const { accessToken, refreshToken } = await this.authService.refresh(req.body.refreshToken);
    res.json({ success: true, message: "Token refreshed — old refresh token revoked.", data: { accessToken, refreshToken } });
  });

  // Stateless JWT — nothing to clear server-side for the access token itself
  // (it just expires on its own in 15 min). Revokes the refresh token if the
  // client hands one back, so it can't keep minting new access tokens after
  // the user thought they'd logged out.
  logout = asyncHandler(async (req, res) => {
    if (req.body?.refreshToken) {
      await RefreshToken.revokeByRawToken(req.body.refreshToken);
    }
    res.json({ success: true, message: "Logged out." });
  });

  // Re-fetches fresh from the DB rather than trusting the JWT's own claims —
  // if an admin renamed this user five minutes ago, /me should reflect that
  // without waiting for the token to expire. Never includes passwordHash
  // (UserEntity.toJSON() strips it automatically, same as every other
  // endpoint that returns a user).
  // `effectivePermissions` — every permission key this session's user
  // actually has. For a custom_role user, resolved from their CustomRole's
  // granted set (models/CustomRole.js); for the 5 real roles, derived from
  // the same static map role.middleware.js's PermissionGuard already checks
  // (config/permissions.js's keysForRole) — never a second, independently-
  // maintained list. Frontend nav/route/button gating reads this instead of
  // guessing from a hardcoded per-role array, so a custom role's access
  // shows up correctly with zero frontend code changes per role.
  me = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id);
    const effectivePermissions =
      user.role === User.Role.custom_role ? await CustomRole.permissionsFor(user.customRoleId) : permissions.keysForRole(user.role);
    res.json({ success: true, message: "Current session's user profile.", data: { user, effectivePermissions } });
  });

  // Always the same response whether or not the email is registered — the
  // link (demo-only, no real email delivery yet) is included only when found,
  // but the message never reveals whether that happened.
  requestPortalLink = asyncHandler(async (req, res) => {
    const link = await this.portalAuthService.requestLink(req.body.email);
    res.json({
      success: true,
      message: "If an account exists for this email, a portal link has been generated.",
      data: { link: link || undefined },
    });
  });

  verifyPortalLink = asyncHandler(async (req, res) => {
    // req.validatedQuery, not req.query — Express 5's req.query getter
    // recomputes fresh on every access (see validate.middleware.js's comment).
    const { accessToken, refreshToken, user } = await this.portalAuthService.verifyLink(req.validatedQuery.token);
    res.json({ success: true, message: "Magic link verified — you're logged in.", data: { accessToken, refreshToken, user } });
  });

  // Same non-enumerating shape as requestPortalLink — one generic message
  // regardless of whether the email is registered or has a password at all.
  forgotPassword = asyncHandler(async (req, res) => {
    const link = await this.authService.forgotPassword(req.body.email);
    res.json({
      success: true,
      message: "If an account with a password exists for this email, a reset link has been generated.",
      data: { link: link || undefined },
    });
  });

  resetPassword = asyncHandler(async (req, res) => {
    await this.authService.resetPassword(req.body.token, req.body.newPassword);
    res.json({ success: true, message: "Password reset — you can now log in with your new password." });
  });
}

module.exports = AuthController;
