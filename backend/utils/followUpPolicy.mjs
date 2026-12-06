export const closedSessionStatuses = ['Completed', 'Cancelled'];
export const caseIdFor = session => String(session.rootCaseId || session._id);
export function supportsFollowUp(session) {
  return Boolean(session.requiresSchedule) && !/referral|good\s*moral/i.test(session.serviceName || '');
}
export function groupCaseSessions(sessions, now = new Date()) {
  const groups = new Map();
  for (const session of sessions) {
    const id = caseIdFor(session);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(session);
  }
  return [...groups.entries()].map(([id, rows]) => {
    rows.sort((a, b) => (a.sessionNumber || 1) - (b.sessionNumber || 1) || new Date(a.createdAt) - new Date(b.createdAt));
    const root = rows.find(row => String(row._id) === id) || rows[0];
    const active = rows.filter(row => !closedSessionStatuses.includes(row.status));
    const at = row => new Date(`${row.appointmentDate}T${row.timeSlot || '00:00'}:00+08:00`).getTime();
    const upcoming = active.filter(row => at(row) > now).sort((a, b) => at(a) - at(b));
    const representative = upcoming[0] || active.at(-1) || rows.at(-1);
    const followUp = Boolean(representative.parentSessionId) || (representative.sessionNumber || 1) > 1;
    const caseLabel = active.length && followUp
      ? representative.status === 'Pending' ? 'Follow-up pending'
        : representative.status === 'Reschedule Requested' ? 'Follow-up reschedule requested' : 'Follow-up scheduled'
      : representative.status;
    return { ...representative, _id: id, caseRootId: id, sessionId: String(representative._id), createdAt: root.createdAt,
      caseStatus: active.length ? 'Ongoing' : 'Closed', caseLabel, sessions: rows, sessionCount: rows.length,
      hasPendingSession: active.some(row => row.status === 'Pending') };
  });
}
