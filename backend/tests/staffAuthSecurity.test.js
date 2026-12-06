const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const Staff = require('../models/StaffAccount');
const { requireAuth } = require('../middleware/auth');
const bcrypt = require('bcryptjs');

test('staff sessions use the current role and reject deleted or invalidated accounts', async t => {
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
  t.after(() => { if (oldSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = oldSecret; });
  let staff = { _id: '000000000000000000000001', role: 'admin', authVersion: 0 };
  t.mock.method(Staff, 'findById', () => ({ select: async () => staff }));
  const token = jwt.sign({ user: { id: staff._id, role: 'admin', version: 0 } }, process.env.JWT_SECRET);
  const check = async () => {
    const req = { headers: { authorization: `Bearer ${token}` } };
    let status;
    await requireAuth(req, { status(code) { status = code; return this; }, json() {} }, () => {});
    return { status, user: req.user };
  };
  assert.equal((await check()).user.role, 'admin');
  staff = { ...staff, role: 'counsellor' };
  assert.equal((await check()).user.role, 'counsellor');
  staff = { ...staff, authVersion: 1 };
  assert.equal((await check()).status, 401);
  staff = null;
  assert.equal((await check()).status, 401);
});

test('staff reset codes are salted, rate limited, and revoke earlier sessions', async t => {
  const mailer = require('../utils/mailer');
  let sentCode;
  t.mock.method(mailer, 'sendPasswordResetOtp', async (_email, code) => { sentCode = code; });
  const { forgotPassword, resetPassword } = require('../controllers/authController');
  const user = { email: 'staff@example.test', password: await bcrypt.hash('old password', 4), authVersion: 0,
    async save() {} };
  t.mock.method(Staff, 'findOne', async () => user);
  const call = async (handler, body) => {
    const response = { status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
    await handler({ body }, response);
    return response;
  };
  await call(forgotPassword, { email: user.email });
  assert.match(sentCode, /^\d{6}$/);
  assert.notEqual(user.resetPasswordOtp, sentCode);
  assert.match(user.resetPasswordOtp, /^[a-f0-9]{32}:[a-f0-9]{64}$/);
  const firstHash = user.resetPasswordOtp;
  await call(forgotPassword, { email: user.email });
  assert.equal(user.resetPasswordOtp, firstHash);
  assert.equal((await call(resetPassword, { email: user.email, otp: '000000', newPassword: 'new password' })).code, 400);
  assert.equal((await call(resetPassword, { email: user.email, otp: sentCode, newPassword: 'new password' })).code, 200);
  assert.equal(user.authVersion, 1);
  assert.equal(user.resetPasswordOtp, null);
  assert.ok(await bcrypt.compare('new password', user.password));
});
