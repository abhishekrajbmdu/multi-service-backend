const express = require('express');
const router = express.Router();

const { authenticate } = require('../../middleware/auth.middleware');
const { validate } = require('../../middleware/validate.middleware');
const { authRateLimiter, otpRateLimiter } = require('../../middleware/rateLimit.middleware');
const { uploadProfilePhoto } = require('../../middleware/upload.middleware');

const {
  requestOtpSchema,
  verifyOtpSchema,
  refreshTokenSchema,
  updateProfileSchema,
  addAddressSchema,
  updateFcmTokenSchema,
} = require('./auth.schema');

const {
  requestOtp,
  verifyOtp,
  refreshToken,
  logout,
  getMe,
  updateProfile,
  addAddress,
  deleteAddress,
  updateFcmToken,
  updateProfilePhoto,
} = require('./auth.controller');

// ─── Public routes ────────────────────────────────────────────────────────────
router.post('/request-otp', otpRateLimiter, validate(requestOtpSchema), requestOtp);
router.post('/verify-otp', authRateLimiter, validate(verifyOtpSchema), verifyOtp);
router.post('/refresh', validate(refreshTokenSchema), refreshToken);

// ─── Protected routes ─────────────────────────────────────────────────────────
router.use(authenticate); // All routes below require valid JWT

router.get('/me', getMe);
router.post('/logout', logout);
router.patch('/profile', validate(updateProfileSchema), updateProfile);
router.patch('/profile-photo', uploadProfilePhoto.single('photo'), updateProfilePhoto);
router.post('/addresses', validate(addAddressSchema), addAddress);
router.delete('/addresses/:addressId', deleteAddress);
router.put('/fcm-token', validate(updateFcmTokenSchema), updateFcmToken);

module.exports = router;
