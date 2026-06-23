const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { asyncHandler } = require('../../middleware/error.middleware');
const ApiResponse = require('../../utils/apiResponse');
const adminService = require('./admin.service');
const User = require('../auth/auth.model');
const { sendOtpEmail } = require('../../utils/emailService');
const logger = require('../../utils/logger');

const OTP_EXPIRY_MINUTES = 30;
const OTP_EXPIRY_MS = OTP_EXPIRY_MINUTES * 60 * 1000;

/**
 * POST /api/v1/admin/auth/request-otp
 * Public — send OTP to the given email if it belongs to an admin account.
 * We always respond with success to avoid leaking whether an email exists.
 */
const adminRequestOtp = asyncHandler(async (req, res) => {
  const { email } = req.body;
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    return ApiResponse.badRequest(res, 'Enter a valid email address');
  }

  const user = await User.findOne({ email: email.toLowerCase().trim(), role: 'admin' })
    .select('+otp +otpExpiry +otpAttempts +otpLockedUntil');

  if (user) {
    if (user.otpLockedUntil && user.otpLockedUntil > new Date()) {
      const mins = Math.ceil((user.otpLockedUntil - new Date()) / 60000);
      return ApiResponse.error(res, { message: `Too many attempts. Try again in ${mins} minute(s).`, statusCode: 429 });
    }

    if (user.otpExpiry) {
      const otpCreatedAt = user.otpExpiry.getTime() - OTP_EXPIRY_MS;
      const secondsSinceSent = (Date.now() - otpCreatedAt) / 1000;
      if (secondsSinceSent < 90) {
        const wait = Math.ceil(90 - secondsSinceSent);
        return ApiResponse.error(res, {
          message: `OTP already sent to ${email}. Please wait ${wait} second(s) before requesting again.`,
          statusCode: 429,
        });
      }
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    user.otp = crypto.createHash('sha256').update(otp).digest('hex');
    user.otpExpiry = new Date(Date.now() + OTP_EXPIRY_MS);
    user.otpAttempts = 0;
    await user.save();

    try {
      await sendOtpEmail(email, otp);
    } catch (err) {
      logger.error(`Admin OTP email failed: ${err.message}`);
    }
  }

  return ApiResponse.success(res, {
    message: 'If that email is registered as admin, an OTP has been sent.',
    data: { expiresInMinutes: OTP_EXPIRY_MINUTES },
  });
});

/**
 * POST /api/v1/admin/auth/verify-otp
 * Public — verify OTP for admin email login and return JWT pair.
 */
const adminVerifyOtp = asyncHandler(async (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) return ApiResponse.badRequest(res, 'Email and OTP are required');

  const user = await User.findOne({ email: email.toLowerCase().trim(), role: 'admin' })
    .select('+otp +otpExpiry +otpAttempts +otpLockedUntil +refreshTokens');

  if (!user || !user.otp) {
    return ApiResponse.error(res, { message: 'Invalid or expired OTP.', statusCode: 400 });
  }

  if (user.otpLockedUntil && user.otpLockedUntil > new Date()) {
    const mins = Math.ceil((user.otpLockedUntil - new Date()) / 60000);
    return ApiResponse.error(res, { message: `Account locked. Try again in ${mins} minute(s).`, statusCode: 429 });
  }

  if (!user.otpExpiry || user.otpExpiry < new Date()) {
    return ApiResponse.error(res, { message: 'OTP has expired. Please request a new one.', statusCode: 400 });
  }

  const hash = crypto.createHash('sha256').update(String(otp)).digest('hex');
  if (hash !== user.otp) {
    user.otpAttempts += 1;
    if (user.otpAttempts >= 5) {
      user.otpLockedUntil = new Date(Date.now() + 30 * 60 * 1000);
      user.otp = undefined;
      user.otpExpiry = undefined;
    }
    await user.save();
    const left = 5 - user.otpAttempts;
    return ApiResponse.error(res, {
      message: left > 0 ? `Incorrect OTP. ${left} attempt(s) remaining.` : 'Account locked for 30 minutes.',
      statusCode: 400,
    });
  }

  user.otp = undefined;
  user.otpExpiry = undefined;
  user.otpAttempts = 0;
  user.otpLockedUntil = undefined;
  user.lastActive = new Date();

  const accessToken = jwt.sign(
    { userId: user._id, role: user.role },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: '15m', issuer: 'ruralconnect', audience: 'ruralconnect-app' }
  );
  const refreshToken = jwt.sign(
    { userId: user._id },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: '30d', issuer: 'ruralconnect', audience: 'ruralconnect-app' }
  );

  user.refreshTokens = user.refreshTokens || [];
  user.refreshTokens.push({ token: refreshToken, deviceInfo: 'admin-panel', expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) });
  await user.save();

  logger.info(`Admin ${user._id} authenticated via email`);

  return ApiResponse.success(res, {
    message: 'Authenticated successfully',
    data: {
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        email: user.email,
        name: user.name,
        role: user.role,
        phone: user.phone,
      },
    },
  });
});

