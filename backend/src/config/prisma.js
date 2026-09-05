const { PrismaClient } = require("@prisma/client");

// Single shared client for the whole process — Prisma manages its own
// connection pool internally, a new PrismaClient per request would exhaust it.
const prisma = new PrismaClient({
  log: process.env.NODE_ENV === "production" ? ["error"] : ["warn", "error"],
});

module.exports = prisma;
