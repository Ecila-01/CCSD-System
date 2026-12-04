const mongoose = require('mongoose');



const serviceRequestSchema = new mongoose.Schema({
  submittedByClientId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClientAccount' },
  rootCaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'ServiceRequest' },
  parentSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ServiceRequest' },
  followUpSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'ServiceRequest' },
  sessionNumber: { type: Number, default: 1, min: 1 },
  sessionCount: { type: Number, default: 1, min: 1 },
  formSnapshot: { type: [mongoose.Schema.Types.Mixed], default: undefined },
  serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Service' },
  serviceName: { type: String, required: true },
  status: {
  type: String,
  enum: [
    'Pending',
    'In-Progress',
    'Reschedule Requested',
    'Ready for Pickup',
    'Cancelled',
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
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffAccount' },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
  }],
  assignedCounselor: { type: String, default: 'Unassigned' },
  // Saved assignment name is historical data; never cascade-delete or populate
  // over it when the referenced staff account is renamed or actually deleted.
  assignedCounselorId: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffAccount', default: null },
  assignmentIdentityVersion: { type: Number, default: 1 },
  decisionVersion: { type: Number, default: 0, min: 0 },
  assignmentHistory: [{
    fromId: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffAccount', default: null },
    fromName: String,
    toId: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffAccount', default: null },
    toName: String,
    changedById: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffAccount' },
    changedBy: String,
    changedAt: { type: Date, default: Date.now },
  }],
  clientMessages: [{
    text: { type: String, required: true, maxlength: 5000 },
    author: { type: String, required: true },
    senderRole: { type: String, enum: ['staff', 'client'], default: 'staff' },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffAccount', required() { return this.senderRole !== 'client'; } },
    clientAuthorId: { type: mongoose.Schema.Types.ObjectId, ref: 'ClientAccount', required() { return this.senderRole === 'client'; } },
    createdAt: { type: Date, default: Date.now },
    readAt: { type: Date, default: null },
    staffReadAt: { type: Date, default: null },
  }],
  priority: { type: String, enum: ['Normal', 'Urgent'], default: 'Normal' },
  priorityUpdates: [{
    priority: { type: String, enum: ['Normal', 'Urgent'] },
    updatedBy: String,
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'StaffAccount' },
    updatedAt: { type: Date, default: Date.now }
  }],
  requiresSchedule: { type: Boolean, default: false },
  appointmentDate: { type: String },
  timeSlot: { type: String },
  requestData: { type: mongoose.Schema.Types.Mixed, required: true },
  submissionFingerprint: { type: String, select: false },
  reminderSent: { type: Boolean, default: false }
}, { timestamps: true });

serviceRequestSchema.index({ submissionFingerprint: 1, createdAt: -1 });
serviceRequestSchema.index({ submittedByClientId: 1, createdAt: -1 });
serviceRequestSchema.index({ rootCaseId: 1, sessionNumber: 1 });
serviceRequestSchema.index({ assignedCounselorId: 1, status: 1 });
module.exports = mongoose.model('ServiceRequest', serviceRequestSchema);
