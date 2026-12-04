const crypto = require('node:crypto');
const profileKeys = ['clientType','email','firstName','middleName','lastName','dateOfBirth','department','course','yearLevel','idNumber','mobileNumber','organization'];
const secretSelection = '+password +otpHash +otpSalt +otpPurpose +otpExpiresAt +otpAttempts +otpLastSentAt +authVersion';
function clientProfile(body) {
  const profile = Object.fromEntries(profileKeys.map(key => [key, typeof body[key] === 'string' ? body[key].trim() : '']));
  profile.email = profile.email.toLowerCase();
  if (profile.clientType !== 'alumni_outsider') profile.organization = '';
  if (profile.clientType === 'employee') { profile.course = ''; profile.yearLevel = ''; profile.idNumber = ''; }
  if (profile.clientType === 'alumni_outsider') profile.yearLevel = '';
  return profile;
}
function publicClient(client) {
  return { _id: String(client._id), ...Object.fromEntries(profileKeys.map(key => [key, client[key] || ''])), emailVerifiedAt: client.emailVerifiedAt };
}
function hashOtp(email, purpose, salt, otp) {
  if (!process.env.JWT_SECRET) throw Error('JWT_SECRET is required for client authentication.');
  return crypto.createHmac('sha256', process.env.JWT_SECRET).update(JSON.stringify([email, purpose, salt, otp])).digest('hex');
}
function otpMatches(client, otp) {
  if (!client?.otpHash || !client.otpSalt || !/^\d{6}$/.test(otp)) return false;
  const expected = Buffer.from(client.otpHash, 'hex');
  const received = Buffer.from(hashOtp(client.email, client.otpPurpose, client.otpSalt, otp), 'hex');
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}
const clearOtp = { otpHash: '', otpSalt: '', otpPurpose: '', otpExpiresAt: '', otpAttempts: '', otpLastSentAt: '' };
module.exports = { profileKeys, secretSelection, clientProfile, publicClient, hashOtp, otpMatches, clearOtp };
