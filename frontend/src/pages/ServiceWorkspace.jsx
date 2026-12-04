import { useLocation, useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import TopBar from '../components/TopBar';
import RequestLoadState from '../components/RequestLoadState';
import CaseDetailsModal from '../components/CaseDetailsModal';
import WorkflowTable from '../components/WorkflowTable';
import ServiceSummaryCards from '../components/ServiceSummaryCards';
import useRequests from '../hooks/useRequests';
import { workspaceRows, completedRequest } from '../utils/serviceWorkspace';
import '../styles/Dashboard.css';
import '../styles/StaffWorkspace.css';

const content = {
  consultations: { title:'Consultations', description:'Manage consultation cases and their linked sessions.' },
  referrals: { title:'Referrals', description:'Review referrals and coordinate support for the person being referred.' },
  'good-moral': { title:'Good Moral', description:'Review and process Good Moral certificate requests.' },
};
export default function ServiceWorkspace({ workflow }) {
  const { requests, loading, error, refresh } = useRequests();
  const location = useLocation();
  const navigate = useNavigate();
  const rows = workspaceRows(requests,workflow);
  const targetId = new URLSearchParams(location.search).get('case');
  const selected = rows.find(row=>row._id===targetId || row.sessions?.some(session=>session._id===targetId));
  const details = selected && {...selected,sessionId:targetId};
  const { title, description } = content[workflow];
  return <div className="dashboard-container"><Sidebar /><main className="main-content"><TopBar />
    <div className="staff-workspace service-workspace"><header className="workspace-page-heading"><div><h2>{title}</h2><p>{description}</p></div><button type="button" className="workspace-open" disabled={loading} onClick={refresh}>Refresh</button></header>
      <RequestLoadState loading={loading} error={error} onRetry={refresh} />
      {!loading && (!error || requests.length>0) && <><ServiceSummaryCards kind={workflow} total={rows.length} pending={rows.filter(row=>row.hasPendingSession ?? row.status==='Pending').length} completed={rows.filter(completedRequest).length} /><WorkflowTable key={workflow} title={workflow==='consultations'?'Consultation cases':workflow==='referrals'?'Referral requests':'Good Moral requests'} requests={rows} kind={workflow} onUpdated={refresh} onView={row=>navigate(`?case=${encodeURIComponent(row.sessionId || row._id)}`)} /></>}
      {!loading && !error && targetId && !selected && <p role="alert">This record is unavailable in this view. <button type="button" className="workspace-open" onClick={()=>navigate(location.pathname)}>Close</button></p>}
    </div></main><CaseDetailsModal key={targetId || 'closed'} request={details} onClose={()=>navigate(location.pathname)} onStatusUpdate={refresh} /></div>;
}
