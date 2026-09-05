const prisma = require("../config/prisma");

// (every approval/rejection/edit must be traceable, per the PS).
class AuditLog {
  // `client` defaults to the shared singleton, but a caller inside
  // prisma.$transaction(async (tx) => ...) passes `tx` here so the audit
  // write commits/rolls back atomically with whatever else the transaction did.
  static write({ entityType, entityId, action, actorId, reason }, client = prisma) {
    return client.auditLog.create({ data: { entityType, entityId, action, actorId, reason } });
  }

  static _where({ entityType, entityId }) {
    return { ...(entityType ? { entityType } : {}), ...(entityId ? { entityId } : {}) };
  }

  // Read side — one entity's full trail, or a global feed filtered by entityType.
  static list({ skip, take, entityType, entityId }) {
    return prisma.auditLog.findMany({
      where: this._where({ entityType, entityId }),
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });
  }

  static count({ entityType, entityId } = {}) {
    return prisma.auditLog.count({ where: this._where({ entityType, entityId }) });
  }
}

module.exports = AuditLog;
