// More users: a batch of fresh customer_portal signups (same shape
// auth.service.js's signup() produces — own Customer record, no staff
// permissions), then a subset of them promoted to a real staff role via the
// EXACT same invite+accept path roleInvitations.controller.js's accept()
// uses (RoleInvitation row -> resolveRoleSideEffects -> User.update ->
// markAccepted -> audit log) — never a raw role write, and never admin
// (admin is deliberately unreachable through this path, same as production).
require("dotenv").config();
const prisma = require("./config/prisma");
const User = require("./models/User");
const Customer = require("./models/Customer");
const RoleInvitation = require("./models/RoleInvitation");
const AuditLog = require("./models/AuditLog");
const { resolveRoleSideEffects } = require("./modules/users/roleSideEffects");

const NEW_SIGNUPS = 100;
const PROMOTE_COUNT = 30;
const PROMOTABLE_ROLES = ["sales_rep", "sales_manager", "finance_ops"];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

async function main() {
  console.log("Seeding more users...");
  const passwordHash = await User.hashPassword("password123");
  const admin = await prisma.user.findFirst({ where: { role: "admin" } });
  if (!admin) throw new Error("No admin user found to act as inviter");

  // --- 100 fresh customer_portal signups, same shape auth.service.js's signup() produces ---
  const signups = [];
  for (let i = 1; i <= NEW_SIGNUPS; i++) {
    const email = `newsignup${i}@example.com`;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) { signups.push(existing); continue; }
    const customer = await Customer.create({ name: `New Signup ${i}`, email });
    const user = await User.create({ name: `New Signup ${i}`, email, passwordHash, role: User.Role.customer_portal, customerId: customer.id });
    signups.push(user);
  }
  console.log(`Signups: ${signups.length} customer_portal users`);

  // --- Promote a subset via the real invite+accept flow, spread across the 3 promotable roles ---
  const toPromote = [...signups].sort(() => Math.random() - 0.5).slice(0, PROMOTE_COUNT);
  let promoted = 0;
  for (const target of toPromote) {
    const role = pick(PROMOTABLE_ROLES);
    const invitation = await RoleInvitation.create({ userId: target.id, role, customRoleId: null, invitedById: admin.id });

    const { customerId, resolvedCustomRoleId } = await resolveRoleSideEffects(target, { role });
    await User.update(target.id, { role, customerId, customRoleId: resolvedCustomRoleId });
    await RoleInvitation.markAccepted(invitation.id, target.id);
    await AuditLog.write({ entityType: "user", entityId: target.id, action: "role_invitation_accepted", actorId: target.id, reason: `Accepted role "${role}"` });
    promoted++;
  }
  console.log(`Promoted: ${promoted} users across ${PROMOTABLE_ROLES.join("/")} (never admin)`);

  console.log("\nMore-users seed complete.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
