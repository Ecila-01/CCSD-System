import {personName} from '../utils/displayName';
import {bookingSettings,calendarSlots,slotClosed,dateKey} from '../utils/bookingCalendar';
import {isClosed} from '../utils/caseQueue';
import useRequests from '../hooks/useRequests';
import RequestLoadState from '../components/RequestLoadState';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import TopBar from '../components/TopBar';
import '../styles/Schedules.css';
import WorkflowTable from '../components/WorkflowTable';
import RequestDetailsModal from '../components/CaseDetailsModal';
import ServiceSummaryCards from '../components/ServiceSummaryCards';
import PageLoader from '../components/PageLoader';

function Schedules() {
  const [bizHours,setBizHours]=useState(bookingSettings());
  const [closures,setClosures]=useState([]);
  const [calendarError,setCalendarError]=useState('');
  const [calendarReady,setCalendarReady]=useState(false);
  const loadCalendar=()=>Promise.all([fetch(import.meta.env.VITE_API_URL+'/api/system/settings'),fetch(import.meta.env.VITE_API_URL+'/api/closures')]).then(async responses=>{if(responses.some(r=>!r.ok))throw Error('Calendar unavailable');const [settings,closed]=await Promise.all(responses.map(r=>r.json()));setBizHours(bookingSettings(settings));setClosures(closed);setCalendarReady(true);setCalendarError('');}).catch(()=>setCalendarError('Calendar settings could not be loaded.'));
  useEffect(()=>{loadCalendar();window.addEventListener('focus',loadCalendar);const timer=setInterval(loadCalendar,30000);return()=>{window.removeEventListener('focus',loadCalendar);clearInterval(timer);};},[]);
  const [user, setUser] = useState(null);
  const {requests,loading,error,refresh:fetchRequests}=useRequests();
  const [viewingRequest, setViewingRequest] = useState(null); 
  const [hoveredCell, setHoveredCell] = useState(null);
  const navigate = useNavigate();
  
  const getStartOfWeek = (date) => {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day;
    d.setDate(diff);d.setHours(0,0,0,0);return d;
  };
  
  const [currentWeekStart, setCurrentWeekStart] = useState(getStartOfWeek(new Date()));
  
  const handlePreviousWeek = () => {
    const newStart = new Date(currentWeekStart);
    newStart.setDate(newStart.getDate() - 7);
    setCurrentWeekStart(newStart);
  };

  const handleNextWeek = () => {
    const newStart = new Date(currentWeekStart);
    newStart.setDate(newStart.getDate() + 7);
    setCurrentWeekStart(newStart);
  };

  const formatWeekRange = (start) => {
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    
    const startMonth = start.toLocaleDateString('en-US', { month: 'short' });
    const endMonth = end.toLocaleDateString('en-US', { month: 'short' });
    
    if (start.getFullYear() !== end.getFullYear()) {
      return `${startMonth} ${start.getDate()}, ${start.getFullYear()} - ${endMonth} ${end.getDate()}, ${end.getFullYear()}`;
    } else if (startMonth !== endMonth) {
      return `${startMonth} ${start.getDate()} - ${endMonth} ${end.getDate()}, ${start.getFullYear()}`;
    } else {
      return `${startMonth} ${start.getDate()} - ${end.getDate()}, ${start.getFullYear()}`;
    }
  };

  const weekDays = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date(currentWeekStart);
    d.setDate(d.getDate() + i);
    return d;
  });

  useEffect(() => {
    const loggedInUser = localStorage.getItem("user");
    if (!loggedInUser) navigate('/');
    else setUser(JSON.parse(loggedInUser));
    
  }, [navigate]);

  if (!user) return null;

  const isAdmin = user?.role?.toLowerCase() === 'admin';
  const userDepts = user.assignedDepartments || [];

  const authorizedRequests = requests;
   
  const scheduledRequests = authorizedRequests.filter(req => req.requiresSchedule === true);
  const activeAppointments=scheduledRequests.filter(req=>!isClosed(req));
  const slots=calendarSlots(bizHours);
  const pendingCount = scheduledRequests.filter(req => req.status === 'Pending').length;
  const completedCount = scheduledRequests.filter(req => req.status === 'Completed').length;

  return (
    <div className="dashboard-container" style={{ display: 'flex', minHeight: '100vh', backgroundColor: '#f3f4f6' }}>
      <Sidebar />
      
      <main className="main-content" style={{ flex: 1, maxWidth: '100vw', overflowX: 'hidden' }}>
        
        {/* ✅ BULLETPROOF MOBILE STYLES */}
        <style>{`
          /* MOBILE OVERRIDES */
          @media (max-width: 768px) {
            .schedules-page-header {
              display: flex !important;
              flex-direction: column !important;
              align-items: stretch !important;
              gap: 15px !important;
              width: 100% !important;
            }
            .schedules-page-header > div:first-child {
              text-align: center;
            }
            .calendar-controls {
              width: 100% !important;
              margin: 0 !important;
            }
            .date-navigator {
              display: flex !important;
              width: 100% !important;
              justify-content: space-between !important; 
            }
            .date-navigator span {
              flex: 1 !important; 
              text-align: center !important; 
              font-size: 14px !important;
            }
            
          }
        `}</style>

        <TopBar />
        <RequestLoadState loading={loading} error={error} onRetry={fetchRequests} />

        {(!loading && (!error || requests.length>0)) && <section className="schedules-view" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '30px 20px' }}>
          
          <div style={{ width: '100%', maxWidth: '1500px' }}>
            
            <div className="schedules-page-header">
              <div>
                <h2 style={{ margin: 0, color: '#1e293b' }}>Schedules</h2>
                <p style={{ margin: '5px 0 0 0', color: '#64748b', fontSize: '14px' }}>Manage and track all counseling and referral sessions</p>
              </div>
              
              <div className="calendar-controls">
                <div className="date-navigator">
                  <button onClick={handlePreviousWeek} style={{ padding: '6px 12px', background: '#fff', border: '1px solid #cbd5e1',  cursor: 'pointer', fontWeight: 'bold', color: '#475569', borderRadius: '4px' }}>&lt;</button>
                  <span style={{ fontWeight: '700', color: '#1e293b' }}>{formatWeekRange(currentWeekStart)}</span>
                  <button onClick={handleNextWeek} style={{ padding: '6px 12px', background: '#fff', border: '1px solid #cbd5e1',  cursor: 'pointer', fontWeight: 'bold', color: '#475569', borderRadius: '4px' }}>&gt;</button>
                </div>
              </div>
            </div>

            <ServiceSummaryCards kind="schedules" total={scheduledRequests.length} pending={pendingCount} completed={completedCount} />

            <div className="schedules-main-panel" style={{ width: '100%' }}>
              <div className="schedule-calendar-scroll" role="region" aria-label="Weekly appointment calendar" tabIndex={0}>
                {calendarError && <p role="alert">{calendarError} <button onClick={loadCalendar}>Retry</button></p>}
                {!calendarReady && !calendarError && <PageLoader label="Loading calendar…" />}
                {calendarReady && <div className="weekly-calendar" style={{ minWidth: '900px',gridTemplateRows:`44px repeat(${slots.length},52px)` }}>
                  <div className="time-col-header"></div>
                  {weekDays.map((dateObj, index) => {
                    const today = new Date();
                    const isToday = 
                      today.getDate() === dateObj.getDate() &&
                      today.getMonth() === dateObj.getMonth() &&
                      today.getFullYear() === dateObj.getFullYear();
                    
                    const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
                    
                    return (
                      <div key={index} className={`day-header ${isToday ? 'active' : ''}`}>
                        {dayName}<br/>{dateObj.getDate()}
                      </div>
                    );
                  })}

                  {slots.map((slot,i)=><div key={slot.value} className="time-label" style={{gridRow:i+2}}>{slot.label}</div>)}
                  {slots.flatMap((slot,i)=>weekDays.map((day,j)=>{
                    const closed=!bizHours.workingDays.includes(day.getDay()) || slotClosed(dateKey(day),slot.value,closures,bizHours.slotIntervalMinutes);
                    return <div key={slot.value+'-'+j} className="grid-cell" style={{gridRow:i+2,gridColumn:j+2,background:closed?'#e2e8f0':undefined}}>{closed && <span style={{fontSize:10,color:'#64748b'}}>Closed</span>}</div>;
                  }))}
                  {(() => {
                    const groupedEvents = {};

                    activeAppointments.forEach((req) => {
                      if (!req.appointmentDate || !req.timeSlot) return;

                      const eventDate = new Date(req.appointmentDate+'T00:00:00');
                      const currentWeekEnd = new Date(currentWeekStart);
                      currentWeekEnd.setDate(currentWeekEnd.getDate() + 6);
                      currentWeekEnd.setHours(23, 59, 59, 999); 

                      if (eventDate < currentWeekStart || eventDate > currentWeekEnd) return; 

                      const dayOfWeek = eventDate.getDay(); 
                      const gridCol = dayOfWeek + 2;

                      const slotIndex=slots.findIndex(slot=>slot.value===req.timeSlot);
                      if(slotIndex<0)return;
                      const gridRow=slotIndex+2;

                      const cellKey = `${gridRow}-${gridCol}`;
                      if (!groupedEvents[cellKey]) {
                        groupedEvents[cellKey] = [];
                      }
                      groupedEvents[cellKey].push(req);
                    });

                    const renderEventCard = (req) => {
                      let colorClass = ""; 
                      if (req.status === "Pending") colorClass = "blue-event";
                      else if (req.status === "Active" || req.status === "In-Progress") colorClass = "red-event"; 
                      else if (req.status === "Completed") colorClass = "green-event"; 
                      else colorClass = "gray-event"; 

                      const timeString = new Date(`1970-01-01T${req.timeSlot}`).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

                      return (
                        <div 
                          key={req._id} 
                          className={`cal-event ${colorClass}`} 
                          role="button" tabIndex={0}
                          aria-label={`${timeString} appointment for ${personName(req)}`}
                          title={`${req.serviceName} · ${req.assignedCounselor || 'Unassigned'}`}
                          style={{ 
                            width: '100%',
                            minHeight: '44px',
                            height: '100%',
                            cursor: 'pointer', 
                            display: 'flex', 
                            flexDirection: 'column', 
                            padding: '4px',
                            position: 'relative',
                            overflow: 'hidden',
                            justifyContent: 'flex-start',
                            boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
                            borderRadius: '6px'
                          }}
                          onClick={() => setViewingRequest(req)}
                          onKeyDown={event=>{if(event.key==='Enter' || event.key===' '){event.preventDefault();setViewingRequest(req);}}}
                        >
                          <div className="schedule-event-heading">
                            <span>{timeString}</span><span className="schedule-event-counselor">{req.assignedCounselor && req.assignedCounselor !== 'Unassigned' ? req.assignedCounselor.split(' ')[0] : 'Unassigned'}</span>
                          </div>
                          <span style={{ fontSize: '12px', fontWeight: '900', lineHeight: '1.1', marginBottom: '2px', color: '#1a202c', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {personName(req)}
                          </span>
                          <span style={{ fontSize: '9px', lineHeight: '1.1', textTransform: 'uppercase', fontWeight: '600', letterSpacing: '0.3px', opacity: 0.7, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {req.serviceName}
                          </span>
                        </div>
                      );
                    };

                    return Object.entries(groupedEvents).map(([cellKey, events]) => {
                      const [rowStr, colStr] = cellKey.split('-');
                      const gridRow = parseInt(rowStr, 10);
                      const gridCol = parseInt(colStr, 10);

                      return (
                        <div 
                          key={cellKey}
                          style={{
                            gridRow: `${gridRow} / span 1`,
                            gridColumn: gridCol,
                            padding: '2px',           
                            position: 'relative',
                          }}
                          onMouseEnter={() => setHoveredCell(cellKey)}
                          onFocus={() => setHoveredCell(cellKey)}
                          onMouseLeave={() => setHoveredCell(null)}
                        >
                          {events.length > 1 ? (
                            <>
                              <div style={{
                                width: '100%', height: '100%',
                                backgroundColor: '#f1f5f9', border: '1px solid #cbd5e1',
                                borderRadius: '6px', display: 'flex', flexDirection: 'column',
                                alignItems: 'center', justifyContent: 'center',
                                cursor: 'pointer', boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
                                color: '#334155'
                              }}>
                                <span style={{ fontSize: '16px', fontWeight: '900' }}>{events.length}</span>
                                <span style={{ fontSize: '10px', fontWeight: '700', textTransform: 'uppercase' }}>Sessions</span>
                              </div>

                              {hoveredCell === cellKey && (
                                <div style={{
                                  position: 'absolute', top: 0, left: 0,
                                  width: '180px',
                                  backgroundColor: 'white',
                                  borderRadius: '8px', 
                                  boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
                                  zIndex: 100, 
                                  padding: '8px', 
                                  display: 'flex', flexDirection: 'column', gap: '8px',
                                  border: '1px solid #e2e8f0'
                                }}>
                                  <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#64748b', borderBottom: '1px solid #e2e8f0', paddingBottom: '4px', marginBottom: '4px' }}>
                                    Sessions at {events[0].timeSlot}
                                  </div>
                                  {events.map(req => renderEventCard(req))}
                                </div>
                              )}
                            </>
                          ) : (
                            renderEventCard(events[0])
                          )}
                        </div>
                      );
                    });
                  })()}
                </div>}
              </div> 

              <div style={{ marginTop: '24px' }}>
                <WorkflowTable kind="schedules"
                  requests={scheduledRequests} onUpdated={fetchRequests}
                  onView={setViewingRequest} 
                  title="All Scheduled Sessions / Pending Requests"
                />
              </div>

            </div>
          </div>
        </section>}
      </main>

      {viewingRequest && (
        <RequestDetailsModal key={viewingRequest?._id || 'closed'}
          request={viewingRequest} 
          onClose={() => setViewingRequest(null)} 
          onStatusUpdate={fetchRequests} 
        />
      )}
    </div>
  );
}

export default Schedules;
