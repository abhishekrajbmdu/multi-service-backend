const { asyncHandler } = require('../../middleware/error.middleware');
const ApiResponse = require('../../utils/apiResponse');
const authService = require('./auth.service');

/**
 * POST /api/v1/auth/request-otp
 * Public — send OTP to phone number.
 */
const requestOtp = asyncHandler(async (req, res) => {
  const result = await authService.requestOtp(req.validatedBody);
  return ApiResponse.success(res, {
    message: result.message,
    data: {
      isNewUser: result.isNewUser,
      expiresInMinutes: result.expiresInMinutes,
    },
  });
});

/**
 * POST /api/v1/auth/verify-otp
 * Public — verify OTP and issue JWT pair.
 */
const verifyOtp = asyncHandler(async (req, res) => {
  const result = await authService.verifyOtp(req.validatedBody);
  return ApiResponse.success(res, {
    message: 'Authenticated successfully',
    data: result,
  });
});

/**
 * POST /api/v1/auth/refresh
 * Public — rotate refresh token and return new access token.
 */
const refreshToken = asyncHandler(async (req, res) => {
  const { refreshToken } = req.validatedBody;
  const result = await authService.refreshAccessToken(refreshToken);
  return ApiResponse.success(res, { data: result });
});

/**
 * POST /api/v1/auth/logout
 * Private — invalidate refresh token for this device (or all devices).
 */
const logout = asyncHandler(async (req, res) => {
  const refreshToken = req.body.refreshToken; // Optional — omit to log out all devices
  await authService.logout(req.user._id, refreshToken);
  return ApiResponse.success(res, { message: 'Logged out successfully' });
});

/**
 * GET /api/v1/auth/me
 * Private — return current user profile.
 */
const getMe = asyncHandler(async (req, res) => {
  return ApiResponse.success(res, {
    data: authService.sanitizeUser(req.user),
  });
});

/**
 * PATCH /api/v1/auth/profile
 * Private — update name, email, language preference, etc.
 */
const updateProfile = asyncHandler(async (req, res) => {
  const updated = await authService.updateProfile(req.user._id, req.validatedBody);
  return ApiResponse.success(res, {
    message: 'Profile updated',
    data: updated,
  });
});

/**
 * POST /api/v1/auth/addresses
 * Private — add a saved address.
 */
const addAddress = asyncHandler(async (req, res) => {
  const addresses = await authService.addSavedAddress(req.user._id, req.validatedBody);
  return ApiResponse.success(res, {
    message: 'Address saved',
    data: addresses,
  });
});

/**
 * DELETE /api/v1/auth/addresses/:addressId
 * Private — remove a saved address.
 */
const deleteAddress = asyncHandler(async (req, res) => {
  const User = require('./auth.model');
  await User.findByIdAndUpdate(req.user._id, {
    $pull: { savedAddresses: { _id: req.params.addressId } },
  });
  return ApiResponse.success(res, { message: 'Address removed' });
});

/**
 * PUT /api/v1/auth/fcm-token
 * Private — register/update FCM token for push notifications.
 */
const updateFcmToken = asyncHandler(async (req, res) => {
  await authService.updateFcmToken(req.user._id, req.validatedBody.fcmToken);
  return ApiResponse.success(res, { message: 'FCM token registered' });
});

/**
 * PATCH /api/v1/auth/profile-photo
 * Private — update profile photo after Cloudinary upload.
 * Expects multer to have uploaded the file and attached req.file (Cloudinary result).
 */
const updateProfilePhoto = asyncHandler(async (req, res) => {
  if (!req.file) {
    return ApiResponse.badRequest(res, 'No image uploaded');
  }

  const User = require('./auth.model');
  const user = await User.findByIdAndUpdate(
    req.user._id,
    {
      profilePhoto: {
        url: req.file.path,       // Cloudinary secure URL
        publicId: req.file.filename, // Cloudinary public_id
      },
    },
    { new: true }
  );

  return ApiResponse.success(res, {
    message: 'Profile photo updated',
    data: { profilePhoto: user.profilePhoto },
  });
});

module.exports = {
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
};
