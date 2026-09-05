const bcrypt = require("bcryptjs");
const { Role } = require("@prisma/client");
const prisma = require("../config/prisma");
const { BCRYPT_SALT_ROUNDS } = require("../config/constants");

// Derived from the Prisma schema's enum (single source of truth — no second,
// hand-typed copy of the role list to drift out of sync with prisma/schema.prisma).
const ROLES = Object.values(Role);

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
    const { passwordHash, customerId, ...safe } = this;
    return this.role === Role.customer_portal ? { ...safe, customerId } : safe;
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

  static async create({ name, email, role, passwordHash, customerId }) {
    const record = await prisma.user.create({ data: { name, email, role, passwordHash, customerId } });
    return new UserEntity(record);
  }

  // Page-based pagination — see ARCHITECTURE.md §8.1. List-shaped projection
  // only (no passwordHash column even selected, not just stripped after).
  // Raw Prisma rows, not UserEntity instances, so customerId is dropped here
  // manually for non-portal rows (same rule as UserEntity.toJSON() above).
  static async list({ skip, take }) {
    const rows = await prisma.user.findMany({
      select: { id: true, name: true, email: true, role: true, customerId: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });
    return rows.map(({ customerId, ...row }) => (row.role === Role.customer_portal ? { ...row, customerId } : row));
  }

  static count() {
    return prisma.user.count();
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
