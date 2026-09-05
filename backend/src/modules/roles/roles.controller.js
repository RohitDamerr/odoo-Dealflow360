const asyncHandler = require("../../utils/asyncHandler");
const CustomRole = require("../../models/CustomRole");
const AuditLog = require("../../models/AuditLog");
const ApiError = require("../../utils/ApiError");
const { CUSTOM_ROLE_ELIGIBLE_KEYS } = require("../../config/permissions");

// The 5 real roles + pending are NOT rows in this table — they're the fixed
// Prisma enum, with their own hardcoded business logic (RBAC.md). Surfaced
// here read-only so RolesConfig.jsx can show "here's what already exists"
// alongside the custom roles an admin actually manages through this module.
const SYSTEM_ROLES = [
  { name: "admin", label: "Admin", isSystem: true },
  { name: "sales_rep", label: "Sales Rep", isSystem: true },
  { name: "sales_manager", label: "Sales Manager", isSystem: true },
  { name: "finance_ops", label: "Finance / Ops", isSystem: true },
  { name: "customer_portal", label: "Customer Portal", isSystem: true },
];

class RolesController {
  create = asyncHandler(async (req, res) => {
    const { name, label, permissions } = req.body;

    const existing = await CustomRole.findByName(name);
    if (existing) throw new ApiError(409, `A role named "${name}" already exists`);

    const role = await CustomRole.create({ name, label, permissions });
    await AuditLog.write({ entityType: "CustomRole", entityId: role.id, action: "create", actorId: req.user.id, reason: `permissions: ${permissions.join(", ") || "(none)"}` });
    res.status(201).json({ success: true, data: { role } });
  });

  // Not paginated — same "small, bounded, admin-managed collection, fetch
  // whole" reasoning as Warehouse.list(). System roles are appended so the
  // page can show the complete picture in one call.
  list = asyncHandler(async (req, res) => {
    const customRoles = await CustomRole.list();
    const withCounts = await Promise.all(
      customRoles.map(async (r) => ({ ...r, isSystem: false, userCount: await CustomRole.countUsers(r.id) }))
    );
    res.json({ success: true, data: { systemRoles: SYSTEM_ROLES, customRoles: withCounts, eligiblePermissions: CUSTOM_ROLE_ELIGIBLE_KEYS } });
  });

  update = asyncHandler(async (req, res) => {
    const existing = await CustomRole.findById(req.params.id);
    if (!existing) throw new ApiError(404, "Role not found");

    const role = await CustomRole.update(req.params.id, req.body);
    await AuditLog.write({
      entityType: "CustomRole",
      entityId: role.id,
      action: "update",
      actorId: req.user.id,
      reason: req.body.permissions ? `permissions now: ${req.body.permissions.join(", ") || "(none)"}` : `label -> "${req.body.label}"`,
    });
    res.json({ success: true, data: { role } });
  });

  // Blocked while any user is still assigned — same "can't delete what's in
  // use" posture as Product.deactivate/Customer's portal-user guard, except
  // here it's a hard delete (a CustomRole row has no soft-delete flag, and
  // an unused one has no ongoing meaning worth keeping around).
  remove = asyncHandler(async (req, res) => {
    const existing = await CustomRole.findById(req.params.id);
    if (!existing) throw new ApiError(404, "Role not found");

    const userCount = await CustomRole.countUsers(req.params.id);
    if (userCount > 0) {
      throw new ApiError(409, `${userCount} user(s) still have this role — reassign them first`, undefined, "ROLE_IN_USE");
    }

    await CustomRole.delete(req.params.id);
    await AuditLog.write({ entityType: "CustomRole", entityId: req.params.id, action: "delete", actorId: req.user.id, reason: `"${existing.name}"` });
    res.json({ success: true });
  });
}

module.exports = RolesController;
