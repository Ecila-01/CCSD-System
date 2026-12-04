import SchedulePicker from './SchedulePicker';
import PageLoader from './PageLoader';
import { useEffect, useState } from 'react';
import axios from 'axios';
import { clientApi } from '../utils/clientSession';
import { bookingSettings } from '../utils/bookingCalendar';
import '../styles/FollowUps.css';

export default function FollowUpScheduler({ source, staff = false, completeCurrent = false, statusNote = '', onSuccess, onCancel }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [availability, setAvailability] = useState(null);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [conflicts, setConflicts] = useState([]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort('timeout'), 15000);
    const read = path => fetch(`${import.meta.env.VITE_API_URL || ''}/api/${path}`, { signal: controller.signal }).then(response => {if (!response.ok) throw Error();return response.json();});
    Promise.all([read('system/settings'), read('closures')]).then(([settings, closures]) => {
      if (controller.signal.aborted) return;
      if (!settings || !Number.isInteger(settings.businessHoursStart) || !Array.isArray(settings.workingDays) || !Array.isArray(closures)) throw Error();
      setAvailability({ settings: bookingSettings(settings), closures });
    }).catch(() => { if (!controller.signal.aborted || controller.signal.reason === 'timeout') setLoadError(true); }).finally(() => clearTimeout(timer));
    return () => { clearTimeout(timer);controller.abort(); };
  }, [retry]);
  useEffect(() => {
    if (!staff || !date || !time) return;
    const controller = new AbortController();
    axios.get(`${import.meta.env.VITE_API_URL || ''}/api/requests/slot-conflicts`, { params: { date, time, excludeId: source._id }, signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setConflicts(Array.isArray(response.data) ? response.data : []); }).catch(() => {});
    return () => controller.abort();
  }, [staff, date, time, source._id]);
  async function submit(event) {
    event.preventDefault();setBusy(true);setError('');
    try {
      const body = { appointmentDate: date, timeSlot: time, ...(staff ? { completeCurrent, statusNote, expectedVersion:source.decisionVersion || 0 } : {}) };
      const data = staff ? (await axios.post(`${import.meta.env.VITE_API_URL || ''}/api/requests/${source._id}/follow-ups`, body)).data : await clientApi(`requests/${source._id}/follow-ups`, body, { authenticated: true });
      onSuccess(data.session);
    } catch (failure) { setError(failure.response?.data?.message || failure.message || 'Could not schedule the follow-up.'); }
    finally { setBusy(false); }
  }
  return <form className="follow-up-scheduler" onSubmit={submit} aria-label="Schedule follow-up">
    <fieldset disabled={busy}><legend>{staff ? 'Schedule follow-up' : 'Request follow-up'}</legend>
      {loadError ? <p role="alert">Office availability could not be loaded. <button type="button" className="client-text-button" onClick={() => {setLoadError(false);setRetry(value => value + 1);}}>Retry</button></p> : !availability ? <PageLoader compact label="Loading office availability…" /> : <>
        <SchedulePicker date={date} time={time} settings={availability.settings} closures={availability.closures} disabled={busy} onDateChange={value=>{setDate(value);setTime('');setConflicts([]);}} onTimeChange={value=>{setTime(value);setConflicts([]);}} />
        {staff && conflicts.length > 0 && <p className="follow-up-warning" role="status">{conflicts.length} other active session(s) use this slot. You can still schedule this follow-up.</p>}
      </>}
      {error && <p role="alert" className="client-action-error">{error}</p>}
      <div className="follow-up-buttons"><button type="button" onClick={onCancel} disabled={busy}>Cancel</button><button type="submit" disabled={busy || !availability || loadError || !date || !time}>{busy ? 'Saving…' : completeCurrent ? 'Complete and schedule follow-up' : staff ? 'Schedule follow-up' : 'Submit follow-up request'}</button></div>
    </fieldset>
  </form>;
}
