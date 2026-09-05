const ApiError = require("../utils/ApiError");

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
      message: err.message || "Internal Server Error",
      errors: err.errors || undefined,
    });
  }
}

module.exports = ErrorHandler;
