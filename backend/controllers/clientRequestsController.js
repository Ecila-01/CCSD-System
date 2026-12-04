const ServiceRequest = require('../models/ServiceRequest');
const { clientRequestView } = require('../utils/requestPolicy');

function createClientRequests(Model = ServiceRequest) {
  return async (req, res) => {
    const page = Number(req.query.page || 1);
    if (!Number.isSafeInteger(page) || page < 1) return res.status(400).json({ message: 'Invalid request page.' });
    const pageSize = 20;
    // The submitting account owns this view. A referral's subject must never
    // gain access through clientId, an email match, or a query parameter.
    const scope = { submittedByClientId: req.client._id };
    try {
      const { groupCaseSessions } = await import('../../shared/followUpPolicy.mjs');
      const rows = await Model.find(scope)
        .select('rootCaseId parentSessionId followUpSessionId sessionNumber serviceName status requiresSchedule appointmentDate timeSlot createdAt statusUpdates.status statusUpdates.updatedAt clientMessages')
        .sort({ createdAt: -1, _id: -1 }).lean();
      const groups = groupCaseSessions(rows).sort((a,b) => new Date(b.sessions.at(-1).createdAt) - new Date(a.sessions.at(-1).createdAt));
      const total = groups.length;
      const requests = groups.slice((page-1)*pageSize, page*pageSize).flatMap(group => group.sessions.map(clientRequestView));
      return res.json({ requests, page, pageSize, total, totalSessions: rows.length, pages: Math.max(1, Math.ceil(total/pageSize)) });
    } catch {
      return res.status(500).json({ message: 'Unable to load your requests. Please try again.' });
    }
  };
}

module.exports = { createClientRequests };
