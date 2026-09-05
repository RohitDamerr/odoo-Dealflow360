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
}

module.exports = Customer;
