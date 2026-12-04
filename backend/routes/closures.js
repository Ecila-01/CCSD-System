const express=require('express'),mongoose=require('mongoose');
const router=express.Router();
const Settings=require('../models/SystemSettings');
const {closureError}=require('../utils/officeClosures');
const {requireAuth,requireRole}=require('../middleware/auth');
const adminOnly=[requireAuth,requireRole('admin')];
// Keep the calendar API stable; records now live inside SystemSettings.
router.get('/',async(req,res)=>{
  try {const settings=await Settings.findOne().select('officeClosures');res.json([...(settings?.officeClosures || [])].sort((a,b)=>a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)));}
  catch {res.status(500).json({message:'Server error fetching closures'});}
});
router.post('/',adminOnly,async(req,res)=>{
  try {
    const {date,allDay=true,startTime='',endTime='',reason=''}=req.body;
    const error=closureError({date,allDay,startTime,endTime,reason});if(error)return res.status(400).json({message:error});
    const closure={_id:new mongoose.Types.ObjectId(),date,allDay,startTime:allDay?'':startTime,endTime:allDay?'':endTime,reason,createdBy:String(req.user.id),createdAt:new Date(),updatedAt:new Date()};
    const settings=await Settings.findOneAndUpdate({},{$push:{officeClosures:closure}},{returnDocument:'after',upsert:true,runValidators:true});
    res.status(201).json(settings.officeClosures.find(row=>String(row._id)===String(closure._id)));
  } catch {res.status(400).json({message:'The office closure could not be saved.'});}
});
router.delete('/:id',adminOnly,async(req,res)=>{
  if(!mongoose.isObjectIdOrHexString(req.params.id))return res.status(400).json({message:'Invalid closure reference.'});
  try {const settings=await Settings.findOneAndUpdate({'officeClosures._id':req.params.id},{$pull:{officeClosures:{_id:req.params.id}}},{returnDocument:'after'});if(!settings)return res.status(404).json({message:'Closure not found.'});res.json({message:'Closure removed'});}
  catch {res.status(500).json({message:'Server error deleting closure'});}
});
module.exports=router;
