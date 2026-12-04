const test = require('node:test');
const assert = require('node:assert/strict');
const { createClientRequests } = require('../controllers/clientRequestsController');

test('client requests are scoped to their submitter, paginated, and exclude staff-only data', async () => {
  const records = [
    { _id: 'own-request', submittedByClientId: 'client-a', studentName: 'Ana', serviceName: 'Consultation', status: 'Pending', guestToken: 'secret', caseNotes: [{ text: 'confidential' }], requestData: { privateAnswer: true }, statusUpdates: [{ status: 'Pending', updatedAt: '2026-12-04', note: 'private note', updatedBy: 'Staff' }] },
    { _id: 'referral-about-a', submittedByClientId: 'client-b', clientId: 'client-a', studentEmail: 'a@example.test', serviceName: 'REFERRAL', statusUpdates: [] },
    { _id: 'referral-by-a', submittedByClientId: 'client-a', clientId: 'client-b', serviceName: 'REFERRAL', statusUpdates: [] },
    { _id: 'legacy-email-match', studentEmail: 'a@example.test', statusUpdates: [] },
  ];
  const scopes = [];
  const Model = {
    find(scope) {
      scopes.push(scope);
      return { select() { return this; }, sort() { return this; }, lean: async () => records.filter(row => row.submittedByClientId === scope.submittedByClientId) };
    },
    countDocuments: async scope => { scopes.push(scope); return records.filter(row => row.submittedByClientId === scope.submittedByClientId).length; },
  };
  let output;
  const response = { json(value) { output = value; }, status(value) { this.statusCode = value; return this; } };
  const handler = createClientRequests(Model);
  await handler({ client: { _id: 'client-a' }, query: { clientId: 'client-b', email: 'a@example.test' } }, response);
  assert.deepEqual(scopes, [{ submittedByClientId: 'client-a' }]);
  assert.deepEqual(output.requests.map(row => row._id), ['own-request', 'referral-by-a']);
  assert.equal(output.total, 2);
  assert.equal(output.requests[0].guestToken, undefined);
  assert.equal(output.requests[0].caseNotes, undefined);
  assert.equal(output.requests[0].requestData, undefined);
  assert.deepEqual(output.requests[0].statusUpdates, [{ status: 'Pending', updatedAt: '2026-12-04' }]);
  await handler({ client: { _id: 'client-b' }, query: { page: '2' } }, response);
  assert.deepEqual(output.requests, []);
  await handler({ client: { _id: 'client-a' }, query: { page: '-1' } }, response);
  assert.equal(response.statusCode, 400);
});

test('client pagination keeps every linked session in its case and counts cases separately from sessions', async () => {
  const rows = Array.from({length:21},(_,index)=>({_id:`case-${index}`,submittedByClientId:'owner',status:'Completed',createdAt:`2026-12-${String(index+1).padStart(2,'0')}T00:00:00Z`}));
  rows.push({_id:'follow-up',rootCaseId:'case-20',sessionNumber:2,submittedByClientId:'owner',status:'Pending',createdAt:'2026-12-22T00:00:00Z'});
  const Model={find:()=>({select(){return this;},sort(){return this;},lean:async()=>rows})};
  let output;const res={json:value=>{output=value;}};
  await createClientRequests(Model)({client:{_id:'owner'},query:{}},res);
  assert.equal(output.total,21);assert.equal(output.totalSessions,22);assert.equal(output.pages,2);
  assert.equal(output.requests.length,21);
  assert.ok(output.requests.some(row=>row._id==='case-20'));assert.ok(output.requests.some(row=>row._id==='follow-up'));
});

test('client requests report database failures without disclosing internals', async () => {
  const handler = createClientRequests({ find() { throw Error('private database connection string'); } });
  let code, output;
  await handler({ client: { _id: 'client-a' }, query: {} }, { status(value) { code = value; return this; }, json(value) { output = value; } });
  assert.equal(code, 500);
  assert.equal(output.message, 'Unable to load your requests. Please try again.');
});
