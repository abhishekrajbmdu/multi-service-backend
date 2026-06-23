const jwt = require('jsonwebtoken');
const User = require('../modules/auth/auth.model');
const ApiResponse = require('../utils/apiResponse');
const logger = require('../utils/logger');

/**
 * Verify JWT access token from Authorization: Bearer <token> header.
 * Attaches decoded user to req.user.
 */
const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return ApiResponse.unauthorized(res, 'Access token required');
    }

    const token = authHeader.split(' ')[1];
    let decoded;

    try {
      decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return ApiResponse.unauthorized(res, 'Access token expired');
      }
      return ApiResponse.unauthorized(res, 'Invalid access token');
    }

    const user = await User.findById(decoded.userId).select('-__v');
    if (!user) {
      return ApiResponse.unauthorized(res, 'User not found');
    }

    if (user.isBanned) {
      return ApiResponse.forbidden(res, 'Your account has been suspended');
    }

    req.user = user;
    next();
  } catch (error) {
    logger.error(`Auth middleware error: ${error.message}`);
    next(error);
  }
};

/**
 * Role-based authorization. Pass allowed roles as arguments.
 * Usage: authorize('admin', 'vendor')
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return ApiResponse.unauthorized(res);
    }
    if (!roles.includes(req.user.role)) {
      return ApiResponse.forbidden(res, `Role '${req.user.role}' is not allowed to access this resource`);
    }
    next();
  };
};

/**
 * Optional auth — attaches user if token present, continues regardless.
 */
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
      req.user = await User.findById(decoded.userId).select('-__v');
    }
    next();
  } catch {
    next(); // Silently continue without auth
  }
};

module.exports = { authenticate, authorize, optionalAuth };
