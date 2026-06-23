const axios = require('axios');
const logger = require('./logger');

/**
 * MSG91 SMS service for OTP delivery in India.
 * Falls back to console logging in development mode.
 */

const MSG91_API_URL = 'https://api.msg91.com/api/v5';

const generateOTP = (length = 6) => {
  const digits = '0123456789';
  let otp = '';
  for (let i = 0; i < length; i++) {
    otp += digits[Math.floor(Math.random() * 10)];
  }
  return otp;
};

const sendOTP = async (phone, otp) => {
  // In development, skip actual SMS
  if (process.env.NODE_ENV === 'development') {
    logger.info(`[DEV MODE] OTP for ${maskPhone(phone)}: ${otp}`);
    return { success: true, message: 'OTP logged (dev mode)' };
  }

  try {
    const response = await axios.post(
      `${MSG91_API_URL}/otp`,
      {
        template_id: process.env.MSG91_TEMPLATE_ID,
        mobile: `91${phone}`,
        authkey: process.env.MSG91_AUTH_KEY,
        otp,
        otp_length: 6,
        otp_expiry: 1, // minutes
      },
      {
        headers: { 'Content-Type': 'application/json' },
        timeout: 10000,
      }
    );

    logger.info(`OTP sent to ${maskPhone(phone)}`);
    return { success: true, data: response.data };
  } catch (error) {
    logger.error(`SMS send failed for ${maskPhone(phone)}: ${error.message}`);
    throw new Error('Failed to send OTP. Please try again.');
  }
};

const verifyOTPWithMsg91 = async (phone, otp) => {
  if (process.env.NODE_ENV === 'development') {
    return true; // Auto-pass in dev; actual stored OTP is validated by our service
  }

  try {
    const response = await axios.get(`${MSG91_API_URL}/otp/verify`, {
      params: {
        authkey: process.env.MSG91_AUTH_KEY,
        mobile: `91${phone}`,
        otp,
      },
      timeout: 10000,
    });
    return response.data?.type === 'success';
  } catch (error) {
    logger.error(`OTP verify failed for ${maskPhone(phone)}: ${error.message}`);
    return false;
  }
};

// Mask phone for safe logging: 98765*****3
const maskPhone = (phone) => {
  if (!phone || phone.length < 4) return '***';
  return `${phone.slice(0, 5)}*****${phone.slice(-2)}`;
};

module.exports = { generateOTP, sendOTP, verifyOTPWithMsg91, maskPhone };

