const nodemailer = require('nodemailer');
const logger = require('./logger');

/**
 * Email OTP delivery via Nodemailer (SMTP).
 *
 * Configure with env vars:
 *   SMTP_HOST, SMTP_PORT, SMTP_SECURE ("true"/"false"),
 *   SMTP_USER, SMTP_PASS, SMTP_FROM
 *
 * For Gmail: SMTP_HOST=smtp.gmail.com, SMTP_PORT=587, SMTP_SECURE=false,
 * SMTP_USER=<your gmail>, SMTP_PASS=<16-char app password>.
 *
 * If SMTP is not configured the OTP is logged to the console so local
 * development still works without any credentials.
 */

let transporter = null;

const isConfigured = () =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

const getTransporter = () => {
  if (transporter) return transporter;
  if (!isConfigured()) return null;

  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true', // true for 465, false for 587
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  return transporter;
};

const otpEmailHtml = (otp, expiryMinutes = 30) => `
  <div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:32px;background:#F8F9FF;border-radius:16px">
    <h2 style="color:#6C63FF;margin:0 0 4px">RuralConnect</h2>
    <p style="color:#8A8A9A;margin:0 0 24px;font-size:13px">सब कुछ आपके दरवाज़े पर</p>
    <p style="color:#2D2D3A;font-size:15px;margin:0 0 12px">Your verification code is:</p>
    <div style="font-size:34px;font-weight:700;letter-spacing:10px;color:#2D2D3A;background:#fff;border-radius:12px;padding:18px;text-align:center;border:1px solid #E8E8F0">
      ${otp}
    </div>
    <p style="color:#8A8A9A;font-size:13px;margin:20px 0 0">
      This code expires in ${expiryMinutes} minute(s). Do not share it with anyone.
    </p>
  </div>
`;

/**
 * Send an OTP to the given email address.
 * Returns { success, channel } — channel is 'email' or 'console' (dev fallback).
 */
const sendOtpEmail = async (to, otp, expiryMinutes = 30) => {
  const tx = getTransporter();

  // No SMTP configured (or no recipient) → log to console so dev still works.
  if (!tx || !to) {
    logger.info(`[EMAIL DEV] OTP for ${maskEmail(to)}: ${otp}`);
    return { success: true, channel: 'console' };
  }

  try {
    await tx.sendMail({
      from: process.env.SMTP_FROM || `RuralConnect <${process.env.SMTP_USER}>`,
      to,
      subject: `${otp} is your RuralConnect verification code`,
      text: `Your RuralConnect OTP is ${otp}. It expires in ${expiryMinutes} minute(s).`,
      html: otpEmailHtml(otp, expiryMinutes),
    });
    logger.info(`OTP email sent to ${maskEmail(to)}`);
    return { success: true, channel: 'email' };
  } catch (error) {
    logger.error(`Email OTP send failed for ${maskEmail(to)}: ${error.message}`);
    throw Object.assign(new Error('Failed to send OTP email. Please try again.'), {
      statusCode: 502,
    });
  }
};

// Mask email for safe logging: jo***@gmail.com
const maskEmail = (email) => {
  if (!email || !email.includes('@')) return '***';
  const [local, domain] = email.split('@');
  const head = local.slice(0, 2);
  return `${head}***@${domain}`;
};

module.exports = { sendOtpEmail, isConfigured, maskEmail };

