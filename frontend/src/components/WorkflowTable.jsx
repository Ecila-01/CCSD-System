import { counselorKey } from '../utils/counselorIdentity';
import { Fragment, useState } from 'react';
import Select from 'react-select';
import CasePriorityControl from './CasePriorityControl';
import { personName } from '../utils/displayName';
import { statusLabel } from '../utils/statusLabel';
import { closedRequest, completedRequest } from '../utils/serviceWorkspace';
import '../styles/StaffWorkspace.css';
import '../styles/CasesTable.css';

export function DateCell({ value, time }) {
  if (!value) return <span className="workspace-muted">Not scheduled</span>;
  const date = new Date(value.length === 10 ? `${value}T00:00:00+08:00` : value);
  if (Number.isNaN(date.getTime())) return 'Not recorded';
  return <><span>{date.toLocaleDateString('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' })}</span>{time && <small>{time}</small>}</>;
}
export function StatusBadge({ request }) {
  return <><span className={`workspace-status case-status-badge ${(request.status || 'Pending').toLowerCase().replace(/\s+/g,'-')}`}>{statusLabel(request.caseLabel || request.status)}</span>{request.priority==='Urgent' && <span className="case-urgent-badge">Urgent</span>}</>;
}
export function ServiceBadge({ name }) {
  const palettes = [['#f3e8fd','#6a1b9a'],['#fff3e0','#9a3412'],['#e8eaf6','#283593'],['#fce4ec','#ad1457'],['#e0f7fa','#006064']];
  const exact = { COUNSELING:['#fce4e4','#c00000'], REFERRAL:['#e8f0fe','#185abc'], 'GOOD MORAL CERTIFICATE':['#e6f4ea','#137333'], 'CAREER PLACEMENT':['#e0f2f1','#00796b'] };
  const hash = [...(name || '')].reduce((value,char)=>((value<<5)-value+char.charCodeAt(0))|0,0);
  const [background,color] = exact[(name || '').toUpperCase()] || palettes[Math.abs(hash)%palettes.length];
  return <span className="service-badge workspace-service-badge" style={{background,color}}>{name}</span>;
}
const headerStyles = {
  control: base=>({...base,background:'transparent',border:0,boxShadow:'none',minHeight:30,cursor:'pointer'}),
  valueContainer: base=>({...base,padding:0}),
  singleValue: base=>({...base,color:'#64748b',fontSize:11,fontWeight:700,textTransform:'uppercase'}),
  indicatorSeparator: ()=>({display:'none'}),
  dropdownIndicator: base=>({...base,padding:2,color:'#64748b'}),
  menuPortal: base=>({...base,zIndex:9999}),
  option: (base,state)=>({...base,fontSize:13,textTransform:'none',color:state.isSelected?'#fff':'#334155',background:state.isSelected?'#c3151c':state.isFocused?'#fff1f2':'#fff'}),
};
const columnsFor = kind => {
  const common = {
    name: { label: 'Name', render: row => personName(row) },
    service: { label: 'Service', render: row => <ServiceBadge name={row.serviceName} /> },
    department: { label: 'Department', render: row => row.requestData?.department || '—' },
    counselor: { label: 'Counselor', render: row => <span className={row.assignedCounselor && row.assignedCounselor!=='Unassigned'?'workspace-assigned':'workspace-unassigned'}>{row.assignedCounselor || 'Unassigned'}</span> },
    submitted: { label: 'Submitted', render: row => <DateCell value={row.createdAt} /> },
    status: { label: 'Status', render: row => <StatusBadge request={row} /> },
    appointment: { label: kind === 'consultations' ? 'Next appointment' : 'Date / time', render: row => row.sessions && closedRequest(row) ? <span className="workspace-muted">No upcoming session</span> : <DateCell value={row.appointmentDate} time={row.timeSlot} /> },
  };
  const keys = kind === 'referrals' ? ['name','referrer','department','submitted','counselor','status']
    : kind === 'good-moral' ? ['name','id','department','submitted','status']
      : kind === 'schedules' ? ['appointment','name','service','session','counselor','status']
        : ['service','name','department','sessions','appointment','status','counselor'];
  const custom = {
    referrer: { label: 'Referred by', render: row => <>{personName(row,'referrer')}<small>{row.referrerEmail}</small></> },
    id: { label: 'Student ID', render: row => row.studentIdNumber || row.requestData?.studentIdNumber || '—' },
    session: { label: 'Session', render: row => `Session ${row.sessionNumber || 1}` },
    sessions: { label: 'Sessions', render: row => row.sessions?.length || 1 },
  };
  return keys.map(key => ({ key, ...(custom[key] || common[key]), ...(kind === 'referrals' && key === 'name' ? {label:'Person being referred'} : {}) }));
};

