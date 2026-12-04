import SchedulePicker from './SchedulePicker';
import PageLoader from './PageLoader';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { clientApi } from '../utils/clientSession';
import { bookingSettings } from '../utils/bookingCalendar';
import { canClientReschedule } from '../../../shared/clientRescheduling.mjs';

export default function ClientRequestActions({ request, onUpdated }) {
  const [mode, setMode] = useState('');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [settings, setSettings] = useState(null);
  const [closures, setClosures] = useState([]);
  const [scheduleLoading, setScheduleLoading] = useState(true);
  const [scheduleError, setScheduleError] = useState('');
  const [scheduleRetry, setScheduleRetry] = useState(0);
  const navigate = useNavigate();
  const canCancel = ['Pending', 'In-Progress', 'Reschedule Requested'].includes(request.status);
  const canReschedule = canClientReschedule(request);
  useEffect(() => {
    if (!canReschedule) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort('timeout'), 15000);
    const read = path => fetch(`${import.meta.env.VITE_API_URL || ''}/api/${path}`, { signal: controller.signal })
      .then(response => { if (!response.ok) throw Error(); return response.json(); });
    Promise.all([read('system/settings'), read('closures')])
      .then(([hours, dates]) => {
        if (controller.signal.aborted) return;
        if (!hours || !Number.isInteger(hours.businessHoursStart) || !Number.isInteger(hours.businessHoursEnd) || !Number.isInteger(hours.slotIntervalMinutes) || !Array.isArray(hours.workingDays) || !Array.isArray(dates)) throw Error();
        setSettings(hours);setClosures(dates);
      })
      .catch(() => { if (!controller.signal.aborted || controller.signal.reason === 'timeout') setScheduleError('Office availability could not be loaded. Please try again.'); })
      .finally(() => { clearTimeout(timeout); if (!controller.signal.aborted || controller.signal.reason === 'timeout') setScheduleLoading(false); });
    return () => {clearTimeout(timeout);controller.abort();};
  }, [canReschedule, scheduleRetry]);
  if (!canCancel && !canReschedule) return null;
  const normalizedSettings = bookingSettings(settings || {});
  async function submit(event) {
    event.preventDefault();
    setError('');
    if (mode === 'reschedule' && (scheduleLoading || scheduleError || !settings)) return;
    if (mode === 'reschedule' && new Date(`${date}T${time}:00+08:00`) <= new Date()) { setError('Choose a future appointment time.'); return; }
    if (mode === 'reschedule' && date === request.appointmentDate && time === request.timeSlot) { setError('Choose a different appointment date or time.'); return; }
    setBusy(true);
    try {
      await clientApi(`requests/${request._id}/${mode}`, mode === 'cancel' ? { reason } : { appointmentDate: date, timeSlot: time }, { authenticated: true, method: 'PATCH' });
      setMode('');onUpdated();
    } catch (failure) {
      if (failure.status === 401) navigate('/', { replace: true });
      else setError(failure.message);
    } finally { setBusy(false); }
  }
  return <div className="client-case-actions">
    {!mode ? <>
      {canReschedule && request.status === 'Reschedule Requested' && <p>Your counselor requested a new schedule. Choose a date and time for review.</p>}
      <div className="client-request-actions">{canReschedule && <button className="client-primary-button" onClick={() => { setMode('reschedule');setError(''); }}>{request.status === 'Reschedule Requested' ? 'Choose new schedule' : 'Request reschedule'}</button>}
        {canCancel && <button className="client-text-button" onClick={() => { setMode('cancel');setError(''); }}>Cancel request</button>}</div>
    </> : <form onSubmit={submit} aria-label={mode === 'cancel' ? 'Cancel request' : 'Choose new schedule'}>
      <fieldset disabled={busy}>
        <legend>{mode === 'cancel' ? 'Cancel this request?' : 'Choose a new schedule'}</legend>
        {mode === 'cancel' ? <><p>This will cancel your request{request.requiresSchedule ? ' and its appointment' : ''}.</p><label>Reason (optional)<textarea value={reason} maxLength={1000} onChange={event => setReason(event.target.value)} /></label></> : <>
          <p>All appointment times are in Philippine time. CCSD will review your proposed schedule.</p>
          {settings && <p>Office hours: {new Date(`2000-01-01T${String(normalizedSettings.businessHoursStart).padStart(2,'0')}:00:00`).toLocaleTimeString('en-PH', {hour:'numeric',minute:'2-digit'})}–{new Date(`2000-01-01T${String(normalizedSettings.businessHoursEnd % 24).padStart(2,'0')}:00:00`).toLocaleTimeString('en-PH', {hour:'numeric',minute:'2-digit'})}, {normalizedSettings.workingDays.map(day => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][day]).join(', ')}. Slots are {normalizedSettings.slotIntervalMinutes} minutes.</p>}
          {scheduleLoading && <PageLoader compact label="Loading office availability…" />}
          {scheduleError && <p role="alert">{scheduleError} <button type="button" className="client-text-button" onClick={() => { setScheduleLoading(true);setScheduleError('');setScheduleRetry(value => value + 1); }}>Retry availability</button></p>}
          {settings && !scheduleLoading && !scheduleError && <SchedulePicker date={date} time={time} onDateChange={value=>{setDate(value);setTime('');}} onTimeChange={setTime} settings={normalizedSettings} closures={closures} disabled={busy} />}

        </>}
        {error && <p role="alert" className="client-action-error">{error}</p>}
        <div className="client-request-actions"><button className="client-primary-button" type="submit" disabled={mode === 'reschedule' && (scheduleLoading || Boolean(scheduleError) || !settings || !date || !time)}>{busy ? 'Saving…' : mode === 'cancel' ? 'Confirm cancellation' : 'Submit new schedule'}</button><button className="client-secondary-button" type="button" onClick={() => setMode('')}>Keep request unchanged</button></div>
      </fieldset>
    </form>}
  </div>;
}
