const express = require('express');
const router = express.Router();

const { authenticate, authorize } = require('../../middleware/auth.middleware');
const { validate, validateQuery } = require('../../middleware/validate.middleware');

const {
  getUsersSchema,
  updateUserSchema,
  getDashboardSchema,
  getOrdersSchema,
} = require('./admin.schema');

const {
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
} = require('./admin.controller');

// ─── Public admin auth (email-based OTP) ─────────────────────────────────────
router.post('/auth/request-otp', adminRequestOtp);
router.post('/auth/verify-otp', adminVerifyOtp);

// ─── All routes below require admin role ─────────────────────────────────────
router.use(authenticate, authorize('admin'));

// ─── User management ─────────────────────────────────────────────────────────
router.get('/users', validateQuery(getUsersSchema), getUsers);
router.get('/users/:userId', getUserById);
router.patch('/users/:userId', validate(updateUserSchema), updateUser);

// ─── Drivers ─────────────────────────────────────────────────────────────────
router.get('/drivers', validateQuery(getUsersSchema), getDrivers);

// ─── Orders ──────────────────────────────────────────────────────────────────
router.get('/orders', validateQuery(getOrdersSchema), getOrders);

// ─── Dashboard ───────────────────────────────────────────────────────────────
router.get('/dashboard', getDashboard);
router.get('/dashboard/user-growth', validateQuery(getDashboardSchema), getUserGrowth);

// ─── Recent users ────────────────────────────────────────────────────────────
router.get('/recent-users', getRecentUsers);

module.exports = router;
