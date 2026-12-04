const test = require('node:test');
const assert = require('node:assert/strict');

test('client registration, OTP limits, login isolation, and single-use password resets against MongoDB', {
  skip: process.env.RUN_CLIENT_AUTH_INTEGRATION !== '1', timeout: 90000,
}, async t => {
  const path = require('node:path'), crypto = require('node:crypto');
  require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });
  process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
  const mongoose = require('mongoose'), express = require('express'), bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken');
  const ClientAccount = require('../models/ClientAccount');
  const { createClientAuth } = require('../controllers/clientAuthController');
  const { createRequireClient } = require('../middleware/clientAuth');
  const { requireAuth } = require('../middleware/auth');
  const { publicClient, secretSelection } = require('../utils/clientAccountAuth');
  const connection = mongoose.createConnection(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000, connectTimeoutMS: 5000 });
  try { await connection.asPromise(); } catch (error) { throw Error(`Integration database unavailable (${error.code || error.name}).`); }
  const name = `_test_client_auth_${crypto.randomBytes(10).toString('hex')}`;
  const Model = connection.model('ClientAuthIntegration', ClientAccount.schema, name);
  const sent = [];
  const controller = createClientAuth({ Model, sendOtp: async (email, otp, purpose) => { sent.push({ email, otp, purpose }); } });
  const app = express();app.use(express.json());
  for (const [route, handler] of Object.entries({ register: controller.register, 'verify-email': controller.verifyEmail,
    'resend-verification': controller.resendVerification, login: controller.login, 'forgot-password': controller.forgotPassword, 'reset-password': controller.resetPassword })) app.post(`/${route}`, handler);
  app.get('/me', createRequireClient(Model), (req,res)=>res.json(publicClient(req.client)));
  app.get('/staff-only', requireAuth, (req,res)=>res.json({ ok: true }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    assert.match(name, /^_test_client_auth_[a-f0-9]+$/);
    try { await connection.collection(name).drop(); } catch(error) { if(error.code!==26)throw error; }
    await connection.close();
  });
  await Model.init();
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (route, body) => { const response=await fetch(`${base}/${route}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:response.status,data:await response.json()}; };
  const get = async (route, token) => { const response=await fetch(`${base}/${route}`,{headers:{Authorization:`Bearer ${token}`}});return {status:response.status,data:await response.json()}; };
  const email = `ccsd-auth-test-${crypto.randomBytes(6).toString('hex')}@s.ubaguio.edu`;
  const password = 'Original password 123!';
  const profile = { clientType:'student',email,firstName:'Ana',middleName:'',lastName:'Cruz',dateOfBirth:'2002-05-01',department:'SIT',course:'BSIT',yearLevel:'1st Year',idNumber:'TEST-0001',mobileNumber:'09171234567',password,confirmPassword:password };
  assert.equal((await post('register',{...profile,email:'test@e.ubaguio.edu'})).status,400);
  assert.equal(await Model.countDocuments({}),0);
  assert.equal((await post('register',{...profile,role:'admin',emailVerifiedAt:new Date(),active:false})).status,201);
  let account=await Model.findOne({email}).select(secretSelection);
  assert.equal(account.idNumber,email.split('@')[0]);
  assert.equal(account.emailVerifiedAt,null);assert.equal(account.active,true);
  assert.ok(await bcrypt.compare(password,account.password));
  assert.notEqual(account.otpHash,sent.at(-1).otp);
  assert.equal((await post('login',{email,password})).status,403);
  assert.equal((await post('login',{email,password:'Incorrect password'})).status,401);
  const registrationOtp=sent.at(-1).otp;
  assert.equal((await post('reset-password',{email,otp:registrationOtp,newPassword:password,confirmPassword:password})).status,400);
  const wrong = registrationOtp === '111111' ? '222222' : '111111';
  for(let i=0;i<5;i++) assert.equal((await post('verify-email',{email,otp:wrong})).status,400);
  assert.equal((await post('verify-email',{email,otp:registrationOtp})).status,400);
  let mailCount=sent.length;
  await post('resend-verification',{email});assert.equal(sent.length,mailCount);
  await Model.updateOne({email},{$set:{otpLastSentAt:new Date(Date.now()-61000)}});
  assert.equal((await post('resend-verification',{email})).status,200);
  const code=sent.at(-1).otp;
  const verifications=await Promise.all([post('verify-email',{email,otp:code}),post('verify-email',{email,otp:code})]);
  assert.deepEqual(verifications.map(r=>r.status).sort(),[200,400]);
  account=await Model.findOne({email}).select(secretSelection);assert.ok(account.emailVerifiedAt);assert.equal(account.otpHash,undefined);
  const loggedIn=await post('login',{email,password});assert.equal(loggedIn.status,200);
  for(const key of ['password','otpHash','otpSalt','otpAttempts','authVersion']) assert.equal(Object.hasOwn(loggedIn.data.client,key),false);
  const token=loggedIn.data.token;
  assert.equal((await get('me',token)).status,200);
  assert.equal((await get('staff-only',token)).status,401);
  const staffToken=jwt.sign({user:{id:String(account._id),role:'admin'}},process.env.JWT_SECRET);
  assert.equal((await get('me',staffToken)).status,401);
  assert.equal((await post('register',{...profile,password:'Different password!',confirmPassword:'Different password!'})).status,409);
  await assert.rejects(Model.create({...profile,password:account.password}),error=>error.code===11000);
  assert.equal((await post('login',{email,password})).status,200);
  const unknown=await post('forgot-password',{email:'not-registered@example.test'});
  const known=await post('forgot-password',{email});assert.deepEqual(unknown,known);
  const resetOtp=sent.at(-1).otp;
  assert.equal((await post('verify-email',{email,otp:resetOtp})).status,400);
  await Model.updateOne({email},{$set:{otpExpiresAt:new Date(Date.now()-1)}});
  assert.equal((await post('reset-password',{email,otp:resetOtp,newPassword:'New password 123!',confirmPassword:'New password 123!'})).status,400);
  await Model.updateOne({email},{$set:{otpLastSentAt:new Date(Date.now()-61000)}});
  await post('forgot-password',{email});
  const fresh=sent.at(-1).otp,newPassword='New password 123!';
  const resets=await Promise.all([post('reset-password',{email,otp:fresh,newPassword,confirmPassword:newPassword}),post('reset-password',{email,otp:fresh,newPassword,confirmPassword:newPassword})]);
  assert.deepEqual(resets.map(r=>r.status).sort(),[200,400]);
  assert.equal((await get('me',token)).status,401);
  assert.equal((await post('login',{email,password})).status,401);
  assert.equal((await post('login',{email,password:newPassword})).status,200);
  const normal=await Model.findOne({email});assert.equal(normal.password,undefined);assert.equal(normal.otpHash,undefined);
  // A delivery failure clears only its own code and permits a subsequent retry.
  const failing=createClientAuth({Model,sendOtp:async()=>{throw Error('test delivery unavailable');}});
  const failingEmail=email.replace('@s.', '-delivery@s.');
  let failureStatus;await failing.register({body:{...profile,email:failingEmail}}, {status(value){failureStatus=value;return this;},json(){return this;}});
  assert.equal(failureStatus,503);
  const failed=await Model.findOne({email:failingEmail}).select(secretSelection);assert.equal(failed.otpHash,undefined);
  assert.equal((await post('register',{...profile,email:failingEmail})).status,201);
});
