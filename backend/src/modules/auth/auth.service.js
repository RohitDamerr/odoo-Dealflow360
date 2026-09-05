const jwt = require("jsonwebtoken");
const User = require("../../models/User");
const Customer = require("../../models/Customer");
const RefreshToken = require("../../models/RefreshToken");
const ApiError = require("../../utils/ApiError");
const { ACCESS_TOKEN_TTL_JWT } = require("../../config/constants");

// Pure business logic — knows nothing about req/res/cookies. AuthController
// owns the HTTP concerns; this class owns the auth rules.
class AuthService {
  // Access token only — internal helper, used by issueTokenPair below. Kept
  // separate so a caller that genuinely only needs a fresh access token
  // (none currently do) isn't forced to also mint a refresh token.
  issueAccessToken(user) {
    const payload = { id: user.id, role: user.role, ...(user.customerId ? { customerId: user.customerId } : {}) };
    const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: ACCESS_TOKEN_TTL_JWT });
    return { accessToken: token, user: { id: user.id, name: user.name, email: user.email, role: user.role } };
  }

  // The actual entry point every login path uses — access token (JWT, short
  // way of proving identity per-request) + refresh token (DB-backed, renews
  // the access token later without a password). Every successful
  // signup/register/login/bootstrap/magic-link-verify goes through this one
  // function, so all of them produce an identical `{accessToken, refreshToken,
  // user}` shape. login() is the one caller that discards `user` afterward
  // (see login() below) — the JWT payload (issueAccessToken above) always
  // carries the real role regardless of what any response body shows.
  async issueTokenPair(user) {
    const { accessToken, user: safeUser } = this.issueAccessToken(user);
    const refreshToken = await RefreshToken.issue(user.id);
    return { accessToken, refreshToken, user: safeUser };
  }

  // Open, unauthenticated — `role` is a real client choice, any of the 5
  // roles (admin included; validated in auth.validation.js). No gate here by
  // design decision — anyone who can reach this endpoint can create an
  // account of any of those roles for themselves. customer_portal signs up
  // exactly the same way as every other role (name/email/password/role) —
  // the only thing special about it is that it also needs a Customer record
  // to attach to, which this resolves automatically: reuse one that already
  // matches this email (e.g. an admin added them as a customer earlier), or
  // create one fresh from the same name/email if none exists yet. Either
  // way, the client never supplies a customerId directly.
  async signup({ name, email, password, role }) {
    const existing = await User.findByEmail(email);
    if (existing) throw new ApiError(409, "Email already registered", undefined, "EMAIL_TAKEN");

    let customerId;
    if (role === User.Role.customer_portal) {
      const customer = (await Customer.findByEmail(email)) || (await Customer.create({ name, email }));
      customerId = customer.id;
    }

    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ name, email, passwordHash, role, customerId });
    return this.issueTokenPair(user);
  }

  // Admin-only (route-gated on "users:manage" — same permission as POST
  // /users). Unlike signup, `role` is a real, required choice: any of the
  // four internal password-based roles. Returns a token pair immediately
  // (unlike POST /users, which just creates the account) because the whole
  // point of this endpoint is an admin standing up a working, logged-in
  // account for testing/provisioning in one call. customer_portal is not
  // reachable here — portal accounts have no password and are linked to a
  // customerId, neither of which this endpoint deals with; POST
  // /customers/{id}/portal-invite (or POST /users) handles that instead.
  async register({ name, email, password, role }) {
    const existing = await User.findByEmail(email);
    if (existing) throw new ApiError(409, "Email already registered", undefined, "EMAIL_TAKEN");

    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ name, email, passwordHash, role });
    return this.issueTokenPair(user);
  }

  // `role`, when the client sends it, is NOT a trust decision — the account's
  // real role (from the DB) is what ends up in the JWT either way. It's a
  // client-side sanity check ("I meant to log into the admin console"),
  // checked only AFTER the password already verified, so a wrong-role guess
  // can never be used to probe whether an email/role combination exists.
  // Response carries ONLY {accessToken, refreshToken} — no `user`, no `role`
  // at all. The caller already knows which account's credentials it just
  // used; if it needs to display the name/role in a UI, that's GET /auth/me.
  async login({ email, password, role }) {
    const user = await User.findByEmail(email);
    // deliberately generic message — don't reveal whether the email exists
    if (!user || !(await user.comparePassword(password))) {
      throw new ApiError(401, "Invalid email or password", undefined, "INVALID_CREDENTIALS");
    }
    if (role && user.role !== role) {
      throw new ApiError(403, `This account's role is "${user.role}", not "${role}"`, undefined, "ROLE_MISMATCH");
    }
    const { accessToken, refreshToken } = await this.issueTokenPair(user);
    return { accessToken, refreshToken };
  }

  // One-time bootstrap — the only way to create an admin account before any
  // admin exists at all (POST /users, the normal way to provision privileged
  // roles, is itself admin-only, so the very first admin can't come from
  // there). Gated on "does an admin already exist", NOT "does any user exist"
  // — a sales_rep signing up first must never permanently lock this out.
  // Unauthenticated by necessity (there's nothing to authenticate as yet),
  // but still behind RateLimiter.auth (mounted at the /api/auth router level)
  // and self-disabling forever after the first successful call.
  async bootstrapAdmin({ name, email, password }) {
    const adminCount = await User.countByRole(User.Role.admin);
    if (adminCount > 0) {
      throw new ApiError(403, "An admin already exists — this endpoint only ever creates the first one", undefined, "ADMIN_ALREADY_EXISTS");
    }

    const existing = await User.findByEmail(email);
    if (existing) throw new ApiError(409, "Email already registered", undefined, "EMAIL_TAKEN");

    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ name, email, passwordHash, role: User.Role.admin });
    return this.issueTokenPair(user);
  }

  // Rotation: the presented refresh token is revoked in the same call that
  // issues its replacement — a leaked-but-already-used-once refresh token
  // can't be replayed after the legitimate client refreshes.
  //
  // Theft detection: a legitimately-rotated token is only ever presented
  // once. If the SAME token is presented again, it's not just stale — it
  // means either an attacker replayed a stolen token after the real client
  // already rotated it, or the real client's storage got cloned/leaked. This
  // is distinguishable from "never existed"/"expired" only by looking the
  // record up WITHOUT filtering on revoked/expiresAt first (RefreshToken.
  // findByRawToken), then branching on what's found.
  async refresh(rawRefreshToken) {
    const record = await RefreshToken.findByRawToken(rawRefreshToken);
    if (!record) {
      throw new ApiError(401, "Refresh token is invalid, expired, or already used", undefined, "REFRESH_TOKEN_INVALID");
    }

    if (record.revoked) {
      await RefreshToken.revokeAllForUser(record.userId);
      throw new ApiError(
        401,
        "Refresh token reuse detected — all sessions for this account have been revoked, please log in again",
        undefined,
        "REFRESH_TOKEN_REUSE_DETECTED"
      );
    }

    if (record.expiresAt < new Date()) {
      throw new ApiError(401, "Refresh token is invalid, expired, or already used", undefined, "REFRESH_TOKEN_INVALID");
    }

    const user = await User.findById(record.userId);
    if (!user) throw new ApiError(401, "This account no longer exists", undefined, "ACCOUNT_NOT_FOUND");

    await RefreshToken.revoke(record.id);
    return this.issueTokenPair(user);
  }
}

module.exports = AuthService;
