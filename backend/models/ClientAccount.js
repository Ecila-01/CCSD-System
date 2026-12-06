const mongoose = require('mongoose');

const { validName } = require('../utils/formValidation');
const clientValidation = import('../../shared/clientAuthValidation.mjs');

const clientAccountSchema = new mongoose.Schema({
  clientType: { type: String, enum: ['student', 'employee', 'alumni_outsider'], required: true },
  email: {
    type: String, required: true, lowercase: true, trim: true, maxlength: 254,
    validate: {
      validator(value) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return false;
        if (this.clientType === 'student') return /^[^\s@]+@s\.ubaguio\.edu$/.test(value);
        if (this.clientType === 'employee') return /^[^\s@]+@e\.ubaguio\.edu$/.test(value);
        return this.clientType === 'alumni_outsider';
      },
      message: 'Use @s.ubaguio.edu for students, @e.ubaguio.edu for employees, or a valid email for alumni / outsiders.',
    },
  },
  firstName: { type: String, required: true, trim: true, maxlength: 100, validate: validName },
  middleName: { type: String, trim: true, default: '', maxlength: 100, validate: value => !value || validName(value) },
  lastName: { type: String, required: true, trim: true, maxlength: 100, validate: validName },
  // Calendar date rather than a timestamp, so timezones cannot shift a birthday.
  dateOfBirth: {
    type: String, trim: true, required: [true, 'Enter your date of birth.'],
    validate: {
      validator(value) {
        if (!value) return true;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const date = new Date(`${value}T00:00:00Z`);
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
        return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && value <= today;
      },
      message: 'Enter a valid date of birth that is not in the future.',
    },
  },
  department: { type: String, required() { return this.clientType !== 'alumni_outsider'; }, trim: true, maxlength: 120, default: '' },
  course: {
    type: String, trim: true, maxlength: 150, default: '',
    required() { return this.clientType === 'student'; },
  },
  organization: { type: String, trim: true, maxlength: 150, default: '' },
  yearLevel: {
    type: String, trim: true, maxlength: 50, default: '',
    required() { return this.clientType === 'student'; },
  },
  idNumber: {
    type: String, trim: true, maxlength: 60, default: '',
    required() { return this.clientType === 'student'; },
  },
  mobileNumber: { type: String, required: true, trim: true, maxlength: 25 },
  emailVerifiedAt: { type: Date, default: null },
  password: { type: String, required: true, select: false, match: /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/ },
  otpHash: { type: String, select: false },
  otpSalt: { type: String, select: false },
  otpPurpose: { type: String, enum: ['registration', 'password-reset'], select: false },
  otpExpiresAt: { type: Date, select: false },
  otpAttempts: { type: Number, default: 0, select: false },
  otpLastSentAt: { type: Date, select: false },
  authVersion: { type: Number, default: 0, select: false },
  active: { type: Boolean, default: true },
}, { timestamps: true, collection: 'client_accounts' });

clientAccountSchema.pre('validate', async function () {
  const { studentIdFromEmail, clientMobileError } = await clientValidation;
  if (this.clientType === 'student') this.idNumber = studentIdFromEmail(this.email);
  if (this.clientType === 'employee') this.idNumber = '';
  const mobileError = clientMobileError(this.mobileNumber);
  if (mobileError) this.invalidate('mobileNumber', mobileError);
});

// Match the existing collection's email index. Valid accounts always have a
// string email; missing-email legacy documents do not collide during setup.
clientAccountSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });

module.exports = mongoose.model('ClientAccount', clientAccountSchema);
