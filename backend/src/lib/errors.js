class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const badRequest = (message, details) => new ApiError(400, 'BAD_REQUEST', message, details);
const unauthorized = (message = 'Please sign in.') => new ApiError(401, 'UNAUTHORIZED', message);
const forbidden = (message = 'You do not have permission to do this.') => new ApiError(403, 'FORBIDDEN', message);
const notFound = (what = 'Record') => new ApiError(404, 'NOT_FOUND', `${what} not found.`);
const conflict = (message, details) => new ApiError(409, 'CONFLICT', message, details);

// Lets async route handlers throw instead of calling next(err).
const wrap = handler => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

module.exports = { ApiError, badRequest, unauthorized, forbidden, notFound, conflict, wrap };
