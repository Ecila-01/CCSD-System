const express = require('express');
const router = express.Router();
const ServiceRequest = require('../models/ServiceRequest');
const StaffAccount = require('../models/StaffAccount');
const Notification = require('../models/Notification');
const SystemSettings = require('../models/SystemSettings');
const { findCounselorsForDepartment } = require('../utils/counselors');
const { requireAuth } = require('../middleware/auth');
const { requireClient } = require('../middleware/clientAuth');
const { applyClientIdentity } = require('../utils/requestClientIdentity');
const { rateLimit } = require('../middleware/security');
const { sendRequestReceived, sendCounselorNotification, sendStatusUpdateToStudent, sendStatusUpdateToReferrer, sendRescheduleRequestToStudent } = require('../utils/mailer');
const Service = require('../models/Service');
const { clientRequestView, scheduleError } = require('../utils/requestPolicy');
const { validateAnswers, fullName, validName } = require('../utils/formValidation');
const { normalizeEmail, fingerprint, acquire, checkRecent } = require('../utils/submissionGuard');

const { resolveRequestClients, clientDepartmentScope } = require('../utils/resolveRequestClients');
const staffScope = async (req, res, next) => {
  try {
    const user = await StaffAccount.findById(req.user.id).select('role assignedDepartments');
    if (!user || !['admin', 'counsellor'].includes(user.role)) return res.status(403).json({ message: 'Access denied.' });
    req.requestScope = await clientDepartmentScope(user);
    next();
  } catch (error) { next(error); }
};

async function validateSchedule(date, time) {
  const settings=await SystemSettings.findOne();
  return scheduleError(date,time,settings || {},settings?.officeClosures || []);
}

// Statuses that count as "finished" — a request in one of these no longer
// occupies a slot and no longer counts against the per-service submission limit.
const TERMINAL_STATUSES = ['Cancelled', 'Completed'];
// The inverse: statuses that are still "live".
const ACTIVE_STATUSES = ServiceRequest.schema.path('status').enumValues.filter(status => !TERMINAL_STATUSES.includes(status));

// Throttle submissions in addition to verified client authentication.
const submitLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  message: 'Too many submissions from this connection. Please wait a minute and try again.',
});

