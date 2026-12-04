const { ZodError } = require('zod');
const { ApiError } = require('../lib/errors');

const PG_UNIQUE = '23505';
const PG_FOREIGN_KEY = '23503';
const PG_CHECK = '23514';
const PG_NOT_NULL = '23502';
const PG_BAD_TEXT = '22P02';
const PG_RAISE = 'P0001';

function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` } });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = 500;
  let body = { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server.' };

  if (err instanceof ZodError) {
    status = 400;
    body = {
      code: 'VALIDATION_ERROR',
      message: 'Some fields are invalid.',
      details: err.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message })),
    };
  } else if (err instanceof ApiError) {
    status = err.status;
    body = { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) };
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    body = { code: 'INVALID_JSON', message: 'Request body is not valid JSON.' };
  } else if (err.type === 'entity.too.large') {
    status = 413;
    body = { code: 'TOO_LARGE', message: 'Request is too large.' };
  } else if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
    // e.g. 404 from the /uploads static file handler
    status = err.status;
    body = { code: status === 404 ? 'NOT_FOUND' : 'REQUEST_ERROR', message: status === 404 ? 'File not found.' : 'Bad request.' };
  } else if (err.code === PG_UNIQUE) {
    status = 409;
    body = { code: 'DUPLICATE', message: 'A record with the same unique value already exists.', details: { constraint: err.constraint } };
  } else if (err.code === PG_FOREIGN_KEY) {
    status = 400;
    body = { code: 'INVALID_REFERENCE', message: 'A linked record does not exist.', details: { constraint: err.constraint } };
  } else if ([PG_CHECK, PG_NOT_NULL, PG_BAD_TEXT].includes(err.code)) {
    status = 400;
    body = { code: 'INVALID_VALUE', message: 'A value is not allowed.', details: { constraint: err.constraint, column: err.column } };
  } else if (err.code === PG_RAISE) {
    status = 400;
    body = { code: 'RULE_VIOLATION', message: err.message };
  }

  if (status >= 500) console.error(err);
  res.status(status).json({ error: body });
}

module.exports = { notFoundHandler, errorHandler };
