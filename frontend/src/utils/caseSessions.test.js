import test from 'node:test';
import assert from 'node:assert/strict';
import { groupCaseSessions, supportsFollowUp } from '../../../shared/followUpPolicy.mjs';

test('linked sessions form one case, unrelated requests from the same client remain separate, and next appointment is chosen',()=>{
  const sessions=[{_id:'root',status:'Completed',serviceName:'Counselling',submittedByClientId:'client',createdAt:'2026-12-01',sessionNumber:1},{_id:'second',rootCaseId:'root',sessionNumber:2,status:'Completed',createdAt:'2026-12-02'},{_id:'third',rootCaseId:'root',sessionNumber:3,status:'Pending',appointmentDate:'2026-12-14',timeSlot:'09:00',createdAt:'2026-12-03'},{_id:'unrelated',submittedByClientId:'client',status:'Completed',createdAt:'2026-12-04'}];
  const groups=groupCaseSessions(sessions,new Date('2026-12-04T00:00:00Z'));
  assert.equal(groups.length,2);assert.equal(groups[0].sessionCount,3);assert.equal(groups[0].sessionId,'third');assert.equal(groups[0].caseStatus,'Ongoing');assert.equal(groups[0].hasPendingSession,true);assert.equal(groups[0].createdAt,'2026-12-01');assert.equal(groups[1].caseStatus,'Closed');
  assert.equal(sessions[0]._id,'root');
  assert.equal(groups[0].caseLabel,'Follow-up pending');
  assert.equal(groups[1].caseLabel,'Completed');
});
test('case labels show a single follow-up outcome without changing the previous session completion',()=>{
  const root={_id:'root',status:'Completed',sessionNumber:1,createdAt:'2026-12-01'};
  const followUp={_id:'next',rootCaseId:'root',parentSessionId:'root',sessionNumber:2,status:'In-Progress',appointmentDate:'2026-12-14',timeSlot:'09:00',createdAt:'2026-12-04'};
  const now=new Date('2026-12-04T00:00:00Z');
  assert.equal(groupCaseSessions([root],now)[0].caseLabel,'Completed');
  assert.equal(groupCaseSessions([root,followUp],now)[0].caseLabel,'Follow-up scheduled');
  assert.equal(groupCaseSessions([root,{...followUp,status:'Pending'}],now)[0].caseLabel,'Follow-up pending');
  assert.equal(groupCaseSessions([root,{...followUp,status:'Completed'}],now)[0].caseLabel,'Completed');
  assert.equal(root.status,'Completed');
});
test('follow-up eligibility excludes certificates, referrals and services without appointments',()=>{
  assert.equal(supportsFollowUp({serviceName:'Counselling/Coaching',requiresSchedule:true}),true);assert.equal(supportsFollowUp({serviceName:'Career Advising',requiresSchedule:true}),true);
  for(const serviceName of ['Referral','Good Moral Certificate'])assert.equal(supportsFollowUp({serviceName,requiresSchedule:true}),false);
  assert.equal(supportsFollowUp({serviceName:'Counselling',requiresSchedule:false}),false);
});
