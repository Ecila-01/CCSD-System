const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const ServiceRequest = require('../models/ServiceRequest');
const StaffAccount = require('../models/StaffAccount');
const Notification = require('../models/Notification');
const SystemSettings = require('../models/SystemSettings');
const { requireClient } = require('../middleware/clientAuth');
const { resolveRequestClients } = require('../utils/resolveRequestClients');
const { clientRequestView, scheduleError } = require('../utils/requestPolicy');
const { findCounselorsForDepartment } = require('../utils/counselors');
const { sendCancellationNotification, sendRescheduleNotificationToCounselor } = require('../utils/mailer');

router.param('id', (req, res, next, id) => mongoose.isObjectIdOrHexString(id) ? next() : res.status(400).json({ message: 'Invalid request reference.' }));
async function validateSchedule(date, time) {
  const settings=await SystemSettings.findOne();
  return scheduleError(date,time,settings || {},settings?.officeClosures || []);
}
// A client may act only on their own submission.
router.patch('/requests/:id/cancel', requireClient, async (req, res) => {
  try {
    const { reason = '' } = req.body;
    if (typeof reason !== 'string' || reason.length > 1000) return res.status(400).json({ message: 'Use a cancellation reason of up to 1,000 characters.' });

    const historyEntry = {
      status: 'Cancelled',
      note: reason ? `Client cancelled: ${reason}` : 'Client cancelled the appointment.',
      updatedAt: new Date()
    };

    const updatedRequest = await resolveRequestClients(await ServiceRequest.findOneAndUpdate(
      { _id: req.params.id, submittedByClientId: req.client._id, status: { $in: ['Pending', 'In-Progress', 'Reschedule Requested'] } },
      {
        $set: { status: 'Cancelled' },
        $inc: {decisionVersion:1},
        $push: { statusUpdates: historyEntry }
      },
      { new: true }
    ));

    if (!updatedRequest) return res.status(404).json({ message: "Request not found" });

    if (updatedRequest.assignedCounselor && updatedRequest.assignedCounselor !== 'Unassigned') {
      const counselor = await require('../utils/counselorIdentity').assignedStaff(updatedRequest);
      if (counselor) {
        Notification.create({
          recipientId: counselor._id,
          type: 'cancellation',
          title: 'Appointment cancelled',
          message: `${updatedRequest.studentName} cancelled their ${updatedRequest.serviceName}.`,
          relatedRequestId: updatedRequest._id,
        }).catch(err => console.error('Cancellation notification failed:', err));

        if (counselor.email) {
          sendCancellationNotification(
            counselor.email,
            updatedRequest.studentName,
            updatedRequest.serviceName,
            reason
          ).catch(err => console.error("Cancellation email failed:", err));
        }
      }
    } else {
      const dept = updatedRequest.requestData?.department;
      const deptCounselors = await findCounselorsForDepartment(dept);
      if (deptCounselors.length > 0) {
        await Notification.insertMany(deptCounselors.map(c => ({
          recipientId: c._id,
          type: 'cancellation',
          title: 'Request cancelled',
          message: `${updatedRequest.studentName} cancelled their ${updatedRequest.serviceName}${dept ? ' (' + dept + ')' : ''}.`,
          relatedRequestId: updatedRequest._id,
          department: dept,
        }))).catch(err => console.error('Dept cancellation notification failed:', err));
      }
    }

    res.json(clientRequestView(updatedRequest));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server Error cancelling appointment" });
  }
});

