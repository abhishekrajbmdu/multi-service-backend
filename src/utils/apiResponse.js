/**
 * Standard API response wrapper for all endpoints.
 * All responses follow the shape: { success, message, data, pagination? }
 */

class ApiResponse {
  static success(res, { message = 'Success', data = null, statusCode = 200, pagination = null } = {}) {
    const response = { success: true, message, data };
    if (pagination) response.pagination = pagination;
    return res.status(statusCode).json(response);
  }

  static created(res, { message = 'Created successfully', data = null } = {}) {
    return res.status(201).json({ success: true, message, data });
  }

  static error(res, { message = 'Internal server error', statusCode = 500, errors = null } = {}) {
    const response = { success: false, message };
    if (errors) response.errors = errors;
    return res.status(statusCode).json(response);
  }

  static notFound(res, message = 'Resource not found') {
    return res.status(404).json({ success: false, message });
  }

  static unauthorized(res, message = 'Unauthorized access') {
    return res.status(401).json({ success: false, message });
  }

  static forbidden(res, message = 'Access forbidden') {
    return res.status(403).json({ success: false, message });
  }

  static badRequest(res, message = 'Bad request', errors = null) {
    const response = { success: false, message };
    if (errors) response.errors = errors;
    return res.status(400).json(response);
  }

  static paginate({ data, total, page, limit }) {
    return {
      data,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    };
  }
}

module.exports = ApiResponse;
