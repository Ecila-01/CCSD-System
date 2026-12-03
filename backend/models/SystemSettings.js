const mongoose = require('mongoose');

const SystemSettingsSchema = new mongoose.Schema({
  businessHoursStart: { type: Number, default: 8, min: 0, max: 23, validate: Number.isInteger },
  businessHoursEnd:   { type: Number, default: 16, min: 1, max: 24, validate: Number.isInteger },
  slotIntervalMinutes: { type: Number, default: 30, min: 1, max: 1440, validate: Number.isInteger },
  workingDays: { type: [Number], default: [1, 2, 3, 4, 5] },
  submissionLimitEnabled: { type: Boolean, default: true },
  maxActivePerService: { type: Number, default: 1 },
}, { timestamps: true });

module.exports = mongoose.model('SystemSettings', SystemSettingsSchema);
