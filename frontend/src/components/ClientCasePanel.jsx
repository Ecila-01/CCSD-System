import { useState } from 'react';
import { statusLabel } from '../utils/statusLabel';
import { supportsFollowUp, closedSessionStatuses } from '../../../shared/followUpPolicy.mjs';
import ClientRequestActions from './ClientRequestActions';
import ClientRequestMessages from './ClientRequestMessages';
import FollowUpScheduler from './FollowUpScheduler';
import '../styles/ClientCasePanel.css';

const dateOptions = { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' };
function dateLabel(value, withTime = false) {
  if (!value) return 'Not scheduled';
  const date = new Date(value.length === 10 ? `${value}T00:00:00+08:00` : value);
  if (Number.isNaN(date.getTime())) return 'Not available';
  return date.toLocaleString('en-PH', { ...dateOptions, ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) });
}
function timeLabel(value) {
  if (!/^\d{2}:\d{2}$/.test(value || '')) return value || '';
  const [hour, minute] = value.split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
}
function statusClass(status) {
  if (['Completed', 'Ready for Pickup'].includes(status)) return 'positive';
  if (status === 'Cancelled') return 'closed';
  return 'active';
}
export default function ClientCasePanel({ group, onReload, onMessagesUpdated }) {
  const newest = [...group.sessions].sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt) || (b.sessionNumber || 1) - (a.sessionNumber || 1));
  const [selected, setSelected] = useState(newest[0]._id);
  const [followUp, setFollowUp] = useState(false);
  const request = newest.find(session=>session._id===selected) || newest[0];
  const followUpSource = newest.find(session=>session.status==='Completed' && supportsFollowUp(session));
  const canFollowUp = followUpSource && !group.sessions.some(session=>!closedSessionStatuses.includes(session.status));
  return <article className="client-case-panel">
    <header className="client-case-heading"><div><h3>{group.serviceName}</h3><p className="client-case-reference">Case reference: {group.caseRootId}</p></div>
      <div className="client-case-heading-actions"><span className={`client-request-status ${group.caseStatus==='Closed'?'closed':'active'}`}>{group.caseLabel}</span>{canFollowUp && <button type="button" className="client-primary-button" onClick={()=>setFollowUp(value=>!value)}>Request follow-up</button>}</div>
    </header>
    {followUp && canFollowUp && <FollowUpScheduler source={followUpSource} onCancel={()=>setFollowUp(false)} onSuccess={()=>{setFollowUp(false);onReload();}} />}
    <div className="client-case-workspace">
      {newest.length>1 && <nav className="client-session-list" aria-label={`Sessions for ${group.serviceName}`}>
        <p>{newest.length} {newest.length===1?'session':'sessions'} · Newest first</p>
        <div>{newest.map(session=>{
          const unread=(session.clientMessages || []).filter(message=>message.senderRole!=='client' && !message.readAt).length;
          return <button type="button" key={session._id} aria-pressed={session._id===request._id} onClick={()=>setSelected(session._id)}>
            <strong>Session {session.sessionNumber || 1}</strong><span>{dateLabel(session.appointmentDate || session.createdAt)}</span><span>{statusLabel(session.status)}</span>{unread>0 && <span className="session-unread-count">{unread} unread</span>}
          </button>;
        })}</div>
      </nav>}
      <section className="client-session-detail" aria-label={`Session ${request.sessionNumber || 1}`}>
        <div className="client-request-title"><h4>Session {request.sessionNumber || 1}</h4><span className={`client-request-status ${statusClass(request.status)}`}>{statusLabel(request.status)}</span></div>
        <div className="client-session-columns"><div className="client-session-information">
          <dl className="client-request-meta">
            {request.requiresSchedule && <div><dt>Appointment (Philippine time)</dt><dd>{dateLabel(request.appointmentDate)}{request.appointmentDate && request.timeSlot ? ` · ${timeLabel(request.timeSlot)}` : ''}</dd></div>}
            <div><dt>Submitted</dt><dd><time dateTime={request.createdAt}>{dateLabel(request.createdAt,true)}</time></dd></div>
          </dl>
          <ClientRequestActions key={request._id} request={request} onUpdated={onReload} />
          <details className="client-request-updates"><summary>View updates</summary><ol>
            <li><strong>Request submitted</strong><time dateTime={request.createdAt}>{dateLabel(request.createdAt,true)}</time></li>
            {(request.statusUpdates || []).map((update,index)=><li key={`${update.updatedAt}-${index}`}><strong>{statusLabel(update.status)}</strong><time dateTime={update.updatedAt}>{dateLabel(update.updatedAt,true)}</time></li>)}
          </ol>{!request.statusUpdates?.length && <p>No status updates yet.</p>}<p className="client-request-reference">Session reference: {request._id}</p></details>
        </div>
        <ClientRequestMessages key={request._id} request={request} onMessagesUpdated={onMessagesUpdated} />
        </div>
      </section>
    </div>
  </article>;
}
