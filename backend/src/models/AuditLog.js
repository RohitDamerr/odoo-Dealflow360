const prisma = require("../config/prisma");

// Write-only from the app's perspective right now — no list/read endpoint yet
// (every approval/rejection/edit must be traceable, per the PS; the read side
// comes with whichever screen first needs to display a trail).
class AuditLog {
  // `client` defaults to the shared singleton, but a caller inside
  // prisma.$transaction(async (tx) => ...) passes `tx` here so the audit
  // write commits/rolls back atomically with whatever else the transaction did.
  static write({ entityType, entityId, action, actorId, reason }, client = prisma) {
    return client.auditLog.create({ data: { entityType, entityId, action, actorId, reason } });
  }
}

module.exports = AuditLog;
