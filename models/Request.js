const mongoose = require('mongoose');
const { randomBytes } = require('crypto');

const imageRefSchema = new mongoose.Schema({ url: String, key: String }, { _id: false });

const requestSchema = new mongoose.Schema({
  clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  ref: { type: String, unique: true, sparse: true },

  status: {
    type: String,
    enum: ['New Request', 'In Review', 'Awaiting Feedback', 'Approved', 'Archived'],
    default: 'New Request',
  },
  urgency: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },

  // Step 1 — Occasion
  occasion: String,
  eventDate: Date,
  eventLocation: String,
  gender: String,

  // Step 2 — Outfit
  outfitType: String,
  budget: String,
  timeline: String,
  notes: String,
  doNotWant: String,
  modesty: String,

  // Step 3 — Body
  height: String,
  weight: String,
  bust: String,
  waist: String,
  hips: String,
  size: String,
  bodyShape: String,
  fitPref: String,

  // Step 4 — Photos
  photoFront: imageRefSchema,
  photoSide: imageRefSchema,
  photoBack: imageRefSchema,
  inspirationImages: [imageRefSchema],

  // Step 5 — Fabric
  fabric: String,
  pattern: String,
  color: String,
  colorName: String,
  secondaryColor: String,
  secondaryColorName: String,
  fabricSwatchImg: imageRefSchema,
  fabricNotes: String,

  consentGiven: { type: Boolean, default: false },
  consentAt: Date,
}, { timestamps: true });

requestSchema.pre('save', function (next) {
  if (!this.ref) {
    this.ref = `REQ-${randomBytes(3).toString('hex').toUpperCase()}`;
  }
  next();
});

module.exports = mongoose.model('Request', requestSchema);
