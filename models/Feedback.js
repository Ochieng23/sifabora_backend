const mongoose = require('mongoose');

const feedbackSchema = new mongoose.Schema({
  requestId: { type: mongoose.Schema.Types.ObjectId, ref: 'Request', required: true, index: true },
  versionId: { type: String, enum: ['A', 'B', 'C'] },
  type: {
    type: String,
    enum: ['love', 'fitted', 'color', 'modest', 'fabric', 'changes'],
    required: true,
  },
  comment: String,
}, { timestamps: true });

module.exports = mongoose.model('Feedback', feedbackSchema);
