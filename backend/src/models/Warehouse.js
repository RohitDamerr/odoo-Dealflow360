const prisma = require("../config/prisma");

class WarehouseEntity {
  constructor(record) {
    Object.assign(this, record);
  }
}

class Warehouse {
  static async create({ name, shippingCostWeight }) {
    const record = await prisma.warehouse.create({ data: { name, shippingCostWeight } });
    return new WarehouseEntity(record);
  }

  static async findById(id) {
    const record = await prisma.warehouse.findUnique({ where: { id } });
    return record ? new WarehouseEntity(record) : null;
  }

  // Small, bounded, admin-managed collection — always fetched whole
  // (ARCHITECTURE.md §4b), no pagination needed.
  static list() {
    return prisma.warehouse.findMany({ where: { isActive: true }, orderBy: { name: "asc" } });
  }

  static async update(id, data) {
    const record = await prisma.warehouse.update({ where: { id }, data });
    return new WarehouseEntity(record);
  }

  static async deactivate(id) {
    const record = await prisma.warehouse.update({ where: { id }, data: { isActive: false } });
    return new WarehouseEntity(record);
  }
}

module.exports = Warehouse;
