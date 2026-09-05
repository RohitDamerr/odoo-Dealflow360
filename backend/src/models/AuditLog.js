const prisma = require("../config/prisma");

// Write-only from the app's perspective right now — no list/read endpoint yet
// (every approval/rejection/edit must be traceable, per the PS; the read side
// comes with whichever screen first needs to display a trail).
class AuditLog {
  static write({ entityType, entityId, action, actorId, reason }) {
    return prisma.auditLog.create({ data: { entityType, entityId, action, actorId, reason } });
  }
}

module.exports = AuditLog;
