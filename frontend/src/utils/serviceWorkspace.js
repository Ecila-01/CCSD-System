import { closedSessionStatuses, groupCaseSessions } from '../../../shared/followUpPolicy.mjs';

export function workflowFor(request) {
  const name = String(request.serviceName || '').trim();
  if (/referral/i.test(name)) return 'referrals';
  if (/good\s*moral/i.test(name)) return 'good-moral';
  return 'consultations';
}
export const requestPath = request => `/${workflowFor(request)}?case=${encodeURIComponent(request.sessionId || request._id)}`;
export const closedRequest = request => request.sessions
  ? request.sessions.every(session => closedSessionStatuses.includes(session.status))
  : closedSessionStatuses.includes(request.status);
export const completedRequest = request => request.sessions
  ? request.sessions.every(session => session.status === 'Completed')
  : request.status === 'Completed';
export const manilaDay = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
export function workspaceRows(requests, workflow) {
  const rows = requests.filter(request => workflowFor(request) === workflow);
  return (workflow === 'consultations' ? groupCaseSessions(rows) : rows)
    .sort((a,b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
}
export function attentionReasons(request) {
  const reasons = [];
  if (request.status === 'Pending') reasons.push('Pending review');
  if (request.status === 'Reschedule Requested') reasons.push('Reschedule requested');
  const unread = (request.clientMessages || []).filter(message => message.senderRole === 'client' && !message.staffReadAt).length;
  if (unread) reasons.push(`${unread} unread client ${unread === 1 ? 'message' : 'messages'}`);
  if (request.status === 'Ready for Pickup') reasons.push('Ready for pickup');
  return reasons;
}
