// Wraps an async route/middleware so a rejected promise reaches errorHandler via next(err),
// instead of every controller needing its own try/catch.
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = asyncHandler;