// Only active clients with a verified email may submit a service request.
router.post("/", submitLimiter, requireClient, async (req, res) => {
  let releaseSubmission;
  try {
    const body = req.body;
    const service = await Service.findById(body.serviceId);
    if (!service || service.status !== 'Active') return res.status(400).json({ message: 'Select an active service.' });
    body.serviceName = service.name;
    const formError = validateAnswers(service.fields || [], body.requestData);
    if (formError) return res.status(400).json({ message: formError });
    const student = fullName(service.fields || [], body.requestData, 'student');
    const referrer = fullName(service.fields || [], body.requestData, 'referrer');
    if (student) body.studentName = student;
    if (referrer) body.referrerName = referrer;
    const emailField = (service.fields || []).find(f => f.type === 'email' && !/student/i.test(f.label || ''));
    if (emailField) {
      if (service.name.trim().toUpperCase() === 'REFERRAL') body.referrerEmail = String(body.requestData[emailField.name] || '').trim();
      else body.studentEmail = String(body.requestData[emailField.name] || '').trim();
    }
    const idField = (service.fields || []).find(f => /id number|student id/i.test(f.label || ''));
    if (idField) body.studentIdNumber = String(body.requestData[idField.name] || '').trim();
    applyClientIdentity(body, service.name, req.client);
    if (!validName(body.studentName)) return res.status(400).json({ message: 'Enter a valid student name using letters, spaces, apostrophes, periods or hyphens.' });
    if (service.name.trim().toUpperCase() === 'REFERRAL' && !validName(body.referrerName)) return res.status(400).json({ message: 'Enter a valid referrer name.' });
    body.requiresSchedule = Boolean(service.requiresScheduling);
    if (body.requiresSchedule) {
      const dateField = service.fields.find(f=>f.purpose === 'appointmentDate');
      const timeField = service.fields.find(f=>f.purpose === 'appointmentTime');
      if (!dateField || !timeField) return res.status(400).json({ message: 'This service needs appointment date and time fields configured before it can accept requests.' });
      if (dateField) body.appointmentDate = body.requestData[dateField.name];
      if (timeField) body.timeSlot = body.requestData[timeField.name];
    }
    if (body.requiresSchedule) {
      const error = await validateSchedule(body.appointmentDate, body.timeSlot);
      if (error) return res.status(400).json({ message: error });
    }
    const isReferral = (body.serviceName || '').trim().toUpperCase() === "REFERRAL";
    const submitterEmail = isReferral ? body.referrerEmail : body.studentEmail;
    const studentDept = isReferral ? body.requestData[service.fields.find(f => f.purpose === 'department' || f.name === 'department')?.name] : req.client.department;
    const normalizedEmail = normalizeEmail(submitterEmail);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) return res.status(400).json({ message: 'Enter a valid submitter email address.' });
    // Serialize this email within the current single backend instance. Persistent
    // lookbacks survive restarts; horizontal scaling requires a shared lock.
    releaseSubmission = acquire(normalizedEmail);
    if (!releaseSubmission) {
      res.setHeader('Retry-After', '60');
      return res.status(429).json({ code: 'SUBMISSION_IN_PROGRESS', message: 'A request is already being submitted with this email. Please wait before trying again.' });
    }
    const submissionFingerprint = fingerprint(body, service.fields || [], normalizedEmail);
    const blocked = await checkRecent(ServiceRequest, normalizedEmail, submissionFingerprint, Date.now(), req.client._id);
    if (blocked) {
      res.setHeader('Retry-After', String(blocked.retryAfter));
      return res.status(blocked.status).json({ code: blocked.code, message: blocked.message, retryAfter: blocked.retryAfter });
    }

    // --- DUPLICATE SUBMISSION GUARD -------------------------------------
    if (!isReferral && submitterEmail && body.serviceId) {
      const settings = await SystemSettings.findOne();
      const limitEnabled = settings ? settings.submissionLimitEnabled !== false : true;
      const maxActive = settings && settings.maxActivePerService ? settings.maxActivePerService : 1;

      if (limitEnabled) {
        const dupQuery = {
          serviceId: body.serviceId,
          submittedByClientId: req.client._id,
          status: { $nin: TERMINAL_STATUSES },
        };
        if (body.requiresSchedule && body.appointmentDate) {
          dupQuery.appointmentDate = body.appointmentDate;
        }

        const activeCount = await ServiceRequest.countDocuments(dupQuery);
        if (activeCount >= maxActive) {
          const existing = await ServiceRequest.findOne(dupQuery).sort({ createdAt: -1 });
          const whenTxt = existing && existing.appointmentDate
            ? ` on ${existing.appointmentDate}${existing.timeSlot ? ' at ' + existing.timeSlot : ''}`
            : '';
          return res.status(409).json({
            code: 'DUPLICATE_ACTIVE_REQUEST',
            message: `You already have an active request for this service${whenTxt}` +
              `${existing ? ` (current status: ${existing.status})` : ''}. ` +
              `Please wait until it is completed or cancelled before submitting another.`,
          });
        }
      }
    }

    // --- MASS-ASSIGNMENT GUARD ------------------------------------------
    // Only accept fields a submitter is allowed to set. Protected fields
    // (status, assignedCounselor, reminderSent, statusUpdates)
    // are set by the schema defaults / staff actions, NEVER by the client.
    const newRequest = new ServiceRequest({
      submittedByClientId: req.client._id,
      serviceId: body.serviceId,
      serviceName: body.serviceName,
      requiresSchedule: body.requiresSchedule,
      appointmentDate: body.appointmentDate,
      timeSlot: body.timeSlot,
      requestData: Object.fromEntries((service.fields || []).filter(f => f.type !== 'info' && Object.hasOwn(body.requestData, f.name)).map(f => [f.name, body.requestData[f.name]])),
      submissionFingerprint,
    });
    const savedRequest = await newRequest.save();
    releaseSubmission();
    releaseSubmission = null;

    const relatedService = await Service.findById(savedRequest.serviceId);
    let serviceInfoText = null;

    if (relatedService && relatedService.fields) {
      const infoField = relatedService.fields.find(field => field.type === 'info');
      if (infoField && infoField.content) {
        serviceInfoText = infoField.content;
      }
    }

    // --- CONCURRENT EMAIL / NOTIFICATION PROCESSING ---
    const recipientEmail = submitterEmail;

    const studentEmailPromise = recipientEmail
      ? sendRequestReceived(recipientEmail, savedRequest.serviceName, serviceInfoText)
      : Promise.resolve();

    const counselorNotifyPromise = (async () => {
      if (!studentDept) return;

      const counselors = await findCounselorsForDepartment(studentDept);
      if (counselors.length === 0) return;

      await Notification.insertMany(counselors.map(c => ({
        recipientId: c._id,
        type: 'new_submission',
        title: `New ${savedRequest.serviceName} request`,
        message: `${body.studentName} submitted a request for ${studentDept}.`,
        relatedRequestId: savedRequest._id,
        department: studentDept,
      })));

      const emailTargets = counselors.filter(c =>
        c.notificationPreferences && c.notificationPreferences.newSubmissionEmails === true
      );
      await Promise.all(emailTargets.map(c =>
        sendCounselorNotification(c.email, body.studentName, studentDept, savedRequest.serviceName)
      ));
    })();

    await Promise.all([studentEmailPromise, counselorNotifyPromise])
      .catch(err => console.error("A post-submit side-effect failed, but data was saved:", err));

    res.status(201).json({ ...clientRequestView({ ...savedRequest.toObject(), studentName: body.studentName }) });

  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Internal Server Error" });
  } finally {
    releaseSubmission?.();
  }
});

