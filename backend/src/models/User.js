const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { Role } = require("@prisma/client");
const prisma = require("../config/prisma");
const { BCRYPT_SALT_ROUNDS } = require("../config/constants");

// Derived from the Prisma schema's enum (single source of truth — no second,
// hand-typed copy of the role list to drift out of sync with prisma/schema.prisma).
const ROLES = Object.values(Role);

// The "code" half of displayId — a role tells you what someone can DO, but a
// raw cuid (e.g. "cmtow0jb10000wqwdea04c8wh") tells you nothing at a glance.
// This prefix is exclusive to its role (never reused by another), so
// scanning a list of ids alone tells you every person's role.
const DISPLAY_ID_PREFIXES = {
  [Role.admin]: "ADM",
  [Role.sales_manager]: "SMG",
  [Role.sales_rep]: "SRP",
  [Role.finance_ops]: "FIN",
  [Role.customer_portal]: "CUS",
  [Role.custom_role]: "CRL",
  [Role.pending]: "PND",
};

// 4 random bytes -> 8 uppercase hex chars (~4 billion possibilities per
// role) — collision-safe enough at this app's scale without a DB round-trip
// to check; the column's own @unique constraint is the real backstop.
function generateDisplayId(role) {
  const prefix = DISPLAY_ID_PREFIXES[role] || "USR";
  return `${prefix}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

// Wraps a raw Prisma `user` row so callers keep an object with behavior
// (comparePassword, toJSON) instead of a plain data bag.
class UserEntity {
  constructor(record) {
    Object.assign(this, record);
  }

  comparePassword(plainPassword) {
    if (!this.passwordHash) return Promise.resolve(false);
    return bcrypt.compare(plainPassword, this.passwordHash);
  }

  // res.json() -> JSON.stringify() calls this automatically: the hash never
  // leaves the process. customerId is dropped for every role except
  // customer_portal too — it's only ever meaningful for a portal account
  // (which customer it belongs to); showing `customerId: null` on an admin/
  // sales_rep/sales_manager/finance_ops response is just noise from a column
  // that happens to be nullable on every row.
  toJSON() {
    const { passwordHash, customerId, customRoleId, ...safe } = this;
    if (this.role === Role.customer_portal) return { ...safe, customerId };
    if (this.role === Role.custom_role) return { ...safe, customRoleId };
    return safe;
  }
}

// Static-only class — no instances of `User` itself, only of `UserEntity`.
// Keeps every Prisma call for this table behind one place.
class User {
  static ROLES = ROLES;
  static Role = Role; // e.g. User.Role.sales_rep — avoids bare string literals at call sites

  // Hashes ONLY the plaintext password (+ bcrypt's own per-hash salt) — never
  // concatenate role or any other claim into the input. A hash is one-way by
  // design: nothing about the input (role included) can ever be recovered
  // from the output, so embedding "extra" data in it wouldn't make that data
  // readable later — it would just make the hash non-standard for no benefit.
  // Role visibility for RBAC comes entirely from the JWT payload (see
  // auth.service.js's issueAccessToken), a separate, plain, readable field.
  static hashPassword(plainPassword) {
    return bcrypt.hash(plainPassword, BCRYPT_SALT_ROUNDS);
  }

  static async findByEmail(email) {
    const record = await prisma.user.findUnique({ where: { email } });
    return record ? new UserEntity(record) : null;
  }

  static async findById(id) {
    const record = await prisma.user.findUnique({ where: { id } });
    return record ? new UserEntity(record) : null;
  }

  static async create({ name, email, role, passwordHash, customerId, customRoleId }) {
    const record = await prisma.user.create({
      data: { name, email, role, passwordHash, customerId, customRoleId, displayId: generateDisplayId(role) },
    });
    return new UserEntity(record);
  }

  // `role` accepts either a single value (admin's `?role=` audit filter — an
  // exact match, unchanged) or an array (users.controller.js's listPending,
  // which now pools BOTH legacy `pending` rows and every `customer_portal`
  // account — every self-signup lands as the latter now, see
  // auth.service.js's signup). `q` matches name/email/id, case-insensitive.
  static _where({ role, q }) {
    const where = {};
    if (Array.isArray(role)) where.role = { in: role };
    else if (role) where.role = role;
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { id: { contains: q, mode: "insensitive" } },
      ];
    }
    return where;
  }

  // Page-based pagination — see ARCHITECTURE.md §8.1. List-shaped projection
  // only (no passwordHash column even selected, not just stripped after).
  // Raw Prisma rows, not UserEntity instances, so customerId is dropped here
  // manually for non-portal rows (same rule as UserEntity.toJSON() above).
  static async list({ skip, take, role, q }) {
    const rows = await prisma.user.findMany({
      where: User._where({ role, q }),
      select: { id: true, displayId: true, name: true, email: true, role: true, customerId: true, customRoleId: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });
    return rows.map(({ customerId, customRoleId, ...row }) => {
      if (row.role === Role.customer_portal) return { ...row, customerId };
      if (row.role === Role.custom_role) return { ...row, customRoleId };
      return row;
    });
  }

  static count({ role, q } = {}) {
    return prisma.user.count({ where: User._where({ role, q }) });
  }

  // Generic partial update — never touches passwordHash (no endpoint needs
  // to change a password without the user's own current one, and there
  // isn't one here). Callers: users.controller.js's updateUser (admin's
  // ongoing re-provisioning tool, PATCH /users/:id — role/name/email, any
  // combination) and roleInvitations.controller.js's accept (a role
  // actually landing after the invitee accepts it). `!== undefined` (not
  // truthy) on customerId/customRoleId so a caller can explicitly clear
  // either to `null` without every other caller having to pass it.
  //
  // displayId is regenerated whenever `role` is ACTUALLY changing (checked
  // against the current DB value, not just "was role present in the
  // payload") — so a promoted customer_portal user's id flips from "CUS-..."
  // to whatever their new role's prefix is, but re-sending the same role
  // (e.g. a name-only edit that happens to also pass the unchanged role)
  // doesn't needlessly burn a new random id.
  static async update(id, { name, email, role, customerId, customRoleId }) {
    const data = {};
    if (name !== undefined) data.name = name;
    if (email !== undefined) data.email = email;
    if (role !== undefined) {
      const current = await prisma.user.findUnique({ where: { id }, select: { role: true } });
      if (current && current.role !== role) {
        data.role = role;
        data.displayId = generateDisplayId(role);
      } else {
        data.role = role;
      }
    }
    if (customerId !== undefined) data.customerId = customerId;
    if (customRoleId !== undefined) data.customRoleId = customRoleId;
    const record = await prisma.user.update({ where: { id }, data });
    return new UserEntity(record);
  }

  // The ONE place passwordHash changes outside of account creation — kept as
  // its own dedicated method rather than a field on the generic update()
  // above, so a password change can never be an incidental side effect of
  // some other partial-update call. Only ever called from a verified context
  // (auth.service.js's resetPassword, after PasswordResetToken.consume
  // already validated a single-use token).
  static async updatePassword(id, passwordHash) {
    const record = await prisma.user.update({ where: { id }, data: { passwordHash } });
    return new UserEntity(record);
  }

  // Used only by the one-time bootstrap-admin flow — checks whether an admin
  // already exists, not whether ANY user exists (so a sales_rep who
  // self-signed-up first doesn't permanently lock the real admin out of ever
  // bootstrapping — see auth.service.js's bootstrapAdmin()).
  static countByRole(role) {
    return prisma.user.count({ where: { role } });
  }
}

module.exports = User;