export default function WorkflowTable({ requests, kind, onView, onUpdated, title, initialView = 'active' }) {
  const [view, setView] = useState(initialView);
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('');
  const [counselor, setCounselor] = useState('');
  const [service, setService] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState(kind === 'schedules' ? 'appointment' : 'newest');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState([]);
  const columns = columnsFor(kind);
  const counts = { all: requests.length, active: requests.filter(row=>!closedRequest(row)).length, completed: requests.filter(completedRequest).length };
  const options = key => [...new Set(requests.map(key).filter(Boolean))].sort();
  const filtered = requests.filter(row => {
    const haystack = [personName(row),personName(row,'referrer'),row.studentEmail,row.referrerEmail,row.studentIdNumber,row.serviceName].join(' ').toLowerCase();
    return (view === 'all' || (view === 'active' ? !closedRequest(row) : completedRequest(row))) && haystack.includes(query.trim().toLowerCase())
      && (!department || row.requestData?.department === department) && (!counselor || counselorKey(row) === counselor)
      && (!service || row.serviceName === service) && (!status || (row.caseLabel || row.status) === status);
  }).sort((a,b) => {
    if (sort === 'name') return personName(a).localeCompare(personName(b));
    if (sort === 'appointment' || sort === 'appointment-latest') {
      const appointment = row => Date.parse(`${row.appointmentDate}T${row.timeSlot || '00:00'}:00+08:00`) || Infinity;
      const aTime=appointment(a), bTime=appointment(b);
      if (!Number.isFinite(aTime) || !Number.isFinite(bTime)) return Number(!Number.isFinite(aTime))-Number(!Number.isFinite(bTime));
      return (sort==='appointment-latest'?-1:1)*(aTime-bTime) || String(a._id).localeCompare(String(b._id));
    }
    return (sort==='oldest'?-1:1)*(new Date(b.createdAt) - new Date(a.createdAt));
  });
  const pages = Math.max(1,Math.ceil(filtered.length/10));
  const safePage = Math.min(page,pages);
  const change = (setter,value) => {setter(value);setPage(1);};
  const header = column => {
    const filters = {
      department: {value:department,set:setDepartment,items:options(row=>row.requestData?.department)},
      counselor: {value:counselor,set:setCounselor,items:[...new Map(requests.map(row=>[counselorKey(row),{value:counselorKey(row),label:row.assignedCounselor || 'Unassigned'}])).values()]},
      service: {value:service,set:setService,items:options(row=>row.serviceName)},
      status: {value:status,set:setStatus,items:options(row=>row.caseLabel || row.status)},
    };
    const filter = filters[column.key];
    if (filter) return <Select aria-label={column.label} styles={headerStyles} menuPortalTarget={document.body} menuPosition="fixed"
      options={[{value:'',label:`${column.label} (All)`},...filter.items.map(value=>typeof value==='object'?value:({value,label:column.key==='status'?statusLabel(value):value}))]}
      value={{value:filter.value,label:`${column.label} (${filter.value ? (column.key==='status'?statusLabel(filter.value):column.key==='counselor'?(filter.items.find(item=>item.value===filter.value)?.label || 'Unassigned'):filter.value) : 'All'})`}}
      onChange={option=>change(filter.set,option?.value || '')} />;
    if (['submitted','appointment'].includes(column.key)) {
      const dateSort = column.key==='submitted' ? [{value:'newest',label:'Newest submitted'},{value:'oldest',label:'Oldest submitted'}] : [{value:'appointment',label:'Earliest appointment'},{value:'appointment-latest',label:'Latest appointment'}];
      return <Select aria-label={`${column.label} sorting`} styles={headerStyles} isSearchable={false} menuPortalTarget={document.body} menuPosition="fixed" options={dateSort} value={{value:sort,label:column.label}} onChange={option=>change(setSort,option.value)} />;
    }
    return column.label;
  };
  return <section className="workflow-table-section" aria-label={title}>
    <div className="workspace-section-heading"><h3>{title}</h3><div className="case-table-tools">
      <label><span className="workspace-sr-only">Sort</span><select aria-label="Sort" value={sort} onChange={event=>change(setSort,event.target.value)}><option value="newest">Newest submitted</option><option value="oldest">Oldest submitted</option><option value="name">Name A–Z</option>{kind!=='good-moral' && <><option value="appointment">Appointment earliest</option><option value="appointment-latest">Appointment latest</option></>}</select></label>
      <label><span className="workspace-sr-only">Search</span><input aria-label="Search" type="search" placeholder={kind==='referrals'?'Search name, referrer, or email…':'Search name, email, or ID…'} value={query} onChange={event=>change(setQuery,event.target.value)} /></label>
    </div></div>
    <div className="workspace-tabs" aria-label="Request status">{['active','completed','all'].map(value=><button key={value} type="button" aria-pressed={view===value} onClick={()=>change(setView,value)}>{value[0].toUpperCase()+value.slice(1)} <span>{counts[value]}</span></button>)}</div>
    <div className="workspace-table-scroll" tabIndex={0} role="region" aria-label={`${title} table`}><table className="workspace-table"><thead><tr>{kind==='consultations' && <th scope="col"><span className="workspace-sr-only">Session history</span></th>}{columns.map(column=><th scope="col" key={column.key}>{header(column)}</th>)}<th scope="col">Actions</th></tr></thead><tbody>
      {!filtered.length && <tr><td colSpan={columns.length+(kind==='consultations'?2:1)} className="workspace-empty">{requests.length ? 'No records match these filters.' : 'No records yet.'}</td></tr>}
      {filtered.slice((safePage-1)*10,safePage*10).map(row=><Fragment key={row._id}><tr>
        {kind==='consultations' && <td><button type="button" className="workspace-expand" aria-expanded={expanded.includes(row._id)} aria-controls={`sessions-${row._id}`} aria-label={`Session history for ${personName(row)}`} onClick={()=>setExpanded(previous=>previous.includes(row._id)?previous.filter(id=>id!==row._id):[...previous,row._id])}>{expanded.includes(row._id)?'−':'+'}</button></td>}
        {columns.map(column=><td key={column.key}>{column.render(row)}</td>)}<td><div className="case-row-actions"><button type="button" className="workspace-open" onClick={()=>onView(row)}>Open</button><CasePriorityControl request={row.sessions?.find(session=>session._id===row.sessionId) || row} onUpdated={onUpdated} compact /></div></td>
      </tr>{kind==='consultations' && expanded.includes(row._id) && <tr id={`sessions-${row._id}`}><td colSpan={columns.length+2} className="workspace-history"><h4>Session history</h4><table className="workspace-table"><thead><tr>{['Session','Appointment','Counselor','Status','Actions'].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{[...(row.sessions || [row])].reverse().map(session=><tr key={session._id}><td>Session {session.sessionNumber || 1}</td><td><DateCell value={session.appointmentDate} time={session.timeSlot} /></td><td>{session.assignedCounselor || 'Unassigned'}</td><td><StatusBadge request={session} /></td><td><button type="button" className="workspace-open" onClick={()=>onView({...row,sessionId:session._id})}>Open session</button></td></tr>)}</tbody></table></td></tr>}</Fragment>)}
    </tbody></table></div>
    <div className="workspace-pagination"><span>{filtered.length ? `Showing ${(safePage-1)*10+1} to ${Math.min(safePage*10,filtered.length)} of ${filtered.length} ${kind==='consultations'?'cases':kind==='schedules'?'sessions':'requests'}` : '0 records'}</span>{pages>1 && <div><button type="button" disabled={safePage===1} onClick={()=>setPage(safePage-1)}>Previous</button><span>Page {safePage} of {pages}</span><button type="button" disabled={safePage===pages} onClick={()=>setPage(safePage+1)}>Next</button></div>}</div>
  </section>;
}
