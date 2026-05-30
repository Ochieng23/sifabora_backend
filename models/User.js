const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  role: { type: String, enum: ['admin', 'client'], required: true },
  name: { type: String, required: true, trim: true },
  phone: { type: String, trim: true },
  email: { type: String, trim: true, lowercase: true },
  passwordHash: { type: String },
}, { timestamps: true });

// Phone unique index — Cosmos DB doesn't support sparse unique indexes natively,
// so we enforce phone uniqueness at the application level in routes/requests.js
// Email is query-indexed but NOT unique (clients have no email; uniqueness enforced in seed/auth).
userSchema.index({ phone: 1 });
userSchema.index({ email: 1 });

module.exports = mongoose.model('User', userSchema);
