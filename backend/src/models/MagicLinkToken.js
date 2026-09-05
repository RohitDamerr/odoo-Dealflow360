const crypto = require("crypto");
const prisma = require("../config/prisma");

const TTL_MS = 15 * 60 * 1000; // AUTH.md §3 — short-lived, single-use

// Never store or accept the raw token except in the one-time link itself —
// same principle as password hashing, just sha256 (the token is already
// high-entropy random bytes, no need for bcrypt's slow work factor here).
function hash(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

class MagicLinkToken {
  static async issue(customerId) {
    const rawToken = crypto.randomBytes(32).toString("hex");
    await prisma.magicLinkToken.create({
      data: { tokenHash: hash(rawToken), customerId, expiresAt: new Date(Date.now() + TTL_MS) },
    });
    return rawToken;
  }

  // Single-use: marks itself used in the same call it's validated by, so a
  // second attempt with the same raw token always fails, replay or not.
  static async consume(rawToken) {
    const record = await prisma.magicLinkToken.findUnique({ where: { tokenHash: hash(rawToken) } });
    if (!record || record.used || record.expiresAt < new Date()) return null;
    await prisma.magicLinkToken.update({ where: { id: record.id }, data: { used: true } });
    return record;
  }
}

module.exports = MagicLinkToken;
