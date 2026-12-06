const mongoose = require('mongoose');

const staffAccountSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true },
  authVersion: { type: Number, default: 0 },
  role: {
    type: String,
    enum: ['admin', 'counsellor'],
    default: 'counsellor'
  },
  assignedDepartments: {
    type: [String],
    default: []
  },
  notificationPreferences: {
    newSubmissionEmails: { type: Boolean, default: false }
  },
  createdAt: { type: Date, default: Date.now },
  resetPasswordOtp: {
    type: String,
    default: null
  },
  resetPasswordExpires: {
    type: Date,
    default: null
  },
  resetPasswordAttempts: {
    type: Number,
    default: 0
  },
  resetPasswordLastSentAt: { type: Date, default: null }
}, { collection: 'staff_accounts' });

module.exports = mongoose.model('StaffAccount', staffAccountSchema);
