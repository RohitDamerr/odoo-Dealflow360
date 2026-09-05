const bcrypt = require("bcryptjs");
const { Role } = require("@prisma/client");
const prisma = require("../config/prisma");

// Derived from the Prisma schema's enum (single source of truth — no second,
// hand-typed copy of the role list to drift out of sync with prisma/schema.prisma).
const ROLES = Object.values(Role);
const SALT_ROUNDS = 10;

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

  // res.json() -> JSON.stringify() calls this automatically: the hash never leaves the process.
  toJSON() {
    const { passwordHash, ...safe } = this;
    return safe;
  }
}

// Static-only class — no instances of `User` itself, only of `UserEntity`.
// Keeps every Prisma call for this table behind one place.
class User {
  static ROLES = ROLES;
  static Role = Role; // e.g. User.Role.sales_rep — avoids bare string literals at call sites

  static hashPassword(plainPassword) {
    return bcrypt.hash(plainPassword, SALT_ROUNDS);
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
  static list({ skip, take }) {
    return prisma.user.findMany({
      select: { id: true, name: true, email: true, role: true, customerId: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });
  }

  static count() {
    return prisma.user.count();
  }
}

module.exports = User;
