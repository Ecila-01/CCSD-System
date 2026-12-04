async function notifyFollowUp(session, confirmed) {
  const Client = require('../models/ClientAccount');
  const Notification = require('../models/Notification');
  const mailer = require('./mailer');
  let emailNotificationSent = false;
  try {
    const client = await Client.findById(session.submittedByClientId).select('email');
    if (client?.email) {
      await mailer.sendFollowUpNotice(client.email, session.serviceName, session.appointmentDate, session.timeSlot, confirmed);
      emailNotificationSent = true;
    }
  } catch (error) { console.error('Follow-up email failed:', error.message); }
  if (!confirmed) {
    try {
      let counselors = [];
      if (session.assignedCounselor && session.assignedCounselor !== 'Unassigned') {
        const counselor = await require('./counselorIdentity').assignedStaff(session);
        if (counselor) counselors = [counselor];
      }
      if (!counselors.length) {
        const client = await Client.findById(session.submittedByClientId).select('department');
        counselors = await require('./counselors').findCounselorsForDepartment(client?.department);
      }
      if (counselors.length) await Notification.insertMany(counselors.map(counselor => ({ recipientId: counselor._id, type: 'follow_up', title: 'Follow-up requested', message: `A client requested a follow-up for ${session.serviceName}.`, relatedRequestId: session._id })));
    } catch (error) { console.error('Follow-up staff notification failed:', error.message); }
  }
  return { emailNotificationSent };
}
module.exports = { notifyFollowUp };
