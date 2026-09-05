const Joi = require("joi");

// Prisma's default cuid() ids (e.g. "cmto21gy50001ijwtxphji372") — every module
// validating a foreign-key id (customerId, productId, quotationId, ...) reuses
// this instead of retyping the alphanum/length bounds each time.
const cuidId = Joi.string().alphanum().min(20).max(30);

module.exports = { cuidId };
