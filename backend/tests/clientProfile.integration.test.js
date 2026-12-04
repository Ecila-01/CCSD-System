const test=require('node:test'),assert=require('node:assert/strict'),mongoose=require('mongoose'),path=require('node:path'),crypto=require('node:crypto');
test('student, employee and alumni profile edits persist while passwords, verification, and ownership stay unchanged',{skip:process.env.RUN_PROFILE_INTEGRATION!=='1'},async t=>{
  require('dotenv').config({path:path.resolve(__dirname,'../.env'),quiet:true});await mongoose.connect(process.env.MONGO_URI,{serverSelectionTimeoutMS:10000});
  const suffix=crypto.randomBytes(8).toString('hex');const Clients=mongoose.model('ClientProfile_'+suffix,require('../models/ClientAccount').schema.clone(),'_test_client_profile_'+suffix);await Clients.createCollection();t.after(async()=>{await Clients.collection.drop().catch(()=>{});await mongoose.disconnect();});
  const password='$2b$10$'+'a'.repeat(53);const base={firstName:'Ana',lastName:'Cruz',dateOfBirth:'2000-01-01',mobileNumber:'09123456789',password,emailVerifiedAt:new Date(),active:true,authVersion:4,otpHash:'unchanged'};
  const student=await Clients.create({...base,clientType:'student',email:'123@s.ubaguio.edu',department:'SIT',course:'BSCS',yearLevel:'4th Year'});
  const employee=await Clients.create({...base,clientType:'employee',email:'employee@e.ubaguio.edu',department:'CCSD'});
  const alumni=await Clients.create({...base,clientType:'alumni_outsider',email:'alumni@example.test'});
  const handler=require('../controllers/clientProfileController').createUpdateClientProfile(Clients);
  const call=async(client,body)=>{const response={code:200,status(code){this.code=code;return this;},json(data){this.data=data;return this;}};await handler({client,body},response);return response;};
  const edited=await call(student,{firstName:'Ana Marie',department:'SBAA',course:'BSA',yearLevel:'3rd Year',mobileNumber:'09991234567',idNumber:'wrong',password:'wrong',active:false});assert.equal(edited.code,200);assert.equal(edited.data.idNumber,'123');
  const saved=await Clients.findById(student._id).select('+password +authVersion +otpHash');assert.equal(saved.firstName,'Ana Marie');assert.equal(saved.password,password);assert.equal(saved.authVersion,4);assert.equal(saved.otpHash,'unchanged');assert.ok(saved.emailVerifiedAt);assert.equal(saved.active,true);
  assert.equal((await call(employee,{department:'Registrar',idNumber:'wrong',course:'wrong'})).code,200);const savedEmployee=await Clients.findById(employee._id);assert.equal(savedEmployee.department,'Registrar');assert.equal(savedEmployee.idNumber,'');assert.equal(savedEmployee.course,'');
  const editedAlumni=await call(alumni,{idNumber:'2000123',organization:'Community organization',department:'',course:''});assert.equal(editedAlumni.code,200);assert.equal((await Clients.findById(alumni._id)).idNumber,'2000123');
  assert.equal((await call(student,{lastName:''})).code,400);assert.equal((await Clients.findById(student._id)).lastName,'Cruz');
  assert.equal((await call(student,{email:'new@example.test'})).code,400);
});
