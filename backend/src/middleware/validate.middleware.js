const ApiError = require("../utils/ApiError");

// Generic Joi validator — validate(schema) as route middleware.
// Joi errors funnel into the same errorHandler as everything else (ARCHITECTURE.md's
// earlier note: don't build a second error path for validation).
const validate = (schema) => (req, res, next) => {
  const { error, value } = schema.validate(req.body, { abortEarly: false, stripUnknown: true });
  if (error) {
    const errors = error.details.map((d) => d.message);
    throw new ApiError(400, "Validation failed", errors);
  }
  req.body = value;
  next();
};

module.exports = validate;
