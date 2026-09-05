const { RecurringCycle } = require("@prisma/client");
const prisma = require("../config/prisma");

class ProductEntity {
  constructor(record) {
    Object.assign(this, record);
  }
}

class Product {
  // Derived from the Prisma schema's enum — same single-source-of-truth rule as User.ROLES/Customer.TIERS.
  static RECURRING_CYCLES = Object.values(RecurringCycle);
  static RecurringCycle = RecurringCycle;

  static async create({ variants, ...data }) {
    const record = await prisma.product.create({
      data: { ...data, variants: variants?.length ? { create: variants } : undefined },
      include: { variants: true },
    });
    return new ProductEntity(record);
  }

  static async findById(id) {
    const record = await prisma.product.findUnique({ where: { id }, include: { variants: true, priceLists: true } });
    return record ? new ProductEntity(record) : null;
  }

  // Batch lookup for quotation-line pricing (services/pricing.service.js) —
  // one query for every line's product instead of N.
  static findManyByIds(ids) {
    return prisma.product.findMany({ where: { id: { in: ids } } });
  }

  static _where({ category, q }) {
    return {
      isActive: true,
      ...(category ? { category } : {}),
      ...(q
        ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }] }
        : {}),
    };
  }

  // List-shaped projection (ARCHITECTURE.md §8.3) — no variants/priceLists on the list screen.
  static list({ skip, take, category, q }) {
    return prisma.product.findMany({
      where: this._where({ category, q }),
      select: {
        id: true, name: true, category: true, price: true, unit: true,
        taxPercent: true, isSubscription: true, isActive: true, createdAt: true,
      },
      orderBy: [{ category: "asc" }, { name: "asc" }],
      skip,
      take,
    });
  }

  static count({ category, q } = {}) {
    return prisma.product.count({ where: this._where({ category, q }) });
  }

  // variants, when provided, replace the product's whole variant set —
  // matches the mockup's "edit the whole variants table" UI, one nested write.
  static async update(id, { variants, ...data }) {
    const record = await prisma.product.update({
      where: { id },
      data: { ...data, ...(variants ? { variants: { deleteMany: {}, create: variants } } : {}) },
      include: { variants: true },
    });
    return new ProductEntity(record);
  }

  static async deactivate(id) {
    const record = await prisma.product.update({ where: { id }, data: { isActive: false } });
    return new ProductEntity(record);
  }
}

module.exports = Product;
