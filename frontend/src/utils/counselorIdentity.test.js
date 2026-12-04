import test from 'node:test';
import assert from 'node:assert/strict';
import {assignedTo,counselorKey,assignmentValue} from './counselorIdentity.js';
test('assignment identity survives renames and separates duplicate names and deleted accounts',()=>{
  const one={assignedCounselorId:'one',assignedCounselor:'Same Name'},two={assignedCounselorId:'two',assignedCounselor:'Same Name'};
  assert.equal(assignedTo(one,{id:'one',name:'Renamed Person'}),true);
  assert.equal(assignedTo(two,{id:'one',name:'Same Name'}),false);
  assert.notEqual(counselorKey(one),counselorKey(two));
  assert.equal(assignedTo({assignedCounselor:'Same Name'},{id:'one',name:'Same Name'}),false);
  assert.equal(assignmentValue(one),'one');assert.equal(assignmentValue({assignedCounselor:'Deleted Name'}),'saved-assignment');assert.equal(assignmentValue({assignedCounselor:'Unassigned'}),'');
});
