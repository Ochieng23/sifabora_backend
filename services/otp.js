const bcrypt = require('bcryptjs');
const { randomInt } = require('crypto');
const Otp = require('../models/Otp');

function generateCode() {
  return String(randomInt(100000, 999999));
}

async function createOtp(phone) {
  const code = generateCode();
  const otpHash = await bcrypt.hash(code, 10);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 min TTL

  await Otp.deleteMany({ phone });
  await Otp.create({ phone, otpHash, expiresAt, attempts: 0 });
  return code;
}

async function verifyOtp(phone, code) {
  const record = await Otp.findOne({ phone, expiresAt: { $gt: new Date() } });
  if (!record) return false;

  record.attempts += 1;
  if (record.attempts > 5) {
    await record.deleteOne();
    return false;
  }
  await record.save();

  const match = await bcrypt.compare(code, record.otpHash);
  if (match) await record.deleteOne();
  return match;
}

async function sendOtp(phone, code) {
  // Dev mode: just log — replace with Africa's Talking or Twilio in production
  if (process.env.NODE_ENV !== 'production') {
    console.log(`[DEV OTP] ${phone} → ${code}`);
    return;
  }

  // Africa's Talking
  if (process.env.AT_API_KEY && process.env.AT_USERNAME) {
    const AfricasTalking = require('africastalking');
    const at = AfricasTalking({ apiKey: process.env.AT_API_KEY, username: process.env.AT_USERNAME });
    await at.SMS.send({
      to: [phone],
      message: `Your Sifabora Couture verification code is: ${code}. Valid for 5 minutes.`,
      from: process.env.AT_SENDER_ID || undefined,
    });
  }
}

module.exports = { createOtp, verifyOtp, sendOtp };
