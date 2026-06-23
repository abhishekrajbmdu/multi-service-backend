const { z } = require('zod');

const indianPhone = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number');

const requestOtpSchema = z.object({
  phone: indianPhone.optional(),
  email: z.string().email('Invalid email address').optional(),
  role: z
    .enum(['customer', 'driver', 'delivery_partner', 'vendor'])
    .optional()
    .default('customer'),
  deviceInfo: z.string().optional(),
}).refine((data) => data.phone || data.email, {
  message: 'Phone or email is required',
  path: ['email'],
});

const verifyOtpSchema = z.object({
  phone: indianPhone.optional(),
  email: z.string().email('Invalid email address').optional(),
  otp: z
    .string()
    .length(6, 'OTP must be exactly 6 digits')
    .regex(/^\d{6}$/, 'OTP must contain only digits'),
  deviceInfo: z.string().optional(),
}).refine((data) => data.phone || data.email, {
  message: 'Phone or email is required',
  path: ['email'],
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(60, 'Name too long')
    .optional(),
  email: z.string().email('Invalid email address').optional().or(z.literal('')),
  preferredLanguage: z
    .enum(['en', 'hi', 'mr', 'ta', 'te', 'kn', 'gu', 'bn', 'pa', 'or', 'ml'])
    .optional(),
  notificationsEnabled: z.boolean().optional(),
  darkMode: z.boolean().optional(),
});

const addAddressSchema = z.object({
  label: z.string().min(1).max(20).default('Home'),
  addressLine: z.string().trim().min(5, 'Address too short').max(200),
  city: z.string().trim().max(50).optional(),
  state: z.string().trim().max(50).optional(),
  pincode: z
    .string()
    .regex(/^\d{6}$/, 'Enter valid 6-digit pincode')
    .optional(),
  location: z
    .object({
      longitude: z.number().min(-180).max(180),
      latitude: z.number().min(-90).max(90),
    })
    .optional(),
  isDefault: z.boolean().optional().default(false),
});

const updateFcmTokenSchema = z.object({
  fcmToken: z.string().min(1, 'FCM token required'),
});

module.exports = {
  requestOtpSchema,
  verifyOtpSchema,
  refreshTokenSchema,
  updateProfileSchema,
  addAddressSchema,
  updateFcmTokenSchema,
};

