const prisma = require("../config/prisma");

class RoleInvitationEntity {
  constructor(record) {
    Object.assign(this, record);
  }
}

// No in-process cache here (unlike CustomRole.js/DiscountConfig.js) — this is
// a per-user, frequently-changing row (created/accepted/declined constantly),
// not a small rarely-written config singleton, so caching would only add
// staleness risk for no real read-volume benefit.
class RoleInvitation {
  static async create({ userId, role, customRoleId, invitedById }) {
    const record = await prisma.roleInvitation.create({
      data: { userId, role, customRoleId: customRoleId || null, invitedById },
    });
    return new RoleInvitationEntity(record);
  }

  static async findById(id) {
    const record = await prisma.roleInvitation.findUnique({ where: { id } });
    return record ? new RoleInvitationEntity(record) : null;
  }

  // The bell's own list — newest first.
  static async findPendingForUser(userId) {
    const records = await prisma.roleInvitation.findMany({
      where: { userId, status: "pending" },
      orderBy: { createdAt: "desc" },
    });
    return records.map((r) => new RoleInvitationEntity(r));
  }

  // Batch form for users.controller.js's list/listPending — one query for a
  // whole page instead of N, keyed by userId (a user has at most a handful of
  // pending invitations, but callers only ever care about "is there one").
  static async findPendingForUsers(userIds) {
    if (userIds.length === 0) return new Map();
    const records = await prisma.roleInvitation.findMany({
      where: { userId: { in: userIds }, status: "pending" },
      orderBy: { createdAt: "desc" },
    });
    const map = new Map();
    for (const r of records) {
      if (!map.has(r.userId)) map.set(r.userId, new RoleInvitationEntity(r));
    }
    return map;
  }

  // Accept wins; any OTHER still-pending invitation for the same user is
  // auto-declined in the same transaction — a stray duplicate invite (e.g.
  // an admin sending two by mistake) shouldn't linger forever once the user
  // has already accepted a different one.
  static async markAccepted(id, userId) {
    const [record] = await prisma.$transaction([
      prisma.roleInvitation.update({ where: { id }, data: { status: "accepted", respondedAt: new Date() } }),
      prisma.roleInvitation.updateMany({
        where: { userId, status: "pending", id: { not: id } },
        data: { status: "declined", respondedAt: new Date() },
      }),
    ]);
    return new RoleInvitationEntity(record);
  }

  static async markDeclined(id) {
    const record = await prisma.roleInvitation.update({
      where: { id },
      data: { status: "declined", respondedAt: new Date() },
    });
    return new RoleInvitationEntity(record);
  }
}

module.exports = RoleInvitation;
