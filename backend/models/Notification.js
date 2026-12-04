const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffAccount', required: true, index: true },
  type: { type: String, default: 'new_submission' },
  title: { type: String, required: true },
  message: { type: String, default: '' },
  relatedRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'ServiceRequest' },
  department: { type: String, default: '' },
  read: { type: Boolean, default: false },
}, { timestamps: true });

module.exports = mongoose.model('Notification', notificationSchema);
