const test=require('node:test'),assert=require('node:assert/strict');
const {counselorIdPlan}=require('../utils/migrateCounselorIds');
const {assignmentFor,assignedStaff}=require('../utils/counselorIdentity');
const {versionClause,validVersion}=require('../utils/requestDecision');

test('legacy counselor migration links unique accounts once and preserves ambiguous/deleted names without guessing',()=>{
  const staff=[{_id:'one',name:'Same Name',role:'counsellor'},{_id:'two',name:'Same Name',role:'admin'},{_id:'three',name:'Unique Name',role:'counsellor'}];
  const requests=[{_id:'a',assignedCounselor:'Same Name'},{_id:'b',assignedCounselor:'Deleted Person'},{_id:'c',assignedCounselor:'Unique Name'},{_id:'d',assignedCounselor:'Unassigned'}];
  const plan=counselorIdPlan(requests,staff);
  assert.deepEqual(plan.map(row=>row.result),['ambiguous','previous account','linked','unassigned']);
  assert.equal(plan[2].set.assignedCounselorId,'three');
  assert.equal(requests[1].assignedCounselor,'Deleted Person');
  const migrated=requests.map((row,index)=>({...row,...plan[index].set}));
  assert.deepEqual(counselorIdPlan(migrated,[...staff,{_id:'four',name:'Deleted Person',role:'admin'}]),[]);
});
test('deleted counselor assignments keep their names and IDs while notifications never fall back to a name match',async()=>{
  const id='000000000000000000000001',request={assignedCounselorId:id,assignedCounselor:'Saved Name'};
  let queries=0;
  const Staffs={findOne(query){queries++;assert.equal(query._id,id);return null;}};
  assert.deepEqual(await assignmentFor(id,request,Staffs),request);
  assert.equal(queries,0);
  assert.equal(await assignedStaff(request,Staffs),null);
  assert.equal(queries,1);
  assert.equal(await assignedStaff({assignedCounselor:'Saved Name'},Staffs),null);
  await assert.rejects(assignmentFor('bad',request,Staffs),error=>error.status===400);
  assert.deepEqual(await assignmentFor(null,request,Staffs),{assignedCounselorId:null,assignedCounselor:'Unassigned'});
  assert.equal(validVersion(undefined),false);assert.equal(validVersion(-1),false);assert.equal(validVersion(0),true);
  assert.deepEqual(versionClause(0),{$or:[{decisionVersion:0},{decisionVersion:{$exists:false}}]});
});
