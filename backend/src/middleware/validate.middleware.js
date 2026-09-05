const ApiError = require("../utils/ApiError");

// Encapsulates Joi validation — RequestValidator.body(schema) as route middleware.
// Validation errors funnel into the same ErrorHandler as everything else.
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
}

module.exports = RequestValidator;
