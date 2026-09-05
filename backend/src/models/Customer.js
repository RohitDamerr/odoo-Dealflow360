const { CustomerTier } = require("@prisma/client");
const prisma = require("../config/prisma");

// Derived from the Prisma schema's enum (single source of truth — no second,
// hand-typed copy of the tier list to drift out of sync with prisma/schema.prisma).
const TIERS = Object.values(CustomerTier);

class CustomerEntity {
  constructor(record) {
    Object.assign(this, record);
  }
}

class Customer {
  static TIERS = TIERS;
  static Tier = CustomerTier; // e.g. Customer.Tier.gold — avoids bare string literals at call sites

  static async create({ name, email, tier }) {
    const record = await prisma.customer.create({ data: { name, email, tier } });
    return new CustomerEntity(record);
  }

  static async findById(id) {
    const record = await prisma.customer.findUnique({ where: { id } });
    return record ? new CustomerEntity(record) : null;
  }

  static async findByEmail(email) {
    const record = await prisma.customer.findUnique({ where: { email } });
    return record ? new CustomerEntity(record) : null;
  }

  static _where({ q }) {
    return q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } : {};
  }

  static list({ skip, take, q }) {
    return prisma.customer.findMany({ where: this._where({ q }), orderBy: { name: "asc" }, skip, take });
  }

  static count({ q } = {}) {
    return prisma.customer.count({ where: this._where({ q }) });
  }

  static async update(id, data) {
    const record = await prisma.customer.update({ where: { id }, data });
    return new CustomerEntity(record);
  }

  // Has a customer_portal User already been provisioned for this customer?
  // Used to guard against inviting the same customer twice.
  static hasPortalUser(id) {
    return prisma.user.findFirst({ where: { customerId: id, role: "customer_portal" } });
  }
}

module.exports = Customer;
