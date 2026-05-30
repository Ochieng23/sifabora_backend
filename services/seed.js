const bcrypt = require('bcryptjs');
const User = require('../models/User');

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return;

  const existing = await User.findOne({ email });
  if (existing) return;

  const passwordHash = await bcrypt.hash(password, 12);
  await User.create({ role: 'admin', name: 'Angel Sifabora', email, passwordHash });
  console.log(`Admin user seeded: ${email}`);
}

module.exports = { seedAdmin };
