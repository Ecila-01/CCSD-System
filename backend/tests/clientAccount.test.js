const test = require('node:test');
const assert = require('node:assert/strict');
const ClientAccount = require('../models/ClientAccount');

const profile = (clientType, email) => ({ clientType, email, firstName: 'Ana', lastName: 'Cruz',
  dateOfBirth: '2002-05-01',
  password: '$2b$10$' + 'a'.repeat(53),
  department: 'SIT', course: 'BSIT', yearLevel: '1st Year', idNumber: '2026-0001', mobileNumber: '09171234567' });

test('student and employee email domains are exact, normalized, and cannot use lookalike suffixes', async () => {
  const student = new ClientAccount(profile('student', ' 2207315@S.UBAGUIO.EDU '));
  await student.validate();
  assert.equal(student.email, '2207315@s.ubaguio.edu');
  await new ClientAccount(profile('employee', 'ana@e.ubaguio.edu')).validate();
  for (const email of ['ana@s.ubaguio.edu','2207315@e.ubaguio.edu','2207315@gmail.com','2207315@s.ubaguio.edu.attacker.test','2207315@fake-s.ubaguio.edu']) {
    await assert.rejects(new ClientAccount(profile('student', email)).validate());
  }
  await assert.rejects(new ClientAccount(profile('employee', 'ana@s.ubaguio.edu')).validate());
  await new ClientAccount(profile('alumni_outsider', 'ana@gmail.com')).validate();
  await assert.rejects(new ClientAccount(profile('alumni_outsider', 'not-an-email')).validate());
});

test('academic requirements adapt to client type and identities remain strings', async () => {
  const employee = new ClientAccount({ ...profile('employee','ana@e.ubaguio.edu'), course: '', yearLevel: '' });
  await employee.validate();
  assert.equal(employee.idNumber, '');
  const alumni = new ClientAccount({ ...profile('alumni_outsider','ana@example.com'), yearLevel: '', idNumber: '' });
  await alumni.validate();
  const outsider = new ClientAccount({ ...profile('alumni_outsider','outsider@example.com'), department: '', course: '', yearLevel: '', idNumber: '', organization: 'Community organization' });
  await outsider.validate();
  assert.equal(outsider.organization, 'Community organization');
  await assert.rejects(new ClientAccount({ ...profile('student','2207315@s.ubaguio.edu'), course: '', yearLevel: '' }).validate());
  const client = new ClientAccount({ ...profile('student','00001234@s.ubaguio.edu'), idNumber: 'incorrect-client-value' });
  await client.validate();
  assert.equal(client.idNumber, '00001234');
  assert.equal(client.emailVerifiedAt, null);
  assert.equal(ClientAccount.collection.name, 'client_accounts');
});

test('birth dates preserve calendar dates and reject impossible or future birthdays', async () => {
  await new ClientAccount({ ...profile('student','2207315@s.ubaguio.edu'), dateOfBirth: '2004-02-29' }).validate();
  await new ClientAccount(profile('student','2207315@s.ubaguio.edu')).validate();
  for (const dateOfBirth of ['', undefined, '2003-02-29', '2000-13-01', 'not-a-date', '9999-01-01']) {
    await assert.rejects(new ClientAccount({ ...profile('student','2207315@s.ubaguio.edu'), dateOfBirth }).validate());
  }
});
