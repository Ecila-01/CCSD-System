const Client = require('../models/ClientAccount');
const Service = require('../models/Service');
const { fullName } = require('./formValidation');

// Compatibility DTOs for staff screens. These joined properties are never
// written back to ServiceRequest: account profiles have a single source.
async function resolveRequestClients(input, { Clients = Client, Services = Service } = {}) {
  if (!input) return input;
  const rows = (Array.isArray(input) ? input : [input]).map(row => row.toObject ? row.toObject() : { ...row });
  const ids = [...new Set(rows.map(row => row.submittedByClientId).filter(Boolean).map(String))];
  if (!ids.length) return Array.isArray(input) ? rows : rows[0];
  const [clients, services] = await Promise.all([
    Clients.find({ _id: { $in: ids } }).select('clientType firstName middleName lastName email idNumber department course yearLevel mobileNumber dateOfBirth organization').lean(),
    Services.find({ _id: { $in: rows.map(row => row.serviceId).filter(Boolean) } }).select('fields').lean(),
  ]);
  const profiles = new Map(clients.map(client => [String(client._id), client]));
  const definitions = new Map(services.map(service => [String(service._id), service.fields || []]));
  for (const row of rows) {
    const client = profiles.get(String(row.submittedByClientId));
    const fields = definitions.get(String(row.serviceId)) || [];
    const data = { ...row.requestData };
    const referral = /^referral$/i.test(String(row.serviceName).trim());
    const answer = purpose => { const field = fields.find(f => f.purpose === purpose); return field ? data[field.name] || '' : ''; };
    const initials = (client?.middleName?.match(/[\p{L}\p{M}]+/gu) || []).map(word => Array.from(word)[0].toLocaleUpperCase() + '.').join('');
    const name = client ? `${client.lastName}, ${client.firstName}${initials ? ' ' + initials : ''}` : 'Unavailable account';
    row.clientProfile = client ? { clientType: client.clientType, email: client.email, idNumber: client.idNumber || '', department: client.department || '', course: client.course || '', yearLevel: client.yearLevel || '', mobileNumber: client.mobileNumber || '', dateOfBirth: client.dateOfBirth || '', organization: client.organization || '' } : null;
    row.referrerName = referral ? name : '';
    row.referrerEmail = referral ? client?.email || '' : '';
    row.referrerType = referral ? client?.clientType || '' : '';
    const subjectParts = Object.fromEntries(['first', 'middle', 'last'].map(part => [part, data[fields.find(f => f.namePart === part && f.nameRole !== 'referrer')?.name] || '']));
    const subjectInitials = (subjectParts.middle.match(/[\p{L}\p{M}]+/gu) || []).map(word => Array.from(word)[0].toLocaleUpperCase() + '.').join('');
    row.studentName = referral ? (subjectParts.first && subjectParts.last ? `${subjectParts.last}, ${subjectParts.first}${subjectInitials ? ' ' + subjectInitials : ''}` : fullName(fields, data, 'student') || row.studentName || 'Unknown referred person') : name;
    row.studentEmail = referral ? answer('email') : client?.email || '';
    row.studentIdNumber = referral ? answer('studentId') : client?.idNumber || '';
    data.department = referral ? answer('department') : client?.department || '';
    data.courseYear = referral ? answer('course') : client?.course || '';
    data.yearLevel = referral ? answer('yearLevel') : client?.yearLevel || '';
    row.requestData = data;
  }
  return Array.isArray(input) ? rows : rows[0];
}

async function clientDepartmentScope(user) {
  if (user.role === 'admin') return {};
  const { escapeRegex } = require('./counselors');
  const departments = (user.assignedDepartments || []).map(value => new RegExp(`^\\s*${escapeRegex(value.trim())}\\s*$`, 'i'));
  const [clients, referrals] = await Promise.all([
    Client.find({ department: { $in: departments } }).select('_id').lean(),
    Service.find({ name: /^\s*referral\s*$/i }).select('fields').lean(),
  ]);
  const alternatives = [{ serviceName: { $not: /^\s*referral\s*$/i }, submittedByClientId: { $in: clients.map(c => c._id) } }];
  for (const service of referrals) {
    for (const field of service.fields || []) if (field.purpose === 'department' || field.name === 'department') {
      alternatives.push({ serviceId: service._id, [`requestData.${field.name}`]: { $in: departments } });
    }
  }
  // Nest the OR so later concurrent-update guards cannot overwrite it.
  return { $and: [{ $or: alternatives }] };
}
module.exports = { resolveRequestClients, clientDepartmentScope };
