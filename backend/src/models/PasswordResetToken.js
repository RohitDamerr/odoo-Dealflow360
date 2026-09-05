const crypto = require("crypto");
const prisma = require("../config/prisma");

const TTL_MS = 30 * 60 * 1000; // single-use, short-lived — same principle as MagicLinkToken

// Never store or accept the raw token except in the one-time link itself —
// same principle as password hashing, just sha256 (already high-entropy
// random bytes, no need for bcrypt's slow work factor here).
function hash(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

class PasswordResetToken {
  static async issue(userId) {
    const rawToken = crypto.randomBytes(32).toString("hex");
    await prisma.passwordResetToken.create({
      data: { tokenHash: hash(rawToken), userId, expiresAt: new Date(Date.now() + TTL_MS) },
    });
    return rawToken;
  }

  // Single-use: marks itself used in the same call it's validated by, so a
  // second attempt with the same raw token always fails, replay or not.
  static async consume(rawToken) {
    const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hash(rawToken) } });
    if (!record || record.used || record.expiresAt < new Date()) return null;
    await prisma.passwordResetToken.update({ where: { id: record.id }, data: { used: true } });
    return record;
  }
}

module.exports = PasswordResetToken;