// Clients may propose a new future appointment before it starts, or respond
// to staff's reschedule request. Every proposal returns to Pending for review.
router.patch('/requests/:id/reschedule', requireClient, async (req, res) => {
  try {
    const { appointmentDate, timeSlot, statusNote = '' } = req.body;
    if (typeof statusNote !== 'string' || statusNote.length > 1000) return res.status(400).json({ message: 'Use a note of up to 1,000 characters.' });
    const current = await resolveRequestClients(await ServiceRequest.findOne({ _id: req.params.id, submittedByClientId: req.client._id }));
    if (!current) return res.status(404).json({ message: 'Request not found.' });
    const { canClientReschedule } = await import('../../shared/clientRescheduling.mjs');
    if (!canClientReschedule(current)) {
      return res.status(400).json({ message: 'This request cannot be rescheduled.' });
    }
    if (appointmentDate === current.appointmentDate && timeSlot === current.timeSlot) return res.status(400).json({ message: 'Choose a different appointment date or time.' });
    const error = await validateSchedule(appointmentDate, timeSlot);
    if (error) return res.status(400).json({ message: error });

    const historyEntry = {
      status: "Pending",
      note: statusNote || 'Client proposed a new appointment schedule.',
      updatedAt: new Date()
    };

    const updatedRequest = await resolveRequestClients(await ServiceRequest.findOneAndUpdate(
      { _id: req.params.id, submittedByClientId: req.client._id, requiresSchedule: true, status: current.status, appointmentDate: current.appointmentDate, timeSlot: current.timeSlot },
      {
        $set: {
          appointmentDate,
          timeSlot,
          reminderSent: false,
          status: "Pending"
        },
        $inc: {decisionVersion:1},
        $push: { statusUpdates: historyEntry }
      },
      { new: true }
    ));

    if (!updatedRequest) return res.status(404).json({ message: "Request not found" });

    if (updatedRequest.assignedCounselor && updatedRequest.assignedCounselor !== 'Unassigned') {
      const counselor = await require('../utils/counselorIdentity').assignedStaff(updatedRequest);
      if (counselor) {
        Notification.create({
          recipientId: counselor._id,
          type: 'reschedule',
          title: 'Schedule change proposed',
          message: `${updatedRequest.studentName} proposed a new time for ${updatedRequest.serviceName}: ${appointmentDate} ${timeSlot}.`,
          relatedRequestId: updatedRequest._id,
        }).catch(err => console.error('Reschedule notification failed:', err));

        if (counselor.email) {
          sendRescheduleNotificationToCounselor(
            counselor.email,
            updatedRequest.studentName,
            updatedRequest.serviceName,
            appointmentDate,
            timeSlot
          ).catch(err => console.error('Reschedule notification email failed:', err));
        }
      }
    } else {
      const dept = updatedRequest.requestData?.department;
      const deptCounselors = await findCounselorsForDepartment(dept);
      if (deptCounselors.length > 0) {
        await Notification.insertMany(deptCounselors.map(c => ({
          recipientId: c._id,
          type: 'reschedule',
          title: 'Schedule change proposed',
          message: `${updatedRequest.studentName} proposed a new time for ${updatedRequest.serviceName}: ${appointmentDate} ${timeSlot}.`,
          relatedRequestId: updatedRequest._id,
          department: dept,
        }))).catch(err => console.error('Dept reschedule notification failed:', err));
      }
    }

    res.json(clientRequestView(updatedRequest));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server Error rescheduling" });
  }
});
// Mark only messages the client actually opened; a simultaneous new message
// keeps its unread state. Ownership is enforced independently of message IDs.
router.patch('/requests/:id/messages/read', requireClient, async (req, res) => {
  const ids = req.body.messageIds;
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some(id => !mongoose.isObjectIdOrHexString(id))) return res.status(400).json({ message: 'Select valid messages to mark as read.' });
  try {
    const readAt = new Date();
    const updated = await ServiceRequest.findOneAndUpdate(
      { _id: req.params.id, submittedByClientId: req.client._id },
      { $set: { 'clientMessages.$[message].readAt': readAt } },
      { returnDocument: 'after', arrayFilters: [{ 'message._id': { $in: ids.map(id => new mongoose.Types.ObjectId(id)) }, 'message.senderRole': { $ne: 'client' }, 'message.readAt': null }] });
    if (!updated) return res.status(404).json({ message: 'Request not found.' });
    return res.json({ clientMessages: clientRequestView(updated).clientMessages });
  } catch { return res.status(500).json({ message: 'Could not update the messages. Please try again.' }); }
});
router.post('/requests/:id/follow-ups', requireClient, async (req, res) => {
  try {
    const { appointmentDate, timeSlot } = req.body;
    if (typeof appointmentDate !== 'string' || typeof timeSlot !== 'string') return res.status(400).json({ message: 'Choose a follow-up date and time.' });
    const session = await require('../utils/createFollowUp').createFollowUp()({ sourceId: req.params.id, scope: { submittedByClientId: req.client._id }, appointmentDate, timeSlot });
    const notice = await require('../utils/notifyFollowUp').notifyFollowUp(session, false);
    return res.status(201).json({ session: clientRequestView(session), ...notice });
  } catch (error) { return res.status(error.status || 500).json({ message: error.status ? error.message : 'Could not request the follow-up. Please try again.' }); }
});
router.post('/requests/:id/messages', requireClient, async (req, res) => {
  const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 5000) return res.status(400).json({ message: 'Enter a message of up to 5,000 characters.' });
  try {
    const initials = (req.client.middleName?.match(/[\p{L}\p{M}]+/gu) || []).map(word => Array.from(word)[0].toLocaleUpperCase()+'.').join('');
    const author = `${req.client.lastName}, ${req.client.firstName}${initials ? ' '+initials : ''}`;
    const updated = await ServiceRequest.findOneAndUpdate(
      { _id: req.params.id, submittedByClientId: req.client._id },
      { $push: { clientMessages: { text, author, senderRole: 'client', clientAuthorId: req.client._id, createdAt: new Date(), readAt: null, staffReadAt: null } } },
      { returnDocument: 'after', runValidators: true });
    if (!updated) return res.status(404).json({ message: 'Session not found.' });
    let staffNotificationSent = true;
    try { await require('../utils/notifyClientReply').notifyClientReply(updated); }
    catch (error) { staffNotificationSent = false;console.error('Client reply notification failed:', error.message); }
    return res.status(201).json({ clientMessages: clientRequestView(updated).clientMessages, staffNotificationSent });
  } catch { return res.status(500).json({ message: 'Could not send your message. Please try again.' }); }
});
module.exports = router;
