const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const RefreshToken = require('../models/RefreshToken');

function issueAccessToken(user) {
  const expiresIn = user.role === 'admin' ? '1h' : '15m';
  return jwt.sign(
    { sub: user._id, role: user.role, name: user.name },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn }
  );
}

async function issueRefreshToken(userId, res) {
  const raw = crypto.randomBytes(40).toString('hex');
  const tokenHash = await bcrypt.hash(raw, 10);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await RefreshToken.create({ userId, tokenHash, expiresAt });

  res.cookie('refreshToken', raw, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/auth',
  });
  return raw;
}

async function rotateRefreshToken(rawToken, res) {
  const records = await RefreshToken.find({
    expiresAt: { $gt: new Date() },
    revoked: false,
  });

  for (const record of records) {
    const match = await bcrypt.compare(rawToken, record.tokenHash);
    if (match) {
      await record.deleteOne();
      return record.userId;
    }
  }
  return null;
}

async function revokeRefreshToken(rawToken) {
  const records = await RefreshToken.find({ revoked: false });
  for (const record of records) {
    const match = await bcrypt.compare(rawToken, record.tokenHash);
    if (match) {
      await record.deleteOne();
      return;
    }
  }
}

module.exports = { issueAccessToken, issueRefreshToken, rotateRefreshToken, revokeRefreshToken };
