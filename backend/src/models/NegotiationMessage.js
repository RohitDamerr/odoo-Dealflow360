const { NegotiationMessageType } = require("@prisma/client");
const prisma = require("../config/prisma");

class NegotiationMessage {
  static TYPES = Object.values(NegotiationMessageType);
  static Type = NegotiationMessageType;

  static create({ quotationId, quotationLineId, type, comment, counterDiscountPercent, authorRole }, client = prisma) {
    return client.negotiationMessage.create({
      data: { quotationId, quotationLineId, type, comment, counterDiscountPercent, authorRole },
    });
  }

  // Ordered thread for one quotation — always read as a whole conversation,
  // never queried standalone (DATA_LAYER.md's rule, still applies).
  static findByQuotationId(quotationId) {
    return prisma.negotiationMessage.findMany({ where: { quotationId }, orderBy: { createdAt: "asc" } });
  }
}

module.exports = NegotiationMessage;
