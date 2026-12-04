const Client=require('../models/ClientAccount');
const {clientProfile,publicClient}=require('../utils/clientAccountAuth');
const editable=['firstName','middleName','lastName','dateOfBirth','department','course','yearLevel','mobileNumber','organization'];
function createUpdateClientProfile(Model=Client) {
  return async(req,res)=>{
    try {
      if ((Object.hasOwn(req.body,'email') && req.body.email!==req.client.email) || (Object.hasOwn(req.body,'clientType') && req.body.clientType!==req.client.clientType)) return res.status(400).json({message:'Your verified email and account type cannot be changed here.'});
      const keys=[...editable,...(req.client.clientType==='alumni_outsider'?['idNumber']:[])];
      const changes=Object.fromEntries(keys.filter(key=>Object.hasOwn(req.body,key)).map(key=>[key,req.body[key]]));
      if(!Object.keys(changes).length || Object.values(changes).some(value=>typeof value!=='string')) return res.status(400).json({message:'Enter valid profile details.'});
      const profile=clientProfile({...publicClient(req.client),...changes});
      // Use the registration schema's full validation/normalization without
      // reading or replacing the account's password, OTPs, or privileges.
      const candidate=new Model({...profile,password:'$2b$10$'+'a'.repeat(53)});
      await candidate.validate();profile.idNumber=candidate.idNumber;
      const update=Object.fromEntries([...editable,'idNumber'].map(key=>[key,candidate[key]]));
      // Conditional requirements depend on document.clientType, which query
      // validators cannot see. The complete candidate was validated above;
      // guard its fixed identity and write only those validated profile fields.
      const saved=await Model.findOneAndUpdate({_id:req.client._id,active:true,email:req.client.email,clientType:req.client.clientType,emailVerifiedAt:{$ne:null}},{$set:update},{returnDocument:'after',runValidators:false});
      if(!saved) return res.status(409).json({message:'Your account changed. Refresh and try again.'});
      return res.json(publicClient(saved));
    } catch(error) {
      if(error.name==='ValidationError') return res.status(400).json({message:Object.values(error.errors)[0].message});
      return res.status(500).json({message:'Your details could not be saved. Please try again.'});
    }
  };
}
module.exports={createUpdateClientProfile};
