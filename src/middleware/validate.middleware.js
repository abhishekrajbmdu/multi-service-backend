const { ZodError } = require('zod');
const ApiResponse = require('../utils/apiResponse');

/**
 * Zod validation middleware factory.
 * Usage: validate(myZodSchema) as route middleware.
 * Validates req.body by default; pass 'params' or 'query' for other sources.
 */
const validate = (schema, source = 'body') => {
  return (req, res, next) => {
    try {
      const parsed = schema.parse(req[source]);
      req[source] = parsed;          // Replace with sanitized/coerced values
      req.validatedBody = parsed;    // Also available as req.validatedBody for clarity
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const errors = err.errors.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        }));
        return ApiResponse.badRequest(res, 'Validation failed', errors);
      }
      next(err);
    }
  };
};

const validateQuery = (schema) => (req, res, next) => {
  try {
    req.validatedQuery = schema.parse(req.query);
    next();
  } catch (err) {
    if (err instanceof ZodError) {
      const errors = err.errors.map((e) => ({ field: e.path.join('.'), message: e.message }));
      return ApiResponse.badRequest(res, 'Invalid query parameters', errors);
    }
    next(err);
  }
};

const validateParams = (schema) => (req, res, next) => {
  try {
    req.validatedParams = schema.parse(req.params);
    next();
  } catch (err) {
    if (err instanceof ZodError) {
      const errors = err.errors.map((e) => ({ field: e.path.join('.'), message: e.message }));
      return ApiResponse.badRequest(res, 'Invalid path parameters', errors);
    }
    next(err);
  }
};

module.exports = { validate, validateQuery, validateParams };
