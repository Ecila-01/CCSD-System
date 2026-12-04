const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');

test('client replies enforce ownership, use verified authors, preserve private notes, and restrict each side to its own read receipt', async t => {
  const previous = process.env.JWT_SECRET;process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
  t.after(()=>{if(previous===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=previous;});
  const express=require('express'),mongoose=require('mongoose');
  const Request=require('../models/ServiceRequest'),Client=require('../models/ClientAccount'),Staff=require('../models/StaffAccount');
  const id='000000000000000000000001',owner='000000000000000000000002',other='000000000000000000000003',staffId='000000000000000000000004';
  const row={_id:id,submittedByClientId:owner,clientId:other,serviceName:'Referral',requestData:{},caseNotes:[{text:'Private note'}],clientMessages:[{_id:new mongoose.Types.ObjectId(),text:'Message from counselor',author:'Counselor',authorId:staffId,createdAt:new Date(),readAt:null}]};
  const notify=require('../utils/notifyClientReply');let notifications=0,allowed=true;
  t.mock.method(notify,'notifyClientReply',async value=>{assert.equal(value.submittedByClientId,owner);notifications++;});
  t.mock.method(Client,'findById',value=>({select:async()=>({_id:value,active:true,emailVerifiedAt:new Date(),authVersion:0,firstName:'Ana',middleName:'Maria',lastName:'Cruz'})}));
  t.mock.method(Staff,'findById',()=>({select:async()=>({name:'Counselor',role:'admin'})}));
  t.mock.method(Request,'findOneAndUpdate',async(query,update,options)=>{
    if(!allowed || query._id!==id || (query.submittedByClientId && String(query.submittedByClientId)!==owner))return null;
    if(update.$push){row.clientMessages.push({_id:new mongoose.Types.ObjectId(),...update.$push.clientMessages});return row;}
    const filter=options.arrayFilters[0],ids=filter['message._id'].$in.map(String);
    for(const message of row.clientMessages){
      if(!ids.includes(String(message._id)))continue;
      if(update.$set['clientMessages.$[message].staffReadAt'] && message.senderRole==='client')message.staffReadAt=update.$set['clientMessages.$[message].staffReadAt'];
      if(update.$set['clientMessages.$[message].readAt'] && message.senderRole!=='client')message.readAt=update.$set['clientMessages.$[message].readAt'];
    }
    return row;
  });
  const app=express();app.use(express.json());app.use('/api/requests',require('../routes/requests'));app.use('/api/client-auth',require('../routes/clientAuthRoutes'));
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const clientToken=value=>jwt.sign({role:'client',version:0},process.env.JWT_SECRET,{subject:value,audience:'ccsd-client',expiresIn:'1h'});
  const staffToken=jwt.sign({user:{id:staffId,role:'admin'}},process.env.JWT_SECRET);
  const call=(path,token,body,method='POST')=>fetch(`http://127.0.0.1:${server.address().port}${path}`,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});
  const path=`/api/client-auth/requests/${id}/messages`;
  assert.equal((await call(path,null,{text:'Hello'})).status,401);
  assert.equal((await call(path,staffToken,{text:'Hello'})).status,401);
  assert.equal((await call(path,clientToken(other),{text:'Not mine'})).status,404);
  assert.equal((await call(path,clientToken(owner),{text:' '})).status,400);
  assert.equal((await call(path,clientToken(owner),{text:'x'.repeat(5001)})).status,400);
  const response=await call(path,clientToken(owner),{text:'Can we discuss my appointment?',senderRole:'staff',author:'Forged staff',authorId:staffId,clientAuthorId:other,caseNotes:[{text:'overwrite'}]});
  assert.equal(response.status,201);const data=await response.json();const reply=data.clientMessages.at(-1);
  assert.equal(reply.senderRole,'client');assert.equal(reply.author,'Cruz, Ana M.');assert.equal(reply.clientAuthorId,undefined);assert.equal(reply.authorId,undefined);
  assert.equal(row.clientMessages.at(-1).clientAuthorId,owner);assert.equal(row.caseNotes[0].text,'Private note');assert.equal(notifications,1);
  const messageIds=row.clientMessages.map(message=>String(message._id));
  assert.equal((await call(`${path}/read`,clientToken(owner),{messageIds},'PATCH')).status,200);
  assert.ok(row.clientMessages[0].readAt);assert.equal(row.clientMessages[1].readAt,null);assert.equal(row.clientMessages[1].staffReadAt,null);
  const staffRead=`/api/requests/${id}/messages/read`;
  assert.equal((await call(staffRead,clientToken(owner),{messageIds},'PATCH')).status,401);
  allowed=false;assert.equal((await call(staffRead,staffToken,{messageIds},'PATCH')).status,404);allowed=true;
  assert.equal((await call(staffRead,staffToken,{messageIds},'PATCH')).status,200);assert.ok(row.clientMessages[1].staffReadAt);assert.equal(row.clientMessages[0].staffReadAt,undefined);
});

test('message schema requires a client author for replies and a staff author for staff messages', async()=>{
  const Request=require('../models/ServiceRequest');
  const base={serviceName:'Counselling',requestData:{}};
  const client=new Request({...base,clientMessages:[{text:'Reply',author:'Client',senderRole:'client',clientAuthorId:'000000000000000000000001'}]});
  await client.validate();assert.equal(client.clientMessages[0].authorId,undefined);
  await assert.rejects(new Request({...base,clientMessages:[{text:'Forged',author:'Client',senderRole:'client'}]}).validate());
  await assert.rejects(new Request({...base,clientMessages:[{text:'Staff message',author:'Staff'}]}).validate());
});
