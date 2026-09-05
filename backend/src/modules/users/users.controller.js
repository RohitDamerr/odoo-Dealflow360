const asyncHandler = require("../../utils/asyncHandler");
const User = require("../../models/User");
const CustomRole = require("../../models/CustomRole");
const RoleInvitation = require("../../models/RoleInvitation");
const AuditLog = require("../../models/AuditLog");
const ApiError = require("../../utils/ApiError");
const { ROLE_ASSIGNMENT_MATRIX } = require("../../config/permissions");
const { parsePagination, buildPageMeta } = require("../../utils/pagination");
const { resolveRoleSideEffects } = require("./roleSideEffects");

// Attaches `pendingInvitation` ({role, customRoleId, createdAt} | null) to
// each not-yet-staff row (`pending` OR `customer_portal` — see
// users.controller.js's updateUser) — Users.jsx's invite queue uses this to
// show "already invited" instead of offering the invite controls again. A
// no-op (all null) for any row that's already staff/custom_role.
async function withPendingInvitations(users) {
  const invitableIds = users
    .filter((u) => u.role === User.Role.pending || u.role === User.Role.customer_portal)
    .map((u) => u.id);
  const invitations = await RoleInvitation.findPendingForUsers(invitableIds);
  return users.map((u) => ({
    ...u,
    pendingInvitation: invitations.has(u.id)
      ? { role: invitations.get(u.id).role, customRoleId: invitations.get(u.id).customRoleId, createdAt: invitations.get(u.id).createdAt }
      : null,
  }));
}

// Fine-grained layer behind PermissionGuard.canAny("users:manage",
// "users:assign_role:sales_rep_only") on POST / and PATCH /:id (RBAC.md's
// 3-layer pattern — the route-gate only answers "can this role reach the
// route at all", this answers "how much are they actually allowed to do").
// admin (users:manage) is unrestricted — this only ever enforces anything
// for sales_manager. `targetCurrentRole` is `undefined` for POST / (a brand
// new account has no prior role to restrict by).
function assertSalesRepOnlyAllowed(actor, targetRole, targetCurrentRole) {
  if (actor.role !== User.Role.sales_manager) return;

  if (targetRole !== User.Role.sales_rep) {
    throw new ApiError(403, `Your role can only assign "sales_rep" — not "${targetRole}"`, undefined, "SALES_REP_ONLY");
  }
  if (
    targetCurrentRole !== undefined &&
    targetCurrentRole !== User.Role.sales_rep &&
    targetCurrentRole !== User.Role.pending &&
    targetCurrentRole !== User.Role.customer_portal
  ) {
    // Not "change role to X is blocked" — the account itself is off-limits,
    // any field, the moment its CURRENT role is admin/finance_ops/
    // sales_manager. A sales_manager reassigning it "back to sales_rep"
    // would still be an inappropriate demotion of a privileged account by a
    // non-admin. customer_portal is explicitly allowed alongside pending —
    // both are "not yet staff" starting states (every self-signup lands as
    // customer_portal now, see auth.service.js's signup), and inviting one of
    // them to become sales_rep is exactly the capability this key grants.
    throw new ApiError(403, "You cannot modify an account that isn't already a sales_rep (or a new/customer account)", undefined, "SALES_REP_ONLY");
  }
}

class UsersController {
  // Admin provisions internal roles directly here — self-signup instead
  // always lands as User.Role.pending (auth.service.js's signup) and gets a
  // real role via assignRole below. sales_manager can also reach this now
  // (users:assign_role:sales_rep_only), but only ever with role: "sales_rep"
  // — assertSalesRepOnlyAllowed enforces that server-side, not just by
  // omitting other options from a UI dropdown.
  create = asyncHandler(async (req, res) => {
    const { name, email, role, password, customerId, customRoleId } = req.body;
    assertSalesRepOnlyAllowed(req.user, role);

    if (role === User.Role.custom_role && !(await CustomRole.findById(customRoleId))) {
      throw new ApiError(404, "Custom role not found");
    }

    const existing = await User.findByEmail(email);
    if (existing) throw new ApiError(409, "Email already registered");

    const passwordHash = password ? await User.hashPassword(password) : undefined;
    const user = await User.create({ name, email, role, passwordHash, customerId, customRoleId });
    res.status(201).json({ success: true, data: { user } });
  });

