const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('./auth.model');
const { generateOTP, sendOTP } = require('../../utils/smsService');
const { sendOtpEmail } = require('../../utils/emailService');
const logger = require('../../utils/logger');

const OTP_EXPIRY_MINUTES = 30;
const MAX_OTP_ATTEMPTS = 5;
const OTP_LOCKOUT_MINUTES = 30;
const MAX_REFRESH_TOKENS_PER_USER = 5;
const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY = '30d';
const REFRESH_TOKEN_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;

// ─── Token helpers ────────────────────────────────────────────────────────────

const generateAccessToken = (userId, role) => {
  return jwt.sign({ userId, role }, process.env.JWT_ACCESS_SECRET, {
    expiresIn: ACCESS_TOKEN_EXPIRY,
    issuer: 'ruralconnect',
    audience: 'ruralconnect-app',
  });
};

const generateRefreshToken = (userId) => {
  const token = jwt.sign({ userId }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: REFRESH_TOKEN_EXPIRY,
    issuer: 'ruralconnect',
    audience: 'ruralconnect-app',
  });
  return token;
};

// ─── OTP Request ─────────────────────────────────────────────────────────────

const requestOtp = async ({ phone, email, role, deviceInfo }) => {
  // Find or create user
  const normalizedEmail = email ? email.toLowerCase().trim() : undefined;
  const lookup = normalizedEmail ? { email: normalizedEmail } : { phone };
  let user = await User.findOne(lookup)
    .select('+otp +otpExpiry +otpAttempts +otpLockedUntil');

  const isNewUser = !user;

  if (user) {
    // Check lockout
    if (user.otpLockedUntil && user.otpLockedUntil > new Date()) {
      const secondsLeft = Math.ceil((user.otpLockedUntil - new Date()) / 1000);
      const minutesLeft = Math.ceil(secondsLeft / 60);
      throw Object.assign(new Error(`Too many attempts. Try again in ${minutesLeft} minute(s).`), {
        statusCode: 429,
      });
    }

    // Rate limit: don't send if an OTP was sent < 90 seconds ago
    if (user.otpExpiry) {
      const otpCreatedAt = user.otpExpiry.getTime() - OTP_EXPIRY_MINUTES * 60 * 1000;
      const secondsSinceSent = (Date.now() - otpCreatedAt) / 1000;
      if (secondsSinceSent < 90) {
        const waitSeconds = Math.ceil(90 - secondsSinceSent);
        const dest = email || user.email;
        const hint = dest ? `OTP already sent to ${maskRecipientEmail(dest)}.` : 'OTP already sent.';
        throw Object.assign(
          new Error(`${hint} Please wait ${waitSeconds} second(s) before requesting again.`),
          { statusCode: 429 }
        );
      }
    }
  } else {
    // Email-only signup: phone is a required DB field, generate a placeholder.
    const userFields = { role, email: normalizedEmail };
    if (phone) userFields.phone = phone;
    else userFields.phone = `9${String(Date.now()).slice(-9)}`;
    user = new User(userFields);
  }

  if (normalizedEmail) user.email = normalizedEmail;

  const otp = generateOTP(6);
  const hashedOtp = crypto.createHash('sha256').update(otp).digest('hex');

  user.otp = hashedOtp;
  user.otpExpiry = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);
  user.otpAttempts = 0;
  user.otpLockedUntil = undefined;

  await user.save();

  const recipientEmail = normalizedEmail || user.email || process.env.OTP_FALLBACK_EMAIL;
  let channel = 'console';

  try {
    const result = await sendOtpEmail(recipientEmail, otp, OTP_EXPIRY_MINUTES);
    channel = result.channel;
  } catch (err) {
    logger.warn(`Email OTP failed, falling back to SMS/console: ${err.message}`);
    if (phone) await sendOTP(phone, otp);
    channel = phone ? 'sms' : 'console';
  }

  const identifier = phone ? `${phone.slice(0, 5)}*****` : maskRecipientEmail(recipientEmail);
  logger.info(`OTP issued for ${identifier} via ${channel}`);

  return {
    isNewUser,
    channel,
    message: recipientEmail
      ? `OTP sent to ${maskRecipientEmail(recipientEmail)}`
      : `OTP sent to +91-${phone}`,
    expiresInMinutes: OTP_EXPIRY_MINUTES,
  };
};

