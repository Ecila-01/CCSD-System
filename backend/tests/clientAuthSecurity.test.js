const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { clientProfile, publicClient, hashOtp, otpMatches } = require('../utils/clientAccountAuth');
const { createRequireClient } = require('../middleware/clientAuth');

test('OTP hashes are purpose-bound, salted, and compared without exposing the code', t => {
  const previous = process.env.JWT_SECRET;process.env.JWT_SECRET=crypto.randomBytes(32).toString('hex');
  t.after(()=>{if(previous===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=previous;});
  const client={email:'ana@s.ubaguio.edu',otpPurpose:'registration',otpSalt:'first-salt'};
  client.otpHash=hashOtp(client.email,client.otpPurpose,client.otpSalt,'123456');
  assert.ok(otpMatches(client,'123456'));
  assert.ok(!otpMatches(client,'123457'));
  assert.ok(!otpMatches({...client,otpPurpose:'password-reset'},'123456'));
  assert.ok(!otpMatches({...client,otpSalt:'new-salt'},'123456'));
  assert.notEqual(client.otpHash,'123456');
});

test('profile input and public account output cannot carry credentials or privileges', () => {
  const profile=clientProfile({clientType:'employee',email:' ANA@E.UBAGUIO.EDU ',firstName:'Ana',course:'ignored',yearLevel:'ignored',idNumber:'not-an-employee-id',role:'admin',active:false,password:'not-a-hash',emailVerifiedAt:new Date()});
  assert.equal(profile.email,'ana@e.ubaguio.edu');assert.equal(profile.course,'');assert.equal(profile.yearLevel,'');
  assert.equal(profile.idNumber,'');
  for(const key of ['role','active','password','emailVerifiedAt'])assert.ok(!Object.hasOwn(profile,key));
  const output=publicClient({_id:'test-id',...profile,password:'hashed',otpHash:'secret',otpSalt:'secret',authVersion:1});
  for(const key of ['password','otpHash','otpSalt','authVersion'])assert.ok(!Object.hasOwn(output,key));
});

test('client sessions reject staff tokens, inactive accounts, and pre-reset sessions', async t => {
  const previous=process.env.JWT_SECRET;process.env.JWT_SECRET=crypto.randomBytes(32).toString('hex');
  t.after(()=>{if(previous===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=previous;});
  let account={_id:'000000000000000000000001',active:true,emailVerifiedAt:new Date(),authVersion:1};
  const middleware=createRequireClient({findById:()=>({select:async()=>account})});
  const sign=version=>jwt.sign({role:'client',version},process.env.JWT_SECRET,{subject:String(account._id),audience:'ccsd-client'});
  async function check(token) {
    let status=200,passed=false;
    await middleware({headers:{authorization:`Bearer ${token}`}}, {status(value){status=value;return this;},json(){}},()=>{passed=true;});
    return {status,passed};
  }
  assert.deepEqual(await check(sign(1)),{status:200,passed:true});
  assert.deepEqual(await check(sign(0)),{status:401,passed:false});
  const staff=jwt.sign({user:{id:String(account._id),role:'admin'}},process.env.JWT_SECRET);
  assert.equal((await check(staff)).status,401);
  account.active=false;assert.equal((await check(sign(1))).status,401);
});

test('shared input validation applies exact domains and rejects bcrypt truncation and mismatched passwords', async () => {
  const {clientEmailError,clientPasswordError,studentIdFromEmail}=await import('../utils/clientAuthValidation.mjs');
  assert.equal(studentIdFromEmail(' 2207315@S.UBAGUIO.EDU '),'2207315');
  assert.equal(studentIdFromEmail('0000123@s.ubaguio.edu'),'0000123');
  assert.equal(studentIdFromEmail('2207315@s.ubaguio.edu.attacker.test'),'');
  assert.equal(clientEmailError('2207315@S.UBAGUIO.EDU','student'),'');
  assert.ok(clientEmailError('admin@s.ubaguio.edu','student'));
  assert.equal(studentIdFromEmail('admin@s.ubaguio.edu'),'');
  assert.ok(clientEmailError('ana@s.ubaguio.edu.attacker.test','student'));
  assert.ok(clientEmailError('ana@s.ubaguio.edu','employee'));
  assert.equal(clientEmailError('ana@example.com','alumni_outsider'),'');
  assert.ok(clientPasswordError('short','short'));
  assert.ok(clientPasswordError('secure password','different password'));
  assert.ok(clientPasswordError('é'.repeat(40)));
  assert.equal(clientPasswordError('Correct password 123!','Correct password 123!'),'');
});
