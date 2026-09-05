const Customer = require("../../models/Customer");
const CustomRole = require("../../models/CustomRole");
const User = require("../../models/User");
const ApiError = require("../../utils/ApiError");

// Shared by users.controller.js's updateUser (already-active target) and
// roleInvitations.controller.js's accept (pending target, applied at the
// moment the invitee accepts) — the two places a role actually lands on a
// User row. Resolves the two fields that depend on WHICH role is landing:
// customerId (reuse-or-create a Customer by email, only for customer_portal)
// and customRoleId (validated against a real CustomRole row, only for
// custom_role) — `undefined` for either means "leave the column as-is".
async function resolveRoleSideEffects(target, { role, email, name, customRoleId }) {
  const roleChanging = role !== undefined && role !== target.role;

  let customerId;
  if (roleChanging && role === User.Role.customer_portal) {
    const customer = (await Customer.findByEmail(email || target.email)) || (await Customer.create({ name: name || target.name, email: email || target.email }));
    customerId = customer.id;
  } else if (roleChanging && target.role === User.Role.customer_portal) {
    customerId = null;
  }

  let resolvedCustomRoleId;
  if (role === User.Role.custom_role) {
    const customRole = await CustomRole.findById(customRoleId);
    if (!customRole) throw new ApiError(404, "Custom role not found");
    resolvedCustomRoleId = customRoleId;
  } else if (roleChanging && target.role === User.Role.custom_role) {
    resolvedCustomRoleId = null;
  }

  return { customerId, resolvedCustomRoleId };
}

module.exports = { resolveRoleSideEffects };
