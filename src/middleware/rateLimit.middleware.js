const rateLimit = require('express-rate-limit');
const ApiResponse = require('../utils/apiResponse');

const createLimiter = (windowMinutes, maxRequests, message) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    max: maxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      ApiResponse.error(res, {
        message,
        statusCode: 429,
      });
    },
  });

// OTP request: 5 per 30 min per IP (brute-force protection)
const otpLimiter = createLimiter(30, 5, 'Too many OTP requests. Please wait 30 minutes.');

// Auth routes: 20 per 15 min
const authLimiter = createLimiter(15, 20, 'Too many authentication attempts. Please try again later.');

// General API: 200 per 15 min
const apiLimiter = createLimiter(15, 200, 'Too many requests. Please slow down.');

// Heavy operations (search, map queries): 60 per minute
const searchLimiter = createLimiter(1, 60, 'Too many search requests. Please wait a moment.');

module.exports = {
  otpLimiter,
  authLimiter,
  apiLimiter,
  searchLimiter,
  // Aliases used by auth.router
  otpRateLimiter: otpLimiter,
  authRateLimiter: authLimiter,
};
