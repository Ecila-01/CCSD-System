const mongoose = require('mongoose');

const fieldSchema = new mongoose.Schema({
  name: String,
  purpose: String,
  label: String,
  type: String,
  options: [String],
  required: Boolean,
  section: Number, 
  content: String,
  dependsOnLabel: { type: String, default: "" },
  dependsOnField: String,
  optionsMap: { type: mongoose.Schema.Types.Mixed, default: {} },
  isSystemLinked: String,
  namePart: { type: String, enum: ['first', 'middle', 'last'] },
  nameRole: { type: String, enum: ['student', 'referrer'] }
  
});

const serviceSchema = new mongoose.Schema({
  name: { type: String, required: true },
  status: { type: String, required: true },
  description: { type: String, required: true },
  requiresScheduling: { type: Boolean, default: false },
  image: { type: String },
  nextFieldNumber: { type: Number, default: 1 },
  fields: [fieldSchema],
  archivedFields: [fieldSchema]
});

module.exports = mongoose.model('Service', serviceSchema);
