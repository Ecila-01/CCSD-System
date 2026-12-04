import { useState } from 'react';
import { assignedTo } from '../utils/counselorIdentity';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { MdOutlineRefresh, MdOutlineSearch, MdOutlineCalendarToday } from 'react-icons/md';
import Sidebar from '../components/Sidebar';
import TopBar from '../components/TopBar';
import RequestLoadState from '../components/RequestLoadState';
import WelcomeCard from '../components/WelcomeCard';
import StatsGrid from '../components/StatsGrid';
import { DateCell, ServiceBadge, StatusBadge } from '../components/WorkflowTable';
import { groupCaseSessions } from '../../../shared/followUpPolicy.mjs';
import useRequests from '../hooks/useRequests';
import { attentionReasons, closedRequest, manilaDay, requestPath, workflowFor } from '../utils/serviceWorkspace';
import { personName } from '../utils/displayName';
import '../styles/Dashboard.css';
import '../styles/StaffWorkspace.css';
import '../styles/DashboardOverview.css';

const updatedTime = request => Date.parse(request.updatedAt || request.createdAt) || 0;
const appointmentTime = request => Date.parse(`${request.appointmentDate}T${request.timeSlot || '00:00'}:00+08:00`) || 0;

export default function Dashboard() {
  const { requests, loading, error, refresh } = useRequests();
  const [view, setView] = useState('attention');
  const [query, setQuery] = useState('');
  const [service, setService] = useState('');
  const [appointmentRange, setAppointmentRange] = useState('upcoming');
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const location = useLocation();
  const targetId = new URLSearchParams(location.search).get('case');
  const target = requests.find(row => row._id === targetId);
  const today = manilaDay();
  const user = JSON.parse(localStorage.getItem('user')) || {};
  const isAdmin = user.role === 'admin';
  const groupedCases = groupCaseSessions(requests);
  const todaySessions = requests.filter(row => row.requiresSchedule && row.appointmentDate === today && !closedRequest(row));
  const attention = requests.filter(row => attentionReasons(row).length);
  const appointments = requests.filter(row => row.requiresSchedule && row.appointmentDate && (
    appointmentRange === 'all' || (!closedRequest(row) && (appointmentRange === 'today' ? row.appointmentDate === today : row.appointmentDate >= today))
  ));
  const tabs = [
    { id: 'attention', label: 'Needs attention', count: attention.length },
    { id: 'appointments', label: 'Appointments', count: appointments.length },
    { id: 'activity', label: 'Recent activity', count: requests.length },
  ];
  const source = view === 'attention' ? attention : view === 'appointments' ? appointments : requests;
  const services = [...new Set(requests.map(row => row.serviceName).filter(Boolean))].sort();
  const filtered = source.filter(row => {
    const search = [personName(row), personName(row, 'referrer'), row.studentEmail, row.referrerEmail, row.studentIdNumber, row.serviceName, row.assignedCounselor].join(' ').toLowerCase();
    return search.includes(query.trim().toLowerCase()) && (!service || row.serviceName === service) && (!mine || assignedTo(row, user));
  }).sort((a, b) => {
    if (view === 'appointments') return (appointmentRange === 'all' ? -1 : 1) * (appointmentTime(a) - appointmentTime(b)) || String(a._id).localeCompare(String(b._id));
    if (view === 'attention') return Number(b.priority === 'Urgent') - Number(a.priority === 'Urgent') || updatedTime(b) - updatedTime(a) || String(a._id).localeCompare(String(b._id));
    return updatedTime(b) - updatedTime(a) || String(a._id).localeCompare(String(b._id));
  });
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pages);
  const first = (safePage - 1) * pageSize;
  const rows = filtered.slice(first, first + pageSize);
  const hasFilters = Boolean(query || service || mine);
  const change = (setter, value) => { setter(value); setPage(1); };
  const clearFilters = () => { setQuery(''); setService(''); setMine(false); setPage(1); };
  const description = view === 'attention' ? 'Pending reviews, schedule changes, and client messages. Urgent requests appear first.'
    : view === 'appointments' ? 'Individual appointments in Philippine time.' : 'All sessions and requests, ordered by their latest update.';

  if (target) return <Navigate replace to={requestPath(target)} />;
  return <div className="dashboard-container"><Sidebar /><main className="main-content"><TopBar /><div className="staff-workspace service-workspace dashboard-overview">
    <header className="workspace-page-heading"><div><h2>Dashboard</h2><p>{new Date().toLocaleDateString('en-PH', { dateStyle: 'full', timeZone: 'Asia/Manila' })}</p></div><button type="button" className="workspace-open dashboard-refresh" disabled={loading} onClick={refresh}><MdOutlineRefresh aria-hidden="true" /> Refresh</button></header>
    <RequestLoadState loading={loading} error={error} onRetry={refresh} />
    {!loading && (!error || requests.length > 0) && <>
      {targetId && !target && <p role="alert">This record is unavailable or you do not have access to it.</p>}
      <div className="dashboard-summary"><WelcomeCard user={user} isAdmin={isAdmin}
        sessionsToday={todaySessions.filter(row => isAdmin || assignedTo(row, user)).length}
        displayQueue={groupedCases.filter(row => row.hasPendingSession).length}
        yourActive={groupedCases.filter(row => isAdmin || assignedTo(row, user)).length} />
        <StatsGrid requests={groupedCases} />
      </div>
      <section className="workflow-table-section dashboard-worklist" aria-labelledby="dashboard-worklist-heading">
        <div className="workspace-section-heading"><div><h3 id="dashboard-worklist-heading">Requests and appointments</h3><p className="workspace-muted">{description}</p></div><Link className="workspace-open dashboard-schedule-link" to="/schedules"><MdOutlineCalendarToday aria-hidden="true" /> View schedule</Link></div>
        <div className="workspace-tabs dashboard-view-tabs" aria-label="Dashboard views">{tabs.map(tab => <button key={tab.id} type="button" aria-pressed={view === tab.id} onClick={() => change(setView, tab.id)}>{tab.label}<span>{tab.count}</span></button>)}</div>
        <div className="dashboard-table-filters">
          <label className="dashboard-search"><span className="workspace-sr-only">Search requests</span><MdOutlineSearch aria-hidden="true" /><input type="search" placeholder="Search name, email, or ID…" value={query} onChange={event => change(setQuery, event.target.value)} /></label>
          <label><span className="workspace-sr-only">Service</span><select aria-label="Filter by service" value={service} onChange={event => change(setService, event.target.value)}><option value="">All services</option>{services.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
          {view === 'appointments' && <label><span className="workspace-sr-only">Appointment dates</span><select aria-label="Appointment dates" value={appointmentRange} onChange={event => change(setAppointmentRange, event.target.value)}><option value="upcoming">Today and upcoming</option><option value="today">Today</option><option value="all">All appointments</option></select></label>}
          <label className="dashboard-mine"><input type="checkbox" checked={mine} onChange={event => change(setMine, event.target.checked)} /> Assigned to me</label>
          {hasFilters && <button type="button" className="dashboard-clear-filters" onClick={clearFilters}>Clear filters</button>}
        </div>
        <div className="workspace-table-scroll dashboard-table-scroll" tabIndex={0} role="region" aria-label={`${tabs.find(tab => tab.id === view).label} table`}>
          <table className="workspace-table dashboard-queue-table"><thead><tr><th scope="col">Name</th><th scope="col">Service / session</th><th scope="col">Appointment</th><th scope="col">Status</th><th scope="col">{view === 'attention' ? 'Needs attention' : 'Last updated'}</th><th scope="col">Counselor</th><th scope="col">Actions</th></tr></thead><tbody>
            {!rows.length && <tr><td colSpan={7} className="workspace-empty"><strong>{hasFilters ? 'No records match these filters.' : view === 'attention' ? 'No requests need attention.' : view === 'appointments' ? `No ${appointmentRange === 'today' ? 'active appointments today' : appointmentRange === 'upcoming' ? 'upcoming appointments' : 'appointments yet'}.` : 'No requests yet.'}</strong>{hasFilters ? <button type="button" className="workspace-open" onClick={clearFilters}>Clear filters</button> : view === 'attention' && requests.length > 0 ? <button type="button" className="workspace-open" onClick={() => change(setView, 'activity')}>View recent activity</button> : null}</td></tr>}
            {rows.map(request => <tr key={request._id}>
              <td data-label="Name" className="dashboard-person"><strong>{personName(request)}</strong>{workflowFor(request) === 'referrals' ? <small>Referred by {personName(request, 'referrer')}</small> : request.studentEmail && <small>{request.studentEmail}</small>}</td>
              <td data-label="Service / session"><ServiceBadge name={request.serviceName} />{request.requiresSchedule && <small>Session {request.sessionNumber || 1}</small>}</td>
              <td data-label="Appointment">{request.requiresSchedule ? <DateCell value={request.appointmentDate} time={request.timeSlot} /> : <span className="workspace-muted">Not required</span>}</td>
              <td data-label="Status"><StatusBadge request={request} /></td>
              <td data-label={view === 'attention' ? 'Needs attention' : 'Last updated'}>{view === 'attention' ? <div className="dashboard-attention-reasons">{attentionReasons(request).map(reason => <span key={reason}>{reason}</span>)}</div> : <DateCell value={request.updatedAt || request.createdAt} />}</td>
              <td data-label="Counselor"><span className={request.assignedCounselor && request.assignedCounselor !== 'Unassigned' ? 'workspace-assigned' : 'workspace-unassigned'}>{request.assignedCounselor || 'Unassigned'}</span></td>
              <td data-label="Actions" className="dashboard-row-action"><Link className="workspace-open" aria-label={`Open ${request.serviceName} for ${personName(request)}, session ${request.sessionNumber || 1}`} to={requestPath(request)}>Open</Link></td>
            </tr>)}
          </tbody></table>
        </div>
        <div className="workspace-pagination dashboard-pagination">
          <span role="status" aria-live="polite">{filtered.length ? `Showing ${first + 1}–${Math.min(first + pageSize, filtered.length)} of ${filtered.length} sessions / requests` : '0 records'}</span>
          <div><label className="dashboard-page-size">Rows per page <select aria-label="Rows per page" value={pageSize} onChange={event => change(setPageSize, Number(event.target.value))}>{[10,25,50].map(size => <option key={size} value={size}>{size}</option>)}</select></label><nav aria-label="Dashboard pagination"><button type="button" disabled={safePage === 1} onClick={() => setPage(safePage - 1)}>Previous</button><span>Page {safePage} of {pages}</span><button type="button" disabled={safePage === pages} onClick={() => setPage(safePage + 1)}>Next</button></nav></div>
        </div>
      </section>
    </>}
  </div></main></div>;
}
