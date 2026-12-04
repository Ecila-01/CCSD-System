const path=require('node:path'),fs=require('node:fs/promises'),crypto=require('node:crypto');
const {MongoClient,ObjectId,BSON:{EJSON}}=require('mongodb');
const {mergeClosures}=require('../utils/officeClosures');
require('dotenv').config({path:path.resolve(__dirname,'../.env'),quiet:true});
async function main(){
 const client=new MongoClient(process.env.MONGO_URI,{serverSelectionTimeoutMS:10000}),apply=process.argv.includes('--apply');
 try{
  await client.connect();const db=client.db();
  if(!(await db.listCollections({name:'officeclosures'},{nameOnly:true}).toArray()).length){console.log('Office closures already consolidated; no separate collection exists.');return;}
  const session=client.startSession();
  try{await session.withTransaction(async()=>{
   const closures=await db.collection('officeclosures').find({},{session}).toArray();
   const settings=await db.collection('systemsettings').find({},{session}).toArray();
   if(settings.length>1)throw Error('Multiple System Settings records exist; consolidate them before migrating.');
   const current=settings[0] || {_id:new ObjectId(),businessHoursStart:8,businessHoursEnd:16,slotIntervalMinutes:30,workingDays:[1,2,3,4,5],submissionLimitEnabled:true,maxActivePerService:1};
   const merged=mergeClosures(current.officeClosures || [],closures);
   console.log(JSON.stringify({apply,sourceClosures:closures.length,existingEmbeddedClosures:(current.officeClosures || []).length,resultClosures:merged.length}));
   if(!apply)return;
   const directory=path.resolve(__dirname,'../../_local/account-data-backups');await fs.mkdir(directory,{recursive:true});
   const backup=path.join(directory,`${Date.now()}-office-closures-${crypto.randomUUID()}.json`);
   await fs.writeFile(backup,EJSON.stringify({database:db.databaseName,officeclosures:closures,systemsettings:settings},null,2),{flag:'wx',mode:0o600});
   if(settings.length)await db.collection('systemsettings').updateOne({_id:current._id},{$set:{officeClosures:merged}},{session});
   else await db.collection('systemsettings').insertOne({...current,officeClosures:merged},{session});
   await db.collection('officeclosures').deleteMany({},{session});
   console.log(`Original records backed up to ${backup}`);
  });}finally{await session.endSession();}
  if(apply){if(await db.collection('officeclosures').countDocuments())throw Error('New legacy closure records appeared; rerun the migration before removing the source collection.');await db.collection('officeclosures').drop();console.log('Closures saved in System Settings; the empty legacy collection was removed.');}
  else console.log('Preview only; use --apply to consolidate.');
 }finally{await client.close();}
}
main().catch(error=>{console.error(`Closure migration failed: ${error.message}`);process.exitCode=1;});
