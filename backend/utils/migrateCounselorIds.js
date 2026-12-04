function counselorIdPlan(requests,staff) {
  const names=new Map();
  for(const person of staff) {
    if(!['admin','counsellor'].includes(person.role)) continue;
    const name=String(person.name || '').trim();
    if(!names.has(name)) names.set(name,[]);
    names.get(name).push(person._id);
  }
  return requests.filter(row=>!Object.hasOwn(row,'assignmentIdentityVersion')).map(row=>{
    const name=String(row.assignedCounselor || '').trim();
    const matches=names.get(name) || [];
    const id=row.assignedCounselorId || (name && name!=='Unassigned' && matches.length===1 ? matches[0] : null);
    return {id:row._id,set:{assignedCounselorId:id,assignmentIdentityVersion:1,...(!Object.hasOwn(row,'decisionVersion')?{decisionVersion:0}:{})},result:id?'linked':!name || name==='Unassigned'?'unassigned':matches.length>1?'ambiguous':'previous account'};
  });
}
module.exports={counselorIdPlan};