/**
 * GET /api/v1/admin/drivers
 * Admin — paginated driver list.
 */
const getDrivers = asyncHandler(async (req, res) => {
  const result = await adminService.getDrivers(req.validatedQuery || req.query);
  return ApiResponse.success(res, { message: 'Drivers retrieved', data: result.data, pagination: result.pagination });
});

/**
 * GET /api/v1/admin/orders
 * Admin — paginated order list.
 */
const getOrders = asyncHandler(async (req, res) => {
  const result = await adminService.getOrders(req.validatedQuery || req.query);
  return ApiResponse.success(res, { message: 'Orders retrieved', data: result.data, pagination: result.pagination });
});

/**
 * GET /api/v1/admin/users
 * Admin — paginated user list with filters.
 */
const getUsers = asyncHandler(async (req, res) => {
  const result = await adminService.getUsers(req.validatedQuery);
  return ApiResponse.success(res, {
    message: 'Users retrieved',
    data: result.data,
    pagination: result.pagination,
  });
});

/**
 * GET /api/v1/admin/users/:userId
 * Admin — single user with full details.
 */
const getUserById = asyncHandler(async (req, res) => {
  const user = await adminService.getUserById(req.params.userId);
  return ApiResponse.success(res, { data: user });
});

/**
 * PATCH /api/v1/admin/users/:userId
 * Admin — update user (ban/unban/role change).
 */
const updateUser = asyncHandler(async (req, res) => {
  const user = await adminService.updateUser(req.params.userId, req.validatedBody);
  return ApiResponse.success(res, {
    message: 'User updated',
    data: user,
  });
});

/**
 * GET /api/v1/admin/dashboard
 * Admin — aggregate dashboard stats.
 */
const getDashboard = asyncHandler(async (req, res) => {
  const stats = await adminService.getDashboardStats();
  return ApiResponse.success(res, { data: stats });
});

/**
 * GET /api/v1/admin/dashboard/user-growth
 * Admin — daily user registration counts for charts.
 */
const getUserGrowth = asyncHandler(async (req, res) => {
  const { startDate, endDate } = req.validatedQuery || {};
  const growth = await adminService.getUserGrowth(startDate, endDate);
  return ApiResponse.success(res, { data: growth });
});

/**
 * GET /api/v1/admin/recent-users
 * Admin — latest registered users.
 */
const getRecentUsers = asyncHandler(async (req, res) => {
  const limit = parseInt(req.query.limit) || 10;
  const users = await adminService.getRecentUsers(limit);
  return ApiResponse.success(res, { data: users });
});

module.exports = {
  getUsers,
  getUserById,
  updateUser,
  getDrivers,
  getOrders,
  getDashboard,
  getUserGrowth,
  getRecentUsers,
  adminRequestOtp,
  adminVerifyOtp,
};

