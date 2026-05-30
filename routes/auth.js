const router = require('express').Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { createOtp, verifyOtp, sendOtp } = require('../services/otp');
const { issueAccessToken, issueRefreshToken, rotateRefreshToken, revokeRefreshToken } = require('../services/tokens');

// Admin login
router.post('/admin/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const user = await User.findOne({ email: email.toLowerCase(), role: 'admin' });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    const accessToken = issueAccessToken(user);
    await issueRefreshToken(user._id, res);

    res.json({ user: { id: user._id, name: user.name, role: user.role }, accessToken });
  } catch (err) { next(err); }
});

// Client — request OTP
router.post('/client/request-otp', async (req, res, next) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ error: 'Phone required' });

    const code = await createOtp(phone);
    await sendOtp(phone, code);

    const payload = { sent: true };
    if (process.env.NODE_ENV !== 'production') payload.devCode = code;
    res.json(payload);
  } catch (err) { next(err); }
});

// Client — verify OTP + upsert user
router.post('/client/verify-otp', async (req, res, next) => {
  try {
    const { phone, otp, name } = req.body;
    if (!phone || !otp) return res.status(400).json({ error: 'Phone and OTP required' });

    const valid = await verifyOtp(phone, otp);
    if (!valid) return res.status(401).json({ error: 'Invalid or expired code' });

    let user = await User.findOne({ phone, role: 'client' });
    if (!user) {
      user = await User.create({ role: 'client', name: name || 'Client', phone });
    } else if (name && user.name !== name) {
      user.name = name;
      await user.save();
    }

    const accessToken = issueAccessToken(user);
    await issueRefreshToken(user._id, res);

    res.json({ user: { id: user._id, name: user.name, role: user.role, phone }, accessToken });
  } catch (err) { next(err); }
});

// Refresh access token
router.post('/refresh', async (req, res, next) => {
  try {
    const raw = req.cookies.refreshToken;
    if (!raw) return res.status(401).json({ error: 'No refresh token' });

    const userId = await rotateRefreshToken(raw, res);
    if (!userId) return res.status(401).json({ error: 'Invalid or expired refresh token' });

    const user = await User.findById(userId);
    if (!user) return res.status(401).json({ error: 'User not found' });

    const accessToken = issueAccessToken(user);
    await issueRefreshToken(user._id, res);

    res.json({ accessToken });
  } catch (err) { next(err); }
});

// Logout
router.post('/logout', async (req, res, next) => {
  try {
    const raw = req.cookies.refreshToken;
    if (raw) await revokeRefreshToken(raw);
    res.clearCookie('refreshToken', { path: '/api/auth', httpOnly: true, sameSite: 'lax' });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
