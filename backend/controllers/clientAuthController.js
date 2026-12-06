const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const ClientAccount = require('../models/ClientAccount');
const { sendClientOtp } = require('../utils/mailer');
const { secretSelection, clientProfile, publicClient, hashOtp, otpMatches, clearOtp } = require('../utils/clientAccountAuth');
const validation = import('../../shared/clientAuthValidation.mjs');
const dummyPassword = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10);
const RESET_MESSAGE = 'If this email belongs to an active, verified account, a reset code has been sent.';

function createClientAuth({ Model = ClientAccount, sendOtp = sendClientOtp, now = () => new Date() } = {}) {
  const newOtp = (email, purpose) => {
    const otp = String(crypto.randomInt(100000, 1000000)), salt = crypto.randomBytes(16).toString('hex'), issuedAt = now();
    return { otp, fields: { otpHash: hashOtp(email, purpose, salt, otp), otpSalt: salt, otpPurpose: purpose,
      otpExpiresAt: new Date(issuedAt.getTime() + 600000), otpAttempts: 0, otpLastSentAt: issuedAt } };
  };
  const cooldown = () => ({ $or: [{ otpLastSentAt: { $lte: new Date(now().getTime() - 60000) } }, { otpLastSentAt: null }] });
  async function deliver(client, challenge) {
    try { await sendOtp(client.email, challenge.otp, challenge.fields.otpPurpose); }
    catch (error) {
      // A delayed mail failure must never invalidate a newer request's code.
      await Model.updateOne({ _id: client._id, otpHash: challenge.fields.otpHash }, { $unset: clearOtp });
      throw error;
    }
  }
  async function attempt(email, otp, purpose) {
    if (!/^\d{6}$/.test(otp)) return null;
    return Model.findOneAndUpdate({ email, active: true, otpPurpose: purpose, otpExpiresAt: { $gt: now() }, otpAttempts: { $lt: 5 },
      emailVerifiedAt: purpose === 'registration' ? null : { $ne: null } },
    { $inc: { otpAttempts: 1 } }, { returnDocument: 'after' }).select(secretSelection);
  }
  function consumeFilter(client) {
    return { _id: client._id, active: true, otpHash: client.otpHash, otpPurpose: client.otpPurpose,
      otpExpiresAt: { $gt: now() }, otpAttempts: { $lte: 5 } };
  }
  return {
    async register(req, res) {
      try {
        const { clientEmailError, clientPasswordError, clientNameError, clientMobileError } = await validation;
        const profile = clientProfile(req.body);
        const error = clientNameError(profile.firstName, 'First name') || clientNameError(profile.middleName, 'Middle name', true) ||
          clientNameError(profile.lastName, 'Last name') || clientEmailError(profile.email, profile.clientType) ||
          clientMobileError(profile.mobileNumber) || clientPasswordError(req.body.password, req.body.confirmPassword);
        if (error || typeof req.body.confirmPassword !== 'string') return res.status(400).json({ message: error || 'Confirm your password.' });
        const password = await bcrypt.hash(req.body.password, 10);
        const candidate = new Model({ ...profile, password });
        await candidate.validate();
        // Validation derives student IDs and removes employee IDs. Use the
        // canonical value for pending-registration updates as well as inserts.
        profile.idNumber = candidate.idNumber;
        const existing = await Model.findOne({ email: profile.email });
        if (existing?.emailVerifiedAt || (existing && !existing.active)) return res.status(409).json({ message: 'An account already exists for this email. Sign in or reset your password.' });
        const challenge = newOtp(profile.email, 'registration');
        let client;
        if (!existing) {
          candidate.set(challenge.fields);
          client = await candidate.save();
        } else {
          // Only an unverified account can have its pending registration replaced.
          client = await Model.findOneAndUpdate({ _id: existing._id, emailVerifiedAt: null, active: true, ...cooldown() },
            { $set: { ...profile, password, ...challenge.fields } }, { returnDocument: 'after' }).select(secretSelection);
          if (!client) return res.status(429).json({ message: 'Wait a minute before requesting another verification code.', retryAfter: 60 });
        }
        await deliver(client, challenge);
        return res.status(201).json({ message: 'Check your email for a six-digit verification code.', email: profile.email, retryAfter: 60 });
      } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: 'This email is already registered. Sign in or verify your pending account.' });
        if (error.name === 'ValidationError') return res.status(400).json({ message: Object.values(error.errors)[0].message });
        return res.status(503).json({ message: 'Registration could not be completed. Please try again.' });
      }
    },
    async verifyEmail(req, res) {
      try {
        const { normalizeClientEmail } = await validation;
        const client = await attempt(normalizeClientEmail(req.body.email), String(req.body.otp || ''), 'registration');
        if (!otpMatches(client, String(req.body.otp || ''))) return res.status(400).json({ message: 'Invalid or expired code. Request a new code after five attempts.' });
        const verified = await Model.findOneAndUpdate({ ...consumeFilter(client), emailVerifiedAt: null },
          { $set: { emailVerifiedAt: now() }, $unset: clearOtp }, { returnDocument: 'after' });
        if (!verified) return res.status(400).json({ message: 'This code is no longer valid. Request a new code.' });
        return res.json({ message: 'Email verified. You can now sign in.' });
      } catch { return res.status(500).json({ message: 'Verification could not be completed. Please try again.' }); }
    },
    async resendVerification(req, res) {
      try {
        const { normalizeClientEmail } = await validation;
        const email = normalizeClientEmail(req.body.email), challenge = newOtp(email, 'registration');
        const client = await Model.findOneAndUpdate({ email, active: true, emailVerifiedAt: null, ...cooldown() },
          { $set: challenge.fields }, { returnDocument: 'after' }).select(secretSelection);
        if (client) await deliver(client, challenge);
        return res.json({ message: 'If verification is pending, a new code has been sent. Allow a minute between requests.', retryAfter: 60 });
      } catch { return res.status(503).json({ message: 'The code could not be sent. Please try again shortly.' }); }
    },
    async login(req, res) {
      try {
        const { normalizeClientEmail } = await validation;
        if (typeof req.body.password !== 'string' || Buffer.byteLength(req.body.password) > 72) return res.status(400).json({ message: 'Enter a valid email and password.' });
        const client = await Model.findOne({ email: normalizeClientEmail(req.body.email) }).select(secretSelection);
        const matches = await bcrypt.compare(req.body.password, client?.password || dummyPassword);
        if (!client || !matches || !client.active) return res.status(401).json({ message: 'Invalid email or password.' });
        if (!client.emailVerifiedAt) return res.status(403).json({ code: 'EMAIL_UNVERIFIED', message: 'Verify your email before signing in.' });
        const token = jwt.sign({ role: 'client', version: client.authVersion || 0 }, process.env.JWT_SECRET,
          { subject: String(client._id), audience: 'ccsd-client', algorithm: 'HS256', expiresIn: '8h' });
        return res.json({ token, client: publicClient(client) });
      } catch { return res.status(500).json({ message: 'Sign-in could not be completed. Please try again.' }); }
    },
    async forgotPassword(req, res) {
      try {
        const { normalizeClientEmail } = await validation;
        const email = normalizeClientEmail(req.body.email), challenge = newOtp(email, 'password-reset');
        const client = await Model.findOneAndUpdate({ email, active: true, emailVerifiedAt: { $ne: null }, ...cooldown() },
          { $set: challenge.fields }, { returnDocument: 'after' }).select(secretSelection);
        if (client) await deliver(client, challenge);
        return res.json({ message: RESET_MESSAGE, retryAfter: 60 });
      } catch { return res.status(503).json({ message: 'Password recovery is temporarily unavailable. Please try again.' }); }
    },
    async resetPassword(req, res) {
      try {
        const { normalizeClientEmail, clientPasswordError } = await validation;
        const error = clientPasswordError(req.body.newPassword, req.body.confirmPassword);
        if (error || typeof req.body.confirmPassword !== 'string') return res.status(400).json({ message: error || 'Confirm your new password.' });
        const client = await attempt(normalizeClientEmail(req.body.email), String(req.body.otp || ''), 'password-reset');
        if (!otpMatches(client, String(req.body.otp || ''))) return res.status(400).json({ message: 'Invalid or expired code. Request a new code after five attempts.' });
        const password = await bcrypt.hash(req.body.newPassword, 10);
        const updated = await Model.findOneAndUpdate({ ...consumeFilter(client), emailVerifiedAt: { $ne: null } },
          { $set: { password }, $inc: { authVersion: 1 }, $unset: clearOtp }, { returnDocument: 'after' });
        if (!updated) return res.status(400).json({ message: 'This code is no longer valid. Request a new code.' });
        return res.json({ message: 'Password updated. Sign in with your new password.' });
      } catch { return res.status(500).json({ message: 'Your password could not be reset. Please try again.' }); }
    },
  };
}
module.exports = { createClientAuth };
