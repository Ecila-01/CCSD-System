const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAccountData } = require('../utils/normalizeAccountData');
const { resolveRequestClients } = require('../utils/resolveRequestClients');

test('normalization removes copied profiles, preserves referral answers, and remaps service answers atomically and idempotently', async () => {
  const services = [
    { _id: 's', name: 'Counselling', fields: [{ name: 'email', label: 'Email Address', type: 'email' }, { name: 'concern', label: 'Concern', type: 'text' }, { name: 'preferredDate', label: 'Preferred Date', type: 'date' }] },
    { _id: 'r', name: 'Referral', fields: [{ name: 'studentFirstName', label: 'First Name', type: 'text', namePart: 'first', nameRole: 'student' }, { name: 'idNumber', label: 'ID Number (of Student)', type: 'text' }, { name: 'department', label: 'Department', type: 'select', isSystemLinked: 'departments' }] },
  ];
  const accounts = [{ _id: 'a', firstName: 'Ana', lastName: 'Cruz', email: 'a@s.ubaguio.edu', idNumber: '123', department: 'SIT' }];
  const requests = [{ _id: 'one', serviceId: 's', serviceName: 'Counselling', submittedByClientId: 'a', clientId: 'a', studentName: 'Old copy', studentEmail: 'copy', requestData: { email: 'copy', concern: 'Private concern', preferredDate: '2026-12-07', department: 'SIT', courseYear: 'BSCS' } }, { _id: 'two', serviceId: 'r', serviceName: 'Referral', submittedByClientId: 'a', referrerName: 'copy', requestData: { studentFirstName: 'Jose', idNumber: '456', department: 'SBAA' } }];
  const output = await normalizeAccountData(services, requests, accounts);
  assert.deepEqual(output.services[0].fields.map(f => f.name), ['field_1', 'field_2']);
  assert.equal(output.services[0].fields[1].purpose, 'appointmentDate');
  assert.deepEqual(output.requests[0].requestData, { field_1: 'Private concern', field_2: '2026-12-07' });
  assert.deepEqual(output.requests[1].requestData, { field_1: 'Jose', field_2: '456', field_3: 'SBAA' });
  for (const row of output.requests) for (const key of ['clientId', 'studentName', 'studentEmail', 'referrerName']) assert.equal(row[key], undefined);
  assert.deepEqual(await normalizeAccountData(output.services, output.requests, accounts), output);
  await assert.rejects(normalizeAccountData(services, requests, []), /ownership/);
  await assert.rejects(normalizeAccountData(services, [{ ...requests[0], requestData: { unmapped: 'keep me' } }], accounts), /unmapped/);
});

test('question identities survive editing, reordering and deletion and never reuse retired numbers', async () => {
  const { stableFields } = await import('../../shared/serviceFieldKeys.mjs');
  const first = stableFields([{ _id: 'one', label: 'Question' }, { _id: 'two', label: 'Another question' }]);
  const changed = stableFields([{ ...first.fields[1], label: 'Renamed' }, { label: 'New question' }], { existing: first.fields, nextFieldNumber: first.nextFieldNumber });
  assert.deepEqual(changed.fields.map(f => f.name), ['field_2', 'field_3']);
  assert.throws(() => stableFields([{ name: 'field_1' }], { existing: [changed.fields[0]], nextFieldNumber: 4 }), /retired/);
});

test('staff DTOs join the current account while referral subjects are resolved from form answers without modifying stored data', async () => {
  const stored = [{ _id: 'one', submittedByClientId: 'a', serviceId: 's', serviceName: 'Counselling', requestData: { field_1: 'Concern' } }, { _id: 'two', submittedByClientId: 'a', serviceId: 'r', serviceName: 'Referral', requestData: { field_1: 'Jose', field_2: 'Reyes', field_3: 'SBAA', field_4: '456' } }];
  const chain = rows => ({ select() { return this; }, lean: async () => rows });
  const output = await resolveRequestClients(stored, {
    Clients: { find: () => chain([{ _id: 'a', firstName: 'Ana', lastName: 'Cruz', email: 'current@example.test', department: 'SIT' }]) },
    Services: { find: () => chain([{ _id: 'r', fields: [{ name: 'field_1', namePart: 'first', nameRole: 'student' }, { name: 'field_2', namePart: 'last', nameRole: 'student' }, { name: 'field_3', purpose: 'department' }, { name: 'field_4', purpose: 'studentId' }] }]) },
  });
  assert.equal(output[0].studentName, 'Cruz, Ana');assert.equal(output[0].studentEmail, 'current@example.test');
  assert.equal(output[0].requestData.department, 'SIT');
  assert.equal(output[1].studentName, 'Reyes, Jose');assert.equal(output[1].studentIdNumber, '456');
  assert.equal(output[1].requestData.department, 'SBAA');assert.equal(output[1].referrerEmail, 'current@example.test');
  assert.equal(stored[0].studentName, undefined);assert.equal(stored[0].requestData.department, undefined);
});
