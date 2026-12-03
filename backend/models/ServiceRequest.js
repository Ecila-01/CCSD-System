const mongoose = require('mongoose');
const crypto = require('crypto');


const serviceRequestSchema = new mongoose.Schema({
  serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Service' },
  serviceName: { type: String, required: true },
  status: {
  type: String,
  enum: [
    'Pending',
    'In-Progress',
    'Processing',
    'Action Required',
    'Reschedule Requested',
    'Ready for Pickup',
    'Follow-up Needed',
    'Resolved',
    'Declined',
    'Cancelled',
    'No-Show',
    "Completed"
  ],
  default: 'Pending'
},
statusUpdates: [{
  status: String,
  updatedAt: { type: Date, default: Date.now },
  note: String,
  updatedBy: String
}],
  caseNotes: [{
    text: { type: String, required: true },
    author: String,   // "Name (role)" snapshot of who wrote it
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
  }],
  assignedCounselor: { type: String, default: 'Unassigned' },
  priority: { type: String, enum: ['Normal', 'Urgent'], default: 'Normal' },
  priorityUpdates: [{
    priority: { type: String, enum: ['Normal', 'Urgent'] },
    updatedBy: String,
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedAt: { type: Date, default: Date.now }
  }],
  studentName: { type: String, required: true },
  studentEmail: { type: String },
  studentIdNumber: { type: String },
  referrerName: { type: String },
  referrerEmail: { type: String },
  requiresSchedule: { type: Boolean, default: false },
  appointmentDate: { type: String },
  timeSlot: { type: String },
  requestData: { type: mongoose.Schema.Types.Mixed, required: true },
  submitterEmailNormalized: { type: String, select: false },
  submissionFingerprint: { type: String, select: false },
  guestToken: {
    type: String,
    default: () => crypto.randomUUID(),
    unique: true
  },
  reminderSent: { type: Boolean, default: false }
}, { timestamps: true });

serviceRequestSchema.index({ submissionFingerprint: 1, createdAt: -1 });
serviceRequestSchema.index({ submitterEmailNormalized: 1, createdAt: -1 });
module.exports = mongoose.model('ServiceRequest', serviceRequestSchema);
