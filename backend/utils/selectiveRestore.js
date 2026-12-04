const mongoose = require('mongoose');

async function selectiveRestore(backup, database = mongoose) {
  if (!backup || backup.system !== 'UB CCSD' || !backup.data || typeof backup.data !== 'object' || Array.isArray(backup.data)) throw Error('Invalid backup file format.');
  const data={...backup.data},hasLegacy=Object.hasOwn(data,'OfficeClosure'),legacy=data.OfficeClosure;
  if(hasLegacy){
    if(!Array.isArray(legacy) || !database.modelNames().includes('SystemSettings'))throw Error('Invalid closure backup.');
    for(const row of legacy){const error=require('./officeClosures').closureError(row);if(error || !mongoose.isObjectIdOrHexString(row?._id))throw Error(error || 'A valid closure ID is required.');}
    if(Object.hasOwn(data,'SystemSettings')){
      if(!Array.isArray(data.SystemSettings) || data.SystemSettings.length!==1)throw Error('The closure backup must contain one System Settings record.');
      data.SystemSettings=data.SystemSettings.map(row=>({...row,officeClosures:require('./officeClosures').mergeClosures(row.officeClosures,legacy)}));
    }
  }
  const entries = Object.entries(data).filter(([name])=>!['User','StaffAccount','ClientAccount','OfficeClosure'].includes(name));
  if (!entries.length && !hasLegacy) throw Error('The backup has no restorable collections. Account records are excluded from selective restore.');
  // Validate every collection before starting any destructive work. Index and
  // insertion failures are also protected by the single database transaction.
  for (const [name,rows] of entries) {
    if (!database.modelNames().includes(name) || !Array.isArray(rows)) throw Error(`Invalid backup collection: ${name}.`);
    const Model = database.model(name);
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw Error(`Invalid record in ${name}.`);
      if (!mongoose.isObjectIdOrHexString(row._id)) throw Error(`A valid record ID is required in ${name}.`);
      await new Model(row).validate();
      if (name==='SystemSettings') {
        const error=require('./bookingSettings').settingsError(row);
        if(error) throw Error(error);
      }
    }
  }
  const session = await database.startSession();
  try {
    await session.withTransaction(async()=>{
      for (const [name,rows] of entries) {
        const Model=database.model(name);
        await Model.deleteMany({}, {session});
        if(rows.length) await Model.insertMany(rows, {session,ordered:true});
      }
      // Older selective files stored closures separately. Restore those into
      // the current settings record without replacing its business hours.
      if(hasLegacy && !Object.hasOwn(data,'SystemSettings')){
        const Settings=database.model('SystemSettings');
        const settings=await Settings.findOne().session(session);
        if(settings){settings.officeClosures=legacy;await settings.validate();await Settings.updateOne({_id:settings._id},{$set:{officeClosures:legacy}},{session});}
        else await new Settings({officeClosures:legacy}).save({session});
      }
    });
  } finally { await session.endSession(); }
  return [...new Set([...entries.map(([name])=>name),...(hasLegacy?['SystemSettings']:[])])];
}
module.exports={selectiveRestore};