// STAFF: Slot conflicts — other active requests already at a given date + time.
router.get('/slot-conflicts', requireAuth, staffScope, async (req, res) => {
  try {
    const { date, time, excludeId } = req.query;
    if (!date || !time) return res.json([]);

    const query = {
      ...req.requestScope,
      appointmentDate: date,
      timeSlot: time,
      status: { $in: ACTIVE_STATUSES },
    };
    if (excludeId) query._id = { $ne: excludeId };

    const conflicts = await resolveRequestClients(await ServiceRequest.find(query)
      .select('submittedByClientId serviceId serviceName status assignedCounselor assignedCounselorId appointmentDate timeSlot requestData')
      .sort({ createdAt: 1 }));
    res.json(conflicts);
  } catch (error) {
    res.status(500).json({ message: "Server Error checking slot conflicts" });
  }
});

// STAFF: Fetch all requests for the Admin Dashboard.
router.get('/', requireAuth, staffScope, async (req, res) => {
  try {
    const requests = await resolveRequestClients(await ServiceRequest.find(req.requestScope).sort({ createdAt: -1 }));
    res.json(requests);
  } catch (error) {
    res.status(500).json({ message: 'Server error fetching requests' });
  }
});

// Priority is staff-only and independent of status and client notifications.
router.patch('/:id/priority', requireAuth, staffScope, async (req, res) => {
  try {
    const { priority } = req.body;
    if (!['Normal', 'Urgent'].includes(priority)) return res.status(400).json({ message: 'Invalid priority.' });
    const current = await resolveRequestClients(await ServiceRequest.findOne({ _id: req.params.id, ...req.requestScope }));
    if (!current) return res.status(404).json({ message: 'Request not found.' });
    const closed = TERMINAL_STATUSES;
    if (closed.includes(current.status)) return res.status(400).json({ message: 'Closed cases cannot change priority.' });
    if ((current.priority || 'Normal') === priority) return res.json(current);
    const actor = await StaffAccount.findById(req.user.id).select('name role');
    const updated = await resolveRequestClients(await ServiceRequest.findOneAndUpdate(
      { _id: current._id, ...req.requestScope, status: { $nin: closed },
        $or: current.priority === 'Urgent' ? [{ priority: 'Urgent' }] : [{ priority: 'Normal' }, { priority: { $exists: false } }] },
      { $set: { priority }, $push: { priorityUpdates: { priority, authorId: req.user.id,
        updatedBy: `${actor.name} (${actor.role})`, updatedAt: new Date() } } },
      { returnDocument: 'after', runValidators: true }));
    if (!updated) return res.status(409).json({ message: 'The case changed. Refresh and try again.' });
    res.json(updated);
  } catch (error) { res.status(500).json({ message: 'Could not update priority.' }); }
});

