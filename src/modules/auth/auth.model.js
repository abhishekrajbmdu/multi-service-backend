const mongoose = require('mongoose');
const crypto = require('crypto');

const addressSchema = new mongoose.Schema(
  {
    label: { type: String, default: 'Home' }, // Home, Work, Other
    addressLine: { type: String, required: true },
    city: String,
    state: String,
    pincode: String,
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], default: [0, 0] }, // [lng, lat]
    },
    isDefault: { type: Boolean, default: false },
  },
  { _id: true }
);

const userSchema = new mongoose.Schema(
  {
    phone: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      match: [/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'],
    },
    name: {
      type: String,
      trim: true,
      maxlength: [60, 'Name cannot exceed 60 characters'],
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      sparse: true,
      match: [/^\S+@\S+\.\S+$/, 'Enter a valid email address'],
    },
    profilePhoto: {
      url: String,
      publicId: String, // Cloudinary public_id for deletion
    },
    role: {
      type: String,
      enum: ['customer', 'driver', 'delivery_partner', 'vendor', 'admin'],
      default: 'customer',
    },

    // OTP fields
    otp: { type: String, select: false },
    otpExpiry: { type: Date, select: false },
    otpAttempts: { type: Number, default: 0, select: false },
    otpLockedUntil: { type: Date, select: false },

    // Auth tokens
    refreshTokens: {
      type: [
        {
          token: { type: String, required: true },
          deviceInfo: String,
          createdAt: { type: Date, default: Date.now },
          expiresAt: Date,
        },
      ],
      select: false,
      default: [],
    },

    // Wallet
    wallet: {
      balance: { type: Number, default: 0, min: 0 },
      currency: { type: String, default: 'INR' },
    },

    // FCM token for push notifications
    fcmTokens: {
      type: [String],
      select: false,
      default: [],
    },

    // Saved addresses with geospatial index
    savedAddresses: {
      type: [addressSchema],
      default: [],
    },

    // Referral
    referralCode: {
      type: String,
      unique: true,
      sparse: true,
    },
    referredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    referralCount: { type: Number, default: 0 },

    // Account state
    isProfileComplete: { type: Boolean, default: false },
    isBanned: { type: Boolean, default: false },
    banReason: { type: String },

    // Preferences
    preferredLanguage: {
      type: String,
      enum: ['en', 'hi', 'mr', 'ta', 'te', 'kn', 'gu', 'bn', 'pa', 'or', 'ml'],
      default: 'en',
    },
    notificationsEnabled: { type: Boolean, default: true },
    darkMode: { type: Boolean, default: false },

    lastActive: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Geospatial index on saved addresses
userSchema.index({ 'savedAddresses.location': '2dsphere' });
// phone and referralCode already indexed via unique:true in schema definition
userSchema.index({ role: 1 });
userSchema.index({ createdAt: -1 });

// Generate unique referral code before save
userSchema.pre('save', function (next) {
  if (!this.referralCode) {
    this.referralCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  }
  next();
});

// Remove expired refresh tokens before save
userSchema.pre('save', function (next) {
  if (this.isModified('refreshTokens')) {
    this.refreshTokens = this.refreshTokens.filter(
      (rt) => !rt.expiresAt || rt.expiresAt > new Date()
    );
  }
  next();
});

userSchema.virtual('isOtpLocked').get(function () {
  return this.otpLockedUntil && this.otpLockedUntil > new Date();
});

const User = mongoose.model('User', userSchema);
module.exports = User;

