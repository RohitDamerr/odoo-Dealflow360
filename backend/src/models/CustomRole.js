const prisma = require("../config/prisma");

class CustomRoleEntity {
  constructor(record) {
    Object.assign(this, record);
  }
}

// In-process cache of id -> Set<permissionKey>, same pattern DiscountConfig.js/
// ApprovalChainRule.js already use in this codebase (read on nearly every
// request via role.middleware.js's PermissionGuard, changes rarely — admin
// editing a role — invalidated on every write below). Keyed by id (not name)
// since that's what User.customRoleId stores and what the permission check
// looks up by.
let cache = null; // Map<id, Set<string>> | null

async function loadCache() {
  const rows = await prisma.customRole.findMany({ select: { id: true, permissions: true } });
  const map = new Map();
  for (const row of rows) map.set(row.id, new Set(row.permissions));
  return map;
}

class CustomRole {
  static async create({ name, label, permissions }) {
    const record = await prisma.customRole.create({ data: { name, label, permissions } });
    cache = null;
    return new CustomRoleEntity(record);
  }

  static async findById(id) {
    const record = await prisma.customRole.findUnique({ where: { id } });
    return record ? new CustomRoleEntity(record) : null;
  }

  static async findByName(name) {
    const record = await prisma.customRole.findUnique({ where: { name } });
    return record ? new CustomRoleEntity(record) : null;
  }

  // Small, bounded, admin-managed collection — fetched whole, no pagination
  // (same call as Warehouse.list()'s reasoning).
  static list() {
    return prisma.customRole.findMany({ orderBy: { name: "asc" } });
  }

  // De-dup guard for roles.controller.js's remove() — a role with users still
  // on it can't be deleted (409), same "can't delete what's in use" pattern
  // Customer.hasPortalUser/Product.deactivate-style checks use elsewhere.
  static countUsers(id) {
    return prisma.user.count({ where: { customRoleId: id } });
  }

  static async update(id, { label, permissions }) {
    const record = await prisma.customRole.update({
      where: { id },
      data: { ...(label !== undefined ? { label } : {}), ...(permissions !== undefined ? { permissions } : {}) },
    });
    cache = null;
    return new CustomRoleEntity(record);
  }

  static async delete(id) {
    await prisma.customRole.delete({ where: { id } });
    cache = null;
  }

  // role.middleware.js's PermissionGuard — "does the custom role behind this
  // id grant this specific permission key". Cache-hit is a plain Set lookup;
  // only a cold cache (first request after boot, or right after any role
  // write invalidated it) costs a real query.
  static async hasPermission(customRoleId, permissionKey) {
    if (!customRoleId) return false;
    if (!cache) cache = await loadCache();
    return cache.get(customRoleId)?.has(permissionKey) ?? false;
  }

  // auth.controller.js's `me` — the full grantable-permission list for this
  // user's custom role, so the frontend can drive nav/route/button gating
  // off real data instead of guessing.
  static async permissionsFor(customRoleId) {
    if (!customRoleId) return [];
    if (!cache) cache = await loadCache();
    return [...(cache.get(customRoleId) || [])];
  }
}

module.exports = CustomRole;