// Lightweight email mask for the API response (does not leak full address).
const maskRecipientEmail = (email) => {
  if (!email || !email.includes('@')) return 'your email';
  const [local, domain] = email.split('@');
  return `${local.slice(0, 2)}***@${domain}`;
};

// ─── OTP Verify ───────────────────────────────────────────────────────────────

const verifyOtp = async ({ phone, email, otp, deviceInfo }) => {
  const normalizedEmail = email ? email.toLowerCase().trim() : undefined;
  const lookup = normalizedEmail ? { email: normalizedEmail } : { phone };
  const user = await User.findOne(lookup)
    .select('+otp +otpExpiry +otpAttempts +otpLockedUntil +refreshTokens');

  if (!user) {
    throw Object.assign(new Error('No OTP request found.'), { statusCode: 400 });
  }

  // Check lockout
  if (user.otpLockedUntil && user.otpLockedUntil > new Date()) {
    const minutesLeft = Math.ceil((user.otpLockedUntil - new Date()) / 60000);
    throw Object.assign(
      new Error(`Account temporarily locked. Try again in ${minutesLeft} minute(s).`),
      { statusCode: 429 }
    );
  }

  // Check expiry
  if (!user.otpExpiry || user.otpExpiry < new Date()) {
    throw Object.assign(new Error('OTP has expired. Please request a new one.'), {
      statusCode: 400,
    });
  }

  // Hash-compare OTP
  const hashedInput = crypto.createHash('sha256').update(otp).digest('hex');
  const isMatch = hashedInput === user.otp;

  if (!isMatch) {
    user.otpAttempts += 1;

    if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
      user.otpLockedUntil = new Date(Date.now() + OTP_LOCKOUT_MINUTES * 60 * 1000);
      user.otp = undefined;
      user.otpExpiry = undefined;
      await user.save();
      throw Object.assign(
        new Error(`Too many incorrect attempts. Account locked for ${OTP_LOCKOUT_MINUTES} minutes.`),
        { statusCode: 429 }
      );
    }

    await user.save();
    const attemptsLeft = MAX_OTP_ATTEMPTS - user.otpAttempts;
    throw Object.assign(
      new Error(`Incorrect OTP. ${attemptsLeft} attempt(s) remaining.`),
      { statusCode: 400 }
    );
  }

  // OTP valid — clear OTP fields
  user.otp = undefined;
  user.otpExpiry = undefined;
  user.otpAttempts = 0;
  user.otpLockedUntil = undefined;
  user.lastActive = new Date();

  // Generate tokens
  const accessToken = generateAccessToken(user._id, user.role);
  const refreshToken = generateRefreshToken(user._id);

  // Store refresh token (cap to MAX_REFRESH_TOKENS_PER_USER per device)
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_MS);
  user.refreshTokens = user.refreshTokens || [];

  // Remove oldest if over cap
  if (user.refreshTokens.length >= MAX_REFRESH_TOKENS_PER_USER) {
    user.refreshTokens.sort((a, b) => a.createdAt - b.createdAt);
    user.refreshTokens.splice(0, user.refreshTokens.length - MAX_REFRESH_TOKENS_PER_USER + 1);
  }

  user.refreshTokens.push({
    token: refreshToken,
    deviceInfo: deviceInfo || 'unknown',
    expiresAt,
  });

  await user.save();

  logger.info(`User ${user._id} authenticated successfully`);

  return {
    accessToken,
    refreshToken,
    expiresIn: 15 * 60, // seconds
    user: sanitizeUser(user),
  };
};

// ─── Refresh Token ────────────────────────────────────────────────────────────

