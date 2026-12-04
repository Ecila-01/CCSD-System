const Staff = require('../models/StaffAccount');
const mongoose = require('mongoose');

async function assignmentFor(id, previous, Staffs=Staff) {
  if (id===null || id==='') return {assignedCounselorId:null,assignedCounselor:'Unassigned'};
  if (!mongoose.isObjectIdOrHexString(id)) throw Object.assign(Error('Select a valid counselor.'),{status:400});
  // Retaining a previous assignment is allowed even after actual account deletion.
  if (String(previous.assignedCounselorId || '')===String(id)) return {assignedCounselorId:previous.assignedCounselorId,assignedCounselor:previous.assignedCounselor};
  const staff=await Staffs.findOne({_id:id,role:{$in:['admin','counsellor']}}).select('name');
  if (!staff) throw Object.assign(Error('That counselor account is no longer available. Select another counselor.'),{status:400});
  return {assignedCounselorId:staff._id,assignedCounselor:staff.name};
}
async function assignedStaff(request, Staffs=Staff) {
  if (!request.assignedCounselorId) return null;
  return Staffs.findOne({_id:request.assignedCounselorId,role:{$in:['admin','counsellor']}});
}
function assignmentChanged(previous,next) {
  return String(previous.assignedCounselorId || '')!==String(next.assignedCounselorId || '') || previous.assignedCounselor!==next.assignedCounselor;
}
module.exports={assignmentFor,assignedStaff,assignmentChanged};
