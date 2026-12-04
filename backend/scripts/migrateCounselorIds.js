// Preview by default. Never guesses between staff with the same name.
const path=require('node:path'),fs=require('node:fs/promises'),crypto=require('node:crypto');
const {MongoClient,BSON:{EJSON}}=require('mongodb');
const {counselorIdPlan}=require('../utils/migrateCounselorIds');
require('dotenv').config({path:path.resolve(__dirname,'../.env'),quiet:true});
async function main() {
  const client=new MongoClient(process.env.MONGO_URI,{serverSelectionTimeoutMS:10000});
  const apply=process.argv.includes('--apply');
  try {
    await client.connect();const db=client.db();const session=client.startSession();
    try {await session.withTransaction(async()=>{
      const requests=await db.collection('servicerequests').find({assignmentIdentityVersion:{$exists:false}},{session}).toArray();
      const staff=await db.collection('staff_accounts').find({},{session,projection:{_id:1,name:1,role:1}}).toArray();
      const plan=counselorIdPlan(requests,staff);
      const summary={apply,records:plan.length,results:plan.reduce((counts,item)=>(counts[item.result]=(counts[item.result] || 0)+1,counts),{})};
      console.log(JSON.stringify(summary));
      if(!apply || !plan.length) return;
      const directory=path.resolve(__dirname,'../../_local/account-data-backups');await fs.mkdir(directory,{recursive:true});
      const backup=path.join(directory,`${Date.now()}-counselor-ids-${crypto.randomUUID()}.json`);
      await fs.writeFile(backup,EJSON.stringify({database:db.databaseName,servicerequests:requests},null,2),{flag:'wx',mode:0o600});
      for(const item of plan) await db.collection('servicerequests').updateOne({_id:item.id,assignmentIdentityVersion:{$exists:false}},{$set:item.set},{session});
      console.log(`Original case records backed up to ${backup}`);
    });} finally {await session.endSession();}
    console.log(apply?'Counselor ID migration completed.':'Preview only; use --apply to save.');
  } finally {await client.close();}
}
main().catch(error=>{console.error(`Counselor migration failed: ${error.message}`);process.exitCode=1;});