  // Page-based pagination — small, bounded, admin-managed collection.
  // Optional ?role= filter (e.g. "who's currently a sales_manager" audit).
  list = asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.validatedQuery);
    const { role } = req.validatedQuery;

    const [rows, totalCount] = await Promise.all([User.list({ ...pagination, role }), User.count({ role })]);
    const data = await withPendingInvitations(rows);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });

  // GET /users/pending — same shape as list() above, but scoped to the pool
  // of "not yet staff" accounts (legacy `pending` rows AND every
  // `customer_portal` account — every self-signup lands as the latter now,
  // see auth.service.js's signup) and reachable by anyone who can assign a
  // role at all (not just admin — see "users:assign-role" in
  // config/permissions.js), since that's exactly who needs to browse this
  // queue. Optional `?q=` searches name/email/id — this pool can be large
  // once every signup lands here.
  listPending = asyncHandler(async (req, res) => {
    const pagination = parsePagination(req.query);
    const role = [User.Role.pending, User.Role.customer_portal];
    const { q } = req.query;

    const [rows, totalCount] = await Promise.all([
      User.list({ ...pagination, role, q }),
      User.count({ role, q }),
    ]);
    const data = await withPendingInvitations(rows);

    res.json({ success: true, data, meta: buildPageMeta(pagination, totalCount) });
  });

  // PATCH /users/:id/role — offers a pending self-signup a real role.
  // Route-gated coarsely on "users:assign-role" (role.middleware.js); this is
  // the fine-grained layer that checks the SPECIFIC target role against
  // ROLE_ASSIGNMENT_MATRIX[req.user.role] (RBAC.md's 3-layer pattern,
  // matching how approvals:act's per-level check works). Scoped to
  // pending → real role only — this is not a general "change anyone's role"
  // endpoint, deliberately, to keep the blast radius of a compromised
  // sales_rep/finance_ops account limited to brand-new accounts only.
  //
  // Does NOT change the role itself anymore — it creates a RoleInvitation
  // (roleInvitations module) that the target user must accept themselves.
  // The role only actually lands on the User row at accept time
  // (roleInvitations.controller.js, via roleSideEffects.js — same
  // resolution updateUser below uses for an already-active target).
  assignRole = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { role } = req.body;

    const allowedTargets = ROLE_ASSIGNMENT_MATRIX[req.user.role] || [];
    if (!allowedTargets.includes(role)) {
      throw new ApiError(403, `Your role ("${req.user.role}") cannot assign the "${role}" role`, undefined, "ROLE_NOT_ASSIGNABLE");
    }

    const target = await User.findById(id);
    if (!target) throw new ApiError(404, "User not found");
    if (target.role !== User.Role.pending) {
      throw new ApiError(409, "This user's role has already been assigned", undefined, "ROLE_ALREADY_ASSIGNED");
    }

    const invitation = await RoleInvitation.create({ userId: id, role, invitedById: req.user.id });
    await AuditLog.write({ entityType: "user", entityId: id, action: "role_invitation_sent", actorId: req.user.id, reason: `Invited to role "${role}"` });

    res.status(201).json({ success: true, data: { invitation }, message: "Invitation sent — the user must accept it to receive this role." });
  });

  // PATCH /users/:id — admin's ongoing "re-provision anyone" tool (promote a
  // sales_rep to sales_manager, reassign someone to finance_ops, fix a typo'd
  // name/email, etc.), as opposed to assignRole above (pending -> real role
  // only, reachable by non-admin assigners too). For admin (users:manage),
  // any role value is valid here — unlike ROLE_ASSIGNMENT_MATRIX, `admin` IS
  // a valid target role. sales_manager can ALSO reach this now
  // (users:assign_role:sales_rep_only), but assertSalesRepOnlyAllowed pins
  // them to exactly "promote a sales_rep/pending account to sales_rep" (a
  // narrow renaming/no-op case included) — an admin/finance_ops/
  // customer_portal account is off-limits to them entirely, any field.
  // Never touches passwordHash; a role change is only ever the enum column.
  updateUser = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { name, email, role, customRoleId } = req.body;

    const target = await User.findById(id);
    if (!target) throw new ApiError(404, "User not found");
    assertSalesRepOnlyAllowed(req.user, role !== undefined ? role : target.role, target.role);

    if (email && email !== target.email) {
      const existing = await User.findByEmail(email);
      if (existing) throw new ApiError(409, "Email already registered");
    }

    const roleChanging = role !== undefined && role !== target.role;

    // Every self-signup is now a customer_portal account from the start
    // (auth.service.js's signup — no more `pending` landing state for new
    // accounts, though old pending rows still exist and still work here too).
    // Moving OUT of either of these two "not yet staff" states is an
    // invitation the target must accept themselves (see assignRole above for
    // the pending case) — this endpoint reaches both kinds of target (admin's
    // "All Users" -> "Change role" works on any row, not just already-staff
    // ones), so the same interception has to apply here or it'd be a straight
    // bypass of the invite flow. Once the target is already staff (or another
    // custom_role), everything below this branch is untouched — an
    // already-active user's role change stays instant.
    const targetNeedsInvite = target.role === User.Role.pending || target.role === User.Role.customer_portal;
    if (roleChanging && targetNeedsInvite) {
      if (role === User.Role.custom_role && !(await CustomRole.findById(customRoleId))) {
        throw new ApiError(404, "Custom role not found");
      }
      const invitation = await RoleInvitation.create({ userId: id, role, customRoleId, invitedById: req.user.id });
      await AuditLog.write({ entityType: "user", entityId: id, action: "role_invitation_sent", actorId: req.user.id, reason: `Invited to role "${role}"` });
      return res.status(201).json({ success: true, data: { invitation }, message: "Invitation sent — the user must accept it to receive this role." });
    }

    // Never let the platform end up with zero admins — same guard
    // AuthService.bootstrapAdmin's "does an admin already exist" check
    // protects on the way IN, mirrored here on the way OUT.
    if (roleChanging && target.role === User.Role.admin) {
      const adminCount = await User.countByRole(User.Role.admin);
      if (adminCount <= 1) {
        throw new ApiError(409, "Cannot change this user's role — they are the last remaining admin", undefined, "LAST_ADMIN");
      }
    }

    const { customerId, resolvedCustomRoleId } = await resolveRoleSideEffects(target, { role, email, name, customRoleId });

    const updated = await User.update(id, { name, email, role, customerId, customRoleId: resolvedCustomRoleId });

    if (roleChanging) {
      await AuditLog.write({
        entityType: "User",
        entityId: id,
        action: "role_changed",
        actorId: req.user.id,
        reason: `role changed from "${target.role}" to "${role}"`,
      });
    }

    res.json({ success: true, data: { user: updated } });
  });
}

module.exports = UsersController;
