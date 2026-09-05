class ApiError extends Error {
  // `code` is optional — a specific machine-readable errorCode for cases where
  // the generic per-statusCode default (error.middleware.js's DEFAULT_ERROR_CODES)
  // isn't precise enough (e.g. "REFRESH_TOKEN_INVALID" vs a generic "UNAUTHENTICATED").
  constructor(statusCode, message, errors, code) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
    this.code = code;
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = ApiError;
