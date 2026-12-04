const { z } = require('zod');

// Frontend forms send '' for empty fields; treat that as null.
const blankToNull = value => {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  }
  return value;
};

// Optional text field: '' -> null, trimmed, max length.
const text = (max = 255) => z.preprocess(blankToNull, z.string().max(max).nullable().optional());

// Required text field.
const requiredText = (max = 255) =>
  z.preprocess(blankToNull, z.string({ required_error: 'Required', invalid_type_error: 'Required' }).min(1).max(max));

// Numbers typed into forms may arrive as "2.6%", "$25,000", "" ...
const toNumber = value => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value === 'string') {
    const cleaned = value.replace(/[$,%\s]/g, '');
    return cleaned === '' ? null : Number(cleaned);
  }
  return value;
};

const number = ({ min, max } = {}) => {
  let schema = z.number({ invalid_type_error: 'Must be a number' }).finite();
  if (min !== undefined) schema = schema.min(min);
  if (max !== undefined) schema = schema.max(max);
  return z.preprocess(toNumber, schema.nullable().optional());
};

const integer = ({ min, max } = {}) => {
  let schema = z.number({ invalid_type_error: 'Must be a whole number' }).int();
  if (min !== undefined) schema = schema.min(min);
  if (max !== undefined) schema = schema.max(max);
  return z.preprocess(toNumber, schema.nullable().optional());
};

const email = () => z.preprocess(blankToNull, z.string().email('Invalid email').max(254).nullable().optional());

const uuid = () => z.preprocess(blankToNull, z.string().uuid('Invalid id').nullable().optional());

const oneOf = values => z.preprocess(blankToNull, z.enum(values).optional());

// Express middleware: validate req[where] and replace it with the parsed value.
function validate(schema, where = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[where] ?? {});
    if (!result.success) return next(result.error);
    if (where === 'query') req.validQuery = result.data;
    else req[where] = result.data;
    next();
  };
}

module.exports = { z, text, requiredText, number, integer, email, uuid, oneOf, validate, blankToNull };
