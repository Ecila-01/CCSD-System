const mongoose = require('mongoose');
const closureSchema=new mongoose.Schema({
  date:{type:String,required:true},allDay:{type:Boolean,default:true},startTime:{type:String,default:''},endTime:{type:String,default:''},reason:{type:String,default:'',maxlength:1000},createdBy:{type:String,default:''},
},{timestamps:true});

const SystemSettingsSchema = new mongoose.Schema({
  businessHoursStart: { type: Number, default: 8, min: 0, max: 23, validate: Number.isInteger },
  businessHoursEnd:   { type: Number, default: 16, min: 1, max: 24, validate: Number.isInteger },
  slotIntervalMinutes: { type: Number, default: 30, min: 1, max: 1440, validate: Number.isInteger },
  workingDays: { type: [Number], default: [1, 2, 3, 4, 5] },
  submissionLimitEnabled: { type: Boolean, default: true },
  maxActivePerService: { type: Number, default: 1 },
  officeClosures:{type:[closureSchema],default:[],validate:{validator:values=>values.every(value=>!require('../utils/officeClosures').closureError(value)),message:'An office closure has an invalid date or time range.'}},
}, { timestamps: true });

module.exports = mongoose.model('SystemSettings', SystemSettingsSchema);
