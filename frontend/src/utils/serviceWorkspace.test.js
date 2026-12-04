import test from 'node:test';
import assert from 'node:assert/strict';
import { attentionReasons, closedRequest, completedRequest, manilaDay, requestPath, workflowFor, workspaceRows } from './serviceWorkspace.js';

test('service workspaces keep certificate and referral workflows separate while retaining other services', () => {
  const rows = [
    {_id:'root',serviceName:'Counselling/Coaching',status:'Completed',sessionNumber:1,createdAt:'2026-12-01'},
    {_id:'next',rootCaseId:'root',parentSessionId:'root',serviceName:'Counselling/Coaching',status:'Pending',sessionNumber:2,createdAt:'2026-12-04'},
    {_id:'referral',serviceName:'Referral',status:'Pending'},
    {_id:'certificate',serviceName:'Good Moral Certificate',status:'Ready for Pickup'},
    {_id:'custom',serviceName:'New service',status:'Pending',createdAt:'2026-12-03'},
  ];
  assert.equal(workflowFor(rows[2]),'referrals');
  assert.equal(workflowFor(rows[3]),'good-moral');
  const consultations = workspaceRows(rows,'consultations');
  assert.equal(consultations.length,2);
  const linked = consultations.find(row=>row.caseRootId==='root');
  assert.equal(linked.sessions.length,2);
  assert.equal(closedRequest(linked),false);
  assert.equal(completedRequest(linked),false);
  assert.equal(requestPath(linked),'/consultations?case=next');
  assert.equal(requestPath(rows[2]),'/referrals?case=referral');
  assert.equal(requestPath(rows[3]),'/good-moral?case=certificate');
  assert.equal(closedRequest(rows[3]),false);
});

test('dashboard attention respects message direction and read receipts, and uses Philippine calendar dates', () => {
  const request = {status:'Completed',clientMessages:[
    {senderRole:'staff',readAt:null},
    {senderRole:'client',staffReadAt:null},
    {senderRole:'client',staffReadAt:'2026-12-04'},
  ]};
  assert.deepEqual(attentionReasons(request),['1 unread client message']);
  assert.deepEqual(attentionReasons({status:'Pending'}),['Pending review']);
  assert.deepEqual(attentionReasons({status:'Reschedule Requested'}),['Reschedule requested']);
  assert.equal(manilaDay(new Date('2026-12-03T16:30:00Z')),'2026-12-04');
  assert.equal(closedRequest({status:'Cancelled'}),true);
  assert.equal(completedRequest({status:'Cancelled'}),false);
});
