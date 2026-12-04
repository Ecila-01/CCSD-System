async function notifyClientReply(request) {
  const Staff = require('../models/StaffAccount');
  let recipients = [];
  if (request.assignedCounselor && request.assignedCounselor !== 'Unassigned') {
    const assigned = await require('./counselorIdentity').assignedStaff(request);
    if (assigned) recipients = [assigned];
  }
  if (!recipients.length) {
    const resolved = await require('./resolveRequestClients').resolveRequestClients(request);
    recipients = await require('./counselors').findCounselorsForDepartment(resolved.requestData?.department);
  }
  if (!recipients.length) recipients = await Staff.find({ role: 'admin' }).select('_id');
  if (recipients.length) await require('../models/Notification').insertMany(recipients.map(recipient => ({ recipientId: recipient._id, type: 'client_message', title: 'New client message', message: `A client sent a message about ${request.serviceName}.`, relatedRequestId: request._id })));
}
module.exports = { notifyClientReply };
