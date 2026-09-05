const { DealHealthAlertType, DealHealthAlertStatus } = require("@prisma/client");
const prisma = require("../config/prisma");

class DealHealthAlertEntity {
  constructor(record) {
    Object.assign(this, record);
  }
}

class DealHealthAlert {
  static TYPES = Object.values(DealHealthAlertType);
  static Type = DealHealthAlertType;
  static STATUSES = Object.values(DealHealthAlertStatus);
  static Status = DealHealthAlertStatus;

  static create({ quotationId, type, detail }) {
    return prisma.dealHealthAlert.create({ data: { quotationId, type, detail } });
  }

  // De-dup check — dealHealth.service.js's scan shouldn't create a second
  // open alert for the same quotation+type every time it runs.
  static findOpenFor(quotationId, type) {
    return prisma.dealHealthAlert.findFirst({
      where: { quotationId, type, status: { not: DealHealthAlertStatus.resolved } },
    });
  }

  static _where({ status } = {}) {
    return status ? { status } : {};
  }

  static list({ skip, take, status }) {
    return prisma.dealHealthAlert.findMany({
      where: this._where({ status }),
      include: { quotation: { select: { customerName: true, repId: true, status: true } } },
      orderBy: { createdAt: "desc" },
      skip,
      take,
    });
  }

  static count({ status } = {}) {
    return prisma.dealHealthAlert.count({ where: this._where({ status }) });
  }

  static async updateStatus(id, status) {
    const record = await prisma.dealHealthAlert.update({ where: { id }, data: { status } });
    return new DealHealthAlertEntity(record);
  }
}

module.exports = DealHealthAlert;
