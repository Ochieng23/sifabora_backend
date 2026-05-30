const mongoose = require('mongoose');

const designVersionSchema = new mongoose.Schema({
  requestId: { type: mongoose.Schema.Types.ObjectId, ref: 'Request', required: true, index: true },
  versionId: { type: String, enum: ['A', 'B', 'C'], required: true },
  sub: String,
  styleDirection: String,
  prompt: String,
  generatedImageUrl: String,
  generatedImageKey: String,
  status: {
    type: String,
    enum: ['pending', 'generated', 'sent', 'approved'],
    default: 'pending',
  },
  designerNotes: String,
  fitNotes: String,
  productionNotes: String,
}, { timestamps: true });

designVersionSchema.index({ requestId: 1, versionId: 1 }, { unique: true });

module.exports = mongoose.model('DesignVersion', designVersionSchema);
