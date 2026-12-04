function closureError(value) {
  if(!value || typeof value.date!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) return 'Enter a valid closure date.';
  const parsed=new Date(value.date+'T00:00:00Z');
  if(Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0,10)!==value.date) return 'Enter a valid closure date.';
  if(value.allDay!==undefined && typeof value.allDay!=='boolean') return 'Choose a full-day or partial-day closure.';
  if(value.allDay===false && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value.startTime || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.endTime || '') || value.startTime>=value.endTime)) return 'Partial closures need a valid start time before the end time.';
  if(value.reason!==undefined && (typeof value.reason!=='string' || value.reason.length>1000)) return 'Use a closure reason of up to 1,000 characters.';
  return null;
}
function mergeClosures(current,legacy) {
  const result=new Map((current || []).map(row=>[String(row._id),row]));
  for(const row of legacy || []) {const error=closureError(row);if(error)throw Error(error);if(!row._id)throw Error('A closure record is missing its ID.');if(!result.has(String(row._id)))result.set(String(row._id),row);}
  return [...result.values()];
}
module.exports={closureError,mergeClosures};
