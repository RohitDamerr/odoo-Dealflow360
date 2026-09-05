const ApiError = require("../utils/ApiError");

// Fallback errorCode per statusCode — used whenever the thrown ApiError didn't
// set a more specific `code` itself. Single source of truth so every error
// response has a machine-readable code, not just a human message.
const DEFAULT_ERROR_CODES = {
  400: "VALIDATION_ERROR",
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  500: "INTERNAL_ERROR",
};

// Registered LAST in app.js, after all routes — the one place every error
// (validation, RBAC, business-rule, unexpected 500) turns into a response.
// Static method (not instance) so it stays a plain 4-arg function — that arity
// is how Express recognizes error-handling middleware.
class ErrorHandler {
  static handle(err, req, res, next) {
    const statusCode = err instanceof ApiError ? err.statusCode : err.statusCode || 500;

    if (process.env.NODE_ENV !== "production" && !(err instanceof ApiError)) {
      console.error(err); // unexpected errors: log full stack in dev, never in prod responses
    }

    res.status(statusCode).json({
      success: false,
      errorCode: err.code || DEFAULT_ERROR_CODES[statusCode] || "ERROR",
      message: err.message || "Internal Server Error",
      errors: err.errors || undefined,
    });
  }
}

module.exports = ErrorHandler;
