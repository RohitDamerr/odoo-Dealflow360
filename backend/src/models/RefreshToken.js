const crypto = require("crypto");
const prisma = require("../config/prisma");
const { REFRESH_TOKEN_TTL_MS } = require("../config/constants");

// Never store or accept the raw token except in the one response it's issued
// in — same principle as password hashing and MagicLinkToken.
function hash(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

class RefreshToken {
  static async issue(userId) {
    const rawToken = crypto.randomBytes(32).toString("hex");
    await prisma.refreshToken.create({
      data: { tokenHash: hash(rawToken), userId, expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS) },
    });
    return rawToken;
  }

  // Deliberately does NOT filter by revoked/expiresAt — AuthService.refresh()
  // needs to distinguish "never existed" from "already revoked" (the latter
  // means someone is replaying an already-rotated token — theft signal) from
  // "expired", which a single filtered query can't tell apart. Does NOT mark
  // itself used/revoked either — rotation is a separate, explicit step.
  static findByRawToken(rawToken) {
    return prisma.refreshToken.findUnique({ where: { tokenHash: hash(rawToken) } });
  }

  static revoke(id) {
    return prisma.refreshToken.update({ where: { id }, data: { revoked: true } });
  }

  // Used by logout — DELETES the row (not a soft-revoke) whatever token the
  // client hands back, no need to look it up first (a stale/unknown token is
  // a silent no-op). Deliberately different from rotation's revoke(): if this
  // set `revoked: true` instead, a user retrying a stale token after their own
  // logout would look identical to genuine rotation-reuse (theft) and would
  // wrongly nuke every other session they still have open elsewhere. Deleting
  // means a re-presented logged-out token is simply "not found" — a plain
  // 401, not a theft alarm.
  static revokeByRawToken(rawToken) {
    return prisma.refreshToken.deleteMany({ where: { tokenHash: hash(rawToken) } });
  }

  // Theft-detection response: a refresh token is only ever presented once
  // legitimately (rotation immediately revokes it) — if a REVOKED token gets
  // presented again, that's a stolen-and-replayed token, not just a stale
  // one. Rather than try to guess which of the user's sessions is the thief,
  // every refresh token this user holds is killed, so the thief's session
  // dies immediately alongside the legitimate one (which just has to log in
  // again) — simpler and safer than per-device "family" tracking for this scope.
  static revokeAllForUser(userId) {
    return prisma.refreshToken.updateMany({ where: { userId, revoked: false }, data: { revoked: true } });
  }
}

module.exports = RefreshToken;
