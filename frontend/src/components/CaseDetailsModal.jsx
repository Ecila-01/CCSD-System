import { useEffect, useState } from 'react';
import axios from 'axios';
import RequestDetailsModal from './RequestDetailsModal';
import { supportsFollowUp } from '../../../shared/followUpPolicy.mjs';

export default function CaseDetailsModal({ request, onClose, onStatusUpdate }) {
  const [loaded, setLoaded] = useState(null);
  const [selected, setSelected] = useState(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const id = request?._id;
  const related = Boolean(request && (supportsFollowUp(request) || request.rootCaseId || request.sessions?.length > 1));
  useEffect(() => {
    if (!id || !related) return;
    const controller = new AbortController();
    axios.get(`${import.meta.env.VITE_API_URL || ''}/api/requests/${id}/sessions`, { signal: controller.signal })
      .then(response => {if (!Array.isArray(response.data.sessions)) throw Error();if (!controller.signal.aborted) {setLoaded({ forId: id, sessions: response.data.sessions });setError('');}})
      .catch(() => {if (!controller.signal.aborted) setError('Related sessions could not be refreshed.');});
    return () => controller.abort();
  }, [id, related, version]);
  if (!request) return null;
  const sessions = loaded?.forId === id ? loaded.sessions : request.sessions || [request];
  const selectedId = selected?.forId === id ? selected.id : request.sessionId || request._id;
  const active = sessions.find(session => String(session._id) === String(selectedId)) || sessions.at(-1);
  const refresh = () => {setVersion(value => value + 1);onStatusUpdate?.();};
  return <RequestDetailsModal key={active._id} request={active} onClose={onClose} onStatusUpdate={refresh}
    relatedSessions={related ? sessions : []} sessionLoadError={error}
    onSelectSession={sessionId => setSelected({ forId: id, id: sessionId })}
    onFollowUpCreated={session => {setLoaded({forId:id,sessions:[...sessions.map(row=>row._id===active._id?{...row,status:'Completed'}:row),session]});setSelected({forId:id,id:session._id});refresh();}} />;
}
