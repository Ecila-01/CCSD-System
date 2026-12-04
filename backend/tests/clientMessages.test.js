const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');

test('messages remain separate from notes, target the submitting referrer, and read acknowledgments preserve concurrently arriving messages', async t => {
  const previous = process.env.JWT_SECRET;process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
  t.after(() => { if (previous === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = previous; });
  const express = require('express'), mongoose = require('mongoose');
  const Request = require('../models/ServiceRequest'), Staff = require('../models/StaffAccount'), Client = require('../models/ClientAccount');
  const mailer = require('../utils/mailer');
  const id = '000000000000000000000001', owner = '000000000000000000000002', subject = '000000000000000000000003', staffId = '000000000000000000000004';
  const row = { _id: id, serviceName: 'Referral', submittedByClientId: owner, clientId: subject, studentEmail: 'subject@example.test', statusUpdates: [{ status: 'Pending', note: 'private status note', updatedBy: 'Staff' }], caseNotes: [{ text: 'confidential case note' }], clientMessages: [] };
  let allowed = true, emailFails = false;
  const emails = [];
  t.mock.method(Staff, 'findById', () => ({ select: async () => ({ name: 'Counselor One', role: 'admin' }) }));
  t.mock.method(Client, 'findById', clientId => ({ select: async () => ({ _id: clientId, email: String(clientId) === owner ? 'referrer@example.test' : 'subject@example.test', active: true, emailVerifiedAt: new Date(), authVersion: 0 }) }));
  t.mock.method(mailer, 'sendClientMessageNotice', async (...args) => { emails.push(args);if (emailFails) throw Error('Mailer unavailable'); });
  t.mock.method(Request, 'findOne', query => ({ select: async () => allowed && query._id === id ? row : null }));
  t.mock.method(Request, 'findOneAndUpdate', async (query, update, options) => {
    if (!allowed || query._id !== id || String(query.submittedByClientId) !== owner) return null;
    if (update.$push) row.clientMessages.push({ _id: new mongoose.Types.ObjectId(), ...update.$push.clientMessages });
    else {
      const ids = options.arrayFilters[0]['message._id'].$in.map(String);
      // This message arrives after the client opened the previous messages.
      row.clientMessages.push({ _id: new mongoose.Types.ObjectId(), text: 'Arrived while marking read', author: 'Counselor One', authorId: staffId, createdAt: new Date(), readAt: null });
      for (const message of row.clientMessages) if (ids.includes(String(message._id)) && !message.readAt) message.readAt = update.$set['clientMessages.$[message].readAt'];
    }
    return row;
  });
  const app = express();app.use(express.json());app.use('/api/requests', require('../routes/requests'));app.use('/api/client-auth', require('../routes/clientAuthRoutes'));
  const server = app.listen(0, '127.0.0.1');await new Promise(resolve => server.once('listening', resolve));t.after(() => new Promise(resolve => server.close(resolve)));
  const staffToken = jwt.sign({ user: { id: staffId, role: 'admin' } }, process.env.JWT_SECRET);
  const clientToken = clientId => jwt.sign({ role: 'client', version: 0 }, process.env.JWT_SECRET, { subject: clientId, audience: 'ccsd-client', expiresIn: '1h' });
  const call = (path, token, body, method = 'POST') => fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const path = `/api/requests/${id}/messages`;
  assert.equal((await call(path, null, { text: 'Hi' })).status, 401);
  assert.equal((await call(path, clientToken(owner), { text: 'Hi' })).status, 401);
  assert.equal((await call(path, staffToken, { text: '' })).status, 400);
  assert.equal((await call(path, staffToken, { text: 'x'.repeat(5001) })).status, 400);
  allowed = false;assert.equal((await call(path, staffToken, { text: 'Not allowed' })).status, 404);allowed = true;
  const response = await call(path, staffToken, { text: 'Please contact CCSD to arrange a follow-up.', caseNotes: [{ text: 'forged' }], author: 'forged' });
  assert.equal(response.status, 201);const data = await response.json();
  assert.equal(data.clientMessages[0].author, 'Counselor One');assert.equal(data.clientMessages[0].authorId, undefined);
  assert.equal(data.caseNotes, undefined);assert.equal(data.clientMessages[0].readAt, null);
  assert.deepEqual(emails[0], ['referrer@example.test', 'Please contact CCSD to arrange a follow-up.', 'Counselor One']);
  assert.equal(row.caseNotes[0].text, 'confidential case note');
  const view = require('../utils/requestPolicy').clientRequestView(row);
  assert.equal(view.caseNotes, undefined);assert.equal(view.statusUpdates[0].note, undefined);assert.equal(view.clientMessages[0].authorId, undefined);
  const readPath = `/api/client-auth/requests/${id}/messages/read`;
  const messageIds = data.clientMessages.map(message => message._id);
  assert.equal((await call(readPath, null, { messageIds }, 'PATCH')).status, 401);
  assert.equal((await call(readPath, clientToken(subject), { messageIds }, 'PATCH')).status, 404);
  assert.equal((await call(readPath, clientToken(owner), { messageIds: ['invalid'] }, 'PATCH')).status, 400);
  const read = await call(readPath, clientToken(owner), { messageIds }, 'PATCH');assert.equal(read.status, 200);
  const acknowledged = await read.json();assert.ok(acknowledged.clientMessages[0].readAt);assert.equal(acknowledged.clientMessages[1].readAt, null);
  emailFails = true;
  const saved = await call(path, staffToken, { text: 'Another follow-up.' });assert.equal(saved.status, 201);
  assert.equal((await saved.json()).emailNotificationSent, false);
  assert.equal(row.clientMessages.at(-1).text, 'Another follow-up.');
});
