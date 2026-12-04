const test=require('node:test'),assert=require('node:assert/strict');
const {closureError,mergeClosures}=require('../utils/officeClosures');
test('embedded closures validate full and partial days and retain original IDs during consolidation',async()=>{
  const Settings=require('../models/SystemSettings'),mongoose=require('mongoose');
  const id=new mongoose.Types.ObjectId();
  const full={_id:id,date:'2030-01-07',allDay:true,reason:'Holiday',createdBy:'Staff'};
  const partial={_id:new mongoose.Types.ObjectId(),date:'2030-01-08',allDay:false,startTime:'09:00',endTime:'10:00'};
  assert.equal(closureError(full),null);assert.equal(closureError(partial),null);
  assert.ok(closureError({...partial,endTime:'08:00'}));assert.ok(closureError({...full,date:'2030-02-30'}));
  const merged=mergeClosures([full],[full,partial]);assert.equal(merged.length,2);assert.equal(String(merged[0]._id),String(id));
  const settings=new Settings({officeClosures:merged});await settings.validate();assert.equal(String(settings.officeClosures[0]._id),String(id));
  settings.officeClosures[1].endTime='08:00';await assert.rejects(settings.validate());
  assert.equal(mongoose.modelNames().includes('OfficeClosure'),false);
});
test('the full recovery endpoint is absent and invalid selective uploads fail before touching records',async()=>{
  const router=require('../routes/system');assert.equal(router.stack.some(layer=>layer.route?.path==='/recovery-backup'),false);
  const handler=router.stack.find(layer=>layer.route?.path==='/restore').route.stack.at(-1).handle;
  const response={code:200,status(code){this.code=code;return this;},json(data){this.data=data;return this;}};
  await handler({file:{buffer:Buffer.from(JSON.stringify({system:'UB CCSD',format:'encrypted-recovery-v1',ciphertext:'obsolete'}))}},response);assert.equal(response.code,400);assert.equal(response.data.message,'Upload a selective JSON backup.');
});