// STAFF: Update Status (Accept/Decline/Reschedule).
router.patch('/:id', requireAuth, staffScope, async (req, res) => {
  try {
    const { status, assignedCounselorId, statusNote = '', expectedVersion } = req.body;
    if(Object.hasOwn(req.body,'assignedCounselor')) return res.status(400).json({message:'Select the counselor by account ID.'});
    const { validVersion, versionClause, conflict } = require('../utils/requestDecision');
    if (!validVersion(expectedVersion)) return res.status(428).json({message:'Refresh the case before updating it.'});
    if (!ServiceRequest.schema.path('status').enumValues.includes(status) || typeof statusNote!=='string' || statusNote.length>1000) return res.status(400).json({message:'Enter a valid status and a note of up to 1,000 characters.'});
    const existingRequest = await ServiceRequest.findOne({ _id: req.params.id, ...req.requestScope });
    if (!existingRequest) return res.status(404).json({ message:'Request not found.' });
    if ((existingRequest.decisionVersion || 0)!==expectedVersion) throw conflict();
    if (existingRequest.status==='Cancelled') return res.status(400).json({message:'Cancelled cases cannot be changed or reassigned.'});
    const actor=await StaffAccount.findById(req.user.id).select('name role');
    if(!actor) return res.status(403).json({message:'Staff account unavailable.'});
    const { assignmentFor, assignmentChanged }=require('../utils/counselorIdentity');
    const assignment = assignedCounselorId===undefined
      ? {assignedCounselorId:existingRequest.assignedCounselorId || null,assignedCounselor:existingRequest.assignedCounselor || 'Unassigned'}
      : await assignmentFor(assignedCounselorId,existingRequest);
    const historyEntry={status,note:statusNote || `Status updated to ${status}`,updatedAt:new Date(),updatedBy:`${actor.name} (${actor.role})`};
    const update={$set:{status,...assignment,assignmentIdentityVersion:1},$inc:{decisionVersion:1},$push:{statusUpdates:historyEntry}};
    if(assignmentChanged(existingRequest,assignment)) update.$push.assignmentHistory={fromId:existingRequest.assignedCounselorId || null,fromName:existingRequest.assignedCounselor || 'Unassigned',toId:assignment.assignedCounselorId,toName:assignment.assignedCounselor,changedById:req.user.id,changedBy:historyEntry.updatedBy,changedAt:new Date()};
    const updatedRequest=await resolveRequestClients(await ServiceRequest.findOneAndUpdate(
      {$and:[{_id:req.params.id},req.requestScope,{status:existingRequest.status},versionClause(expectedVersion)]},
      update,{returnDocument:'after',runValidators:true}));
    if(!updatedRequest) throw conflict();

    const isReferral = updatedRequest.serviceName?.toUpperCase() === 'REFERRAL';
    const recipientEmail = isReferral ? updatedRequest.referrerEmail : updatedRequest.studentEmail;
    if (recipientEmail) {
      if (status === 'Reschedule Requested' && !isReferral) {
        sendRescheduleRequestToStudent(recipientEmail, updatedRequest.serviceName)
          .catch(err => console.error('Reschedule request email failed:', err));
      } else {
        const emailFn = isReferral ? sendStatusUpdateToReferrer : sendStatusUpdateToStudent;
        const nameArg  = isReferral ? updatedRequest.studentName : updatedRequest.serviceName;
        emailFn(recipientEmail, nameArg, status)
          .catch(err => console.error('Status update email failed:', err));
      }
    }

    res.json(updatedRequest);
  } catch (error) {
    if(!error.status) console.error(error);
    res.status(error.status || 500).json({ message: error.status ? error.message : 'Server Error updating status' });
  }
});

// STAFF: add a free-form case note (append-only case journal).
router.post('/:id/notes', requireAuth, staffScope, async (req, res) => {
  try {
    const text = (req.body.text || '').trim();
    if (!text) return res.status(400).json({ message: 'Note text is required.' });


    const actor = await StaffAccount.findById(req.user.id).select('name role');
    const note = {
      text,
      author: actor ? `${actor.name} (${actor.role})` : 'Staff',
      authorId: req.user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const updated = await resolveRequestClients(await ServiceRequest.findOneAndUpdate(
      { _id: req.params.id, ...req.requestScope },
      { $push: { caseNotes: note } },
      { returnDocument: 'after', runValidators: true }
    ));
    if (!updated) return res.status(404).json({ message: 'Request not found' });
    res.status(201).json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server Error adding note' });
  }
});

// Explicit client messages are separate from the private staff journal.
router.post('/:id/messages', requireAuth, staffScope, async (req, res) => {
  try {
    if (!require('mongoose').isObjectIdOrHexString(req.params.id)) return res.status(400).json({ message: 'Invalid request reference.' });
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 5000) return res.status(400).json({ message: 'Enter a message of up to 5,000 characters.' });
    const current = await ServiceRequest.findOne({ _id: req.params.id, ...req.requestScope }).select('submittedByClientId');
    if (!current) return res.status(404).json({ message: 'Request not found.' });
    const client = await require('../models/ClientAccount').findById(current.submittedByClientId).select('email active emailVerifiedAt');
    if (!client || !client.active || !client.emailVerifiedAt) return res.status(400).json({ message: 'This request has no active, verified client account to receive a message.' });
    const actor = await StaffAccount.findById(req.user.id).select('name role');
    const entry = { text, author: actor.name, senderRole: 'staff', authorId: req.user.id, createdAt: new Date(), readAt: null };
    const updated = await ServiceRequest.findOneAndUpdate(
      { _id: req.params.id, ...req.requestScope, submittedByClientId: current.submittedByClientId },
      { $push: { clientMessages: entry } }, { returnDocument: 'after', runValidators: true });
    if (!updated) return res.status(409).json({ message: 'The request changed. Refresh and try again.' });
    let emailNotificationSent = true;
    try { await require('../utils/mailer').sendClientMessageNotice(client.email, entry.text, entry.author); }
    catch { emailNotificationSent = false; }
    return res.status(201).json({ clientMessages: clientRequestView(updated).clientMessages, emailNotificationSent });
  } catch (error) {
    console.error('Client message failed:', error.message);
    return res.status(500).json({ message: 'Could not send the message. Please try again.' });
  }
});

