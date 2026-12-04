const Request = require('../models/ServiceRequest');
const Service = require('../models/Service');
const Settings = require('../models/SystemSettings');
const Client = require('../models/ClientAccount');
const { scheduleError } = require('./requestPolicy');
const fail = (status, message) => Object.assign(new Error(message), { status });

function createFollowUp({ Requests = Request, Services = Service, Clients = Client, SystemSettings = Settings } = {}) {
  return async ({ sourceId, scope, appointmentDate, timeSlot, actor, completeCurrent = false, statusNote = '', expectedVersion }) => {
    const { supportsFollowUp, closedSessionStatuses } = await import('../../shared/followUpPolicy.mjs');
    const transaction = await Requests.startSession();
    let output;
    try {
      await transaction.withTransaction(async () => {
        const source = await Requests.findOne({ _id: sourceId, ...scope }).session(transaction).lean();
        if (!source) throw fail(404, 'Session not found.');
        if (expectedVersion!==undefined && (source.decisionVersion || 0)!==expectedVersion) throw require('./requestDecision').conflict();
        if (!supportsFollowUp(source)) throw fail(400, 'Follow-ups are available only for scheduled consultation services.');
        if (completeCurrent ? (!actor || source.status !== 'In-Progress') : source.status !== 'Completed') throw fail(409, 'Complete the current session before scheduling its follow-up.');
        const client = await Clients.findById(source.submittedByClientId).session(transaction).lean();
        if (!client || !client.active || !client.emailVerifiedAt) throw fail(400, 'The client account must be active and verified.');
        const service = await Services.findById(source.serviceId).session(transaction).lean();
        if (!service || service.status !== 'Active') throw fail(400, 'This service is not accepting follow-up appointments.');
        const rootId = source.rootCaseId || source._id;
        // Every continuation writes the same root inside the transaction. Two
        // simultaneous bookings retry against the committed active-session check.
        const active = await Requests.findOne({
          $and: [{ $or: [{ _id: rootId }, { rootCaseId: rootId }] }, { _id: { $ne: completeCurrent ? source._id : null } }],
          status: { $nin: closedSessionStatuses },
        }).session(transaction).lean();
        if (active) throw fail(409, 'This case already has an active or pending session. Open that session instead.');
        const settings = await SystemSettings.findOne().session(transaction).lean();
        const closures = settings?.officeClosures || [];
        const error = scheduleError(appointmentDate, timeSlot, settings || {}, closures);
        if (error) throw fail(400, error);
        const root = await Requests.findById(rootId).session(transaction).lean();
        if (!root) throw fail(409, 'The original case is unavailable.');
        if (String(root.submittedByClientId) !== String(source.submittedByClientId) || String(root.serviceId) !== String(source.serviceId)) throw fail(409, 'The linked case does not match this client and service.');
        const next = (root.sessionCount || 1) + 1;
        const rootUpdate = await Requests.updateOne({ _id: rootId, sessionCount: root.sessionCount ?? { $exists: false } }, { $set: { sessionCount: next } }, { session: transaction });
        if (!rootUpdate.matchedCount) throw fail(409, 'The case changed. Refresh and try again.');
        const status = actor ? 'In-Progress' : 'Pending';
        const actorLabel = actor ? `${actor.name} (${actor.role})` : 'Client';
        const data = structuredClone(source.requestData || {});
        const snapshot = source.formSnapshot || [...(service.fields || []), ...(service.archivedFields || [])];
        for (const field of snapshot) {
          if (field.purpose === 'appointmentDate') data[field.name] = appointmentDate;
          if (field.purpose === 'appointmentTime') data[field.name] = timeSlot;
        }
        const [followUp] = await Requests.create([{
          submittedByClientId: source.submittedByClientId, serviceId: source.serviceId, serviceName: source.serviceName,
          rootCaseId: rootId, parentSessionId: source._id, sessionNumber: next,
          formSnapshot: snapshot, requestData: data, requiresSchedule: true, appointmentDate, timeSlot,
          assignedCounselor: source.assignedCounselor || 'Unassigned', assignedCounselorId:source.assignedCounselorId || null, status,
          statusUpdates: [{ status, updatedBy: actorLabel, note: actor ? 'Follow-up scheduled by staff.' : 'Client requested a follow-up session.', updatedAt: new Date() }],
        }], { session: transaction });
        const update = { $set: { followUpSessionId: followUp._id }, $inc:{decisionVersion:1} };
        if (completeCurrent) {
          update.$set.status = 'Completed';
          update.$push = { statusUpdates: { status: 'Completed', updatedBy: actorLabel, note: statusNote || 'Session completed; follow-up scheduled.', updatedAt: new Date() } };
        }
        const saved = await Requests.updateOne({ $and:[{_id:source._id,status:source.status},require('./requestDecision').versionClause(source.decisionVersion || 0)] }, update, { session: transaction });
        if (!saved.matchedCount) throw fail(409, 'The session changed. Refresh and try again.');
        output = followUp.toObject();
      });
      return output;
    } finally { await transaction.endSession(); }
  };
}
module.exports = { createFollowUp, fail };