const refreshAccessToken = async (refreshToken) => {
  let decoded;
  try {
    decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET, {
      issuer: 'ruralconnect',
      audience: 'ruralconnect-app',
    });
  } catch (err) {
    throw Object.assign(
      new Error(err.name === 'TokenExpiredError' ? 'Refresh token expired' : 'Invalid refresh token'),
      { statusCode: 401 }
    );
  }

  const user = await User.findById(decoded.userId).select('+refreshTokens');
  if (!user) {
    throw Object.assign(new Error('User not found'), { statusCode: 401 });
  }

  if (user.isBanned) {
    throw Object.assign(new Error('Account suspended'), { statusCode: 403 });
  }

  const storedToken = user.refreshTokens.find((rt) => rt.token === refreshToken);
  if (!storedToken) {
    // Token not in DB — possible token reuse attack; invalidate all tokens
    user.refreshTokens = [];
    await user.save();
    logger.warn(`Possible refresh token reuse for user ${user._id}`);
    throw Object.assign(new Error('Refresh token not recognized. Please log in again.'), {
      statusCode: 401,
    });
  }

  // Rotate: issue new access token + new refresh token
  const newAccessToken = generateAccessToken(user._id, user.role);
  const newRefreshToken = generateRefreshToken(user._id);

  // Replace old token with new one
  const tokenIndex = user.refreshTokens.indexOf(storedToken);
  user.refreshTokens[tokenIndex] = {
    token: newRefreshToken,
    deviceInfo: storedToken.deviceInfo,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_EXPIRY_MS),
  };

  user.lastActive = new Date();
  await user.save();

  return {
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
    expiresIn: 15 * 60,
  };
};

// ─── Logout ───────────────────────────────────────────────────────────────────

const logout = async (userId, refreshToken) => {
  const user = await User.findById(userId).select('+refreshTokens');
  if (!user) return;

  if (refreshToken) {
    user.refreshTokens = user.refreshTokens.filter((rt) => rt.token !== refreshToken);
  } else {
    user.refreshTokens = []; // Logout all devices
  }

  await user.save();
  logger.info(`User ${userId} logged out`);
};

// ─── Profile helpers ──────────────────────────────────────────────────────────

const updateProfile = async (userId, updates) => {
  const user = await User.findById(userId);
  if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404 });

  const allowed = ['name', 'email', 'preferredLanguage', 'notificationsEnabled', 'darkMode'];
  allowed.forEach((field) => {
    if (updates[field] !== undefined) user[field] = updates[field];
  });

  if (updates.name && !user.isProfileComplete) {
    user.isProfileComplete = true;
  }

  await user.save();
  return sanitizeUser(user);
};

const addSavedAddress = async (userId, addressData) => {
  const user = await User.findById(userId);
  if (!user) throw Object.assign(new Error('User not found'), { statusCode: 404 });

  const address = {
    label: addressData.label,
    addressLine: addressData.addressLine,
    city: addressData.city,
    state: addressData.state,
    pincode: addressData.pincode,
    isDefault: addressData.isDefault || false,
  };

  if (addressData.location) {
    address.location = {
      type: 'Point',
      coordinates: [addressData.location.longitude, addressData.location.latitude],
    };
  }

  if (address.isDefault) {
    user.savedAddresses.forEach((a) => (a.isDefault = false));
  }

  user.savedAddresses.push(address);
  await user.save();
  return user.savedAddresses;
};

const updateFcmToken = async (userId, fcmToken) => {
  await User.findByIdAndUpdate(userId, {
    $addToSet: { fcmTokens: fcmToken },
  });
};

// ─── Sanitize user for API response ──────────────────────────────────────────

const sanitizeUser = (user) => ({
  id: user._id,
  phone: user.phone,
  name: user.name,
  email: user.email,
  profilePhoto: user.profilePhoto,
  role: user.role,
  wallet: user.wallet,
  savedAddresses: user.savedAddresses,
  referralCode: user.referralCode,
  isProfileComplete: user.isProfileComplete,
  preferredLanguage: user.preferredLanguage,
  notificationsEnabled: user.notificationsEnabled,
  darkMode: user.darkMode,
  createdAt: user.createdAt,
});

module.exports = {
  requestOtp,
  verifyOtp,
  refreshAccessToken,
  logout,
  updateProfile,
  addSavedAddress,
  updateFcmToken,
  sanitizeUser,
};