router.patch('/:id/messages/read', requireAuth, staffScope, async (req, res) => {
  const mongoose = require('mongoose');
  const ids = req.body.messageIds;
  if (!mongoose.isObjectIdOrHexString(req.params.id) || !Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some(id => !mongoose.isObjectIdOrHexString(id))) return res.status(400).json({ message: 'Select valid client messages to mark as read.' });
  try {
    const updated = await ServiceRequest.findOneAndUpdate(
      { _id: req.params.id, ...req.requestScope },
      { $set: { 'clientMessages.$[message].staffReadAt': new Date() } },
      { returnDocument: 'after', arrayFilters: [{ 'message._id': { $in: ids.map(id => new mongoose.Types.ObjectId(id)) }, 'message.senderRole': 'client', 'message.staffReadAt': null }] });
    if (!updated) return res.status(404).json({ message: 'Session not found.' });
    return res.json({ clientMessages: clientRequestView(updated).clientMessages });
  } catch { return res.status(500).json({ message: 'Could not update the messages. Please try again.' }); }
});

router.get('/:id/sessions', requireAuth, staffScope, async (req, res) => {
  try {
    if (!require('mongoose').isObjectIdOrHexString(req.params.id)) return res.status(400).json({ message: 'Invalid session reference.' });
    const source = await ServiceRequest.findOne({ _id: req.params.id, ...req.requestScope }).select('rootCaseId');
    if (!source) return res.status(404).json({ message: 'Session not found.' });
    const root = source.rootCaseId || source._id;
    const sessions = await resolveRequestClients(await ServiceRequest.find({ ...req.requestScope, $or: [{ _id: root }, { rootCaseId: root }] }).sort({ sessionNumber: 1, createdAt: 1 }));
    return res.json({ caseId: root, sessions });
  } catch { return res.status(500).json({ message: 'Could not load related sessions.' }); }
});

router.post('/:id/follow-ups', requireAuth, staffScope, async (req, res) => {
  try {
    if (!require('mongoose').isObjectIdOrHexString(req.params.id)) return res.status(400).json({ message: 'Invalid session reference.' });
    const { appointmentDate, timeSlot, completeCurrent = false, statusNote = '', expectedVersion } = req.body;
    if (!require('../utils/requestDecision').validVersion(expectedVersion)) return res.status(428).json({message:'Refresh the case before scheduling a follow-up.'});
    if (typeof completeCurrent !== 'boolean' || typeof statusNote !== 'string' || statusNote.length > 1000 || typeof appointmentDate !== 'string' || typeof timeSlot !== 'string') return res.status(400).json({ message: 'Enter a valid follow-up date and time.' });
    const actor = await StaffAccount.findById(req.user.id).select('name role');
    const followUp = await require('../utils/createFollowUp').createFollowUp()({ sourceId: req.params.id, scope: req.requestScope, appointmentDate, timeSlot, actor, completeCurrent, statusNote, expectedVersion });
    const notice = await require('../utils/notifyFollowUp').notifyFollowUp(followUp, true);
    return res.status(201).json({ session: await resolveRequestClients(followUp), ...notice });
  } catch (error) { return res.status(error.status || 500).json({ message: error.status ? error.message : 'Could not schedule the follow-up. Please try again.' }); }
});
module.exports = router;
