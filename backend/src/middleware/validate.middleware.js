const ApiError = require("../utils/ApiError");

// Encapsulates Joi validation — RequestValidator.body/query(schema) as route
// middleware. Validation errors funnel into the same ErrorHandler as everything
// else. query() is what makes ARCHITECTURE.md §8.2's whitelisting real: an
// unlisted filter/sort key is rejected (400), not silently passed through to Prisma.
class RequestValidator {
  static body(schema) {
    return (req, res, next) => {
      const { error, value } = schema.validate(req.body, { abortEarly: false, stripUnknown: true });
      if (error) {
        const errors = error.details.map((d) => d.message);
        throw new ApiError(400, "Validation failed", errors);
      }
      req.body = value;
      next();
    };
  }

  static query(schema) {
    return (req, res, next) => {
      // No stripUnknown here (unlike body()) — an unlisted filter/sort key must
      // be REJECTED, not silently dropped, so a typo'd or unindexed field never
      // quietly reaches the query layer. See ARCHITECTURE.md §8.2.
      const { error, value } = schema.validate(req.query, { abortEarly: false });
      if (error) {
        const errors = error.details.map((d) => d.message);
        throw new ApiError(400, "Validation failed", errors);
      }
      // Express 5's req.query is a getter that recomputes fresh on every
      // access (confirmed empirically — even an in-place mutation doesn't
      // survive to the next read), so there is no way to hand the coerced/
      // validated value back through req.query itself. Controllers must read
      // req.validatedQuery instead of req.query for any query-validated route.
      req.validatedQuery = value;
      next();
    };
  }
}

module.exports = RequestValidator;
