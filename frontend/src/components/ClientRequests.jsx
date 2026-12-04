import PageLoader from './PageLoader';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FiRefreshCw } from 'react-icons/fi';
import { clientApi } from '../utils/clientSession';
import { groupCaseSessions } from '../../../shared/followUpPolicy.mjs';
import ClientCasePanel from './ClientCasePanel';
import '../styles/RequestMessages.css';

export default function ClientRequests() {
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort('timeout'), 20000);
    clientApi(`requests?page=${page}`, undefined, { authenticated: true, signal: controller.signal })
      .then(data => {
        if (controller.signal.aborted) return;
        if (data.pages < page) { setPage(data.pages); return; }
        setResult(data);
      })
      .catch(failure => {
        if (controller.signal.aborted && controller.signal.reason !== 'timeout') return;
        if (failure.status === 401) navigate('/', { replace: true });
        else setError(controller.signal.reason === 'timeout' ? 'Your requests took too long to load. Please try again.' : failure.message);
      })
      .finally(() => { clearTimeout(timeout); if (!controller.signal.aborted || controller.signal.reason === 'timeout') setLoading(false); });
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [page, refresh, navigate]);
  const reload = () => { setLoading(true); setError(''); setRefresh(value => value + 1); };
  const changePage = value => { setLoading(true); setError(''); setResult(null); setPage(value); };
  const updateMessages = (id,messages) => setResult(previous=>previous ? {...previous,requests:previous.requests.map(request=>request._id===id?{...request,clientMessages:messages}:request)} : previous);
  return <section aria-labelledby="my-requests-heading" className="client-requests">
    <div className="client-section-heading">
      <div><h2 id="my-requests-heading">My requests</h2><p>View the status and schedule of your submissions.</p></div>
      <div className="client-request-actions">
        <button type="button" className="client-secondary-button" disabled={loading} onClick={reload}><FiRefreshCw aria-hidden="true" />{loading ? 'Loading…' : 'Refresh'}</button>
        <Link className="client-primary-button" to="/services">Request a service</Link>
      </div>
    </div>
    {error ? <div className="client-request-message" role="alert"><p>{error}</p><button className="client-text-button" onClick={reload}>Try again</button></div>
      : loading ? <PageLoader label="Loading your requests…" />
      : result?.requests.length === 0 ? <div className="client-request-empty"><h3>No requests yet</h3><p>Requests you submit will appear here.</p><Link className="client-text-button" to="/services">Browse services</Link></div>
      : result && <>
        <p className="client-request-count">{result.total} {result.total === 1 ? 'case' : 'cases'} · {result.totalSessions ?? result.requests.length} sessions · Newest first</p>
        <ul className="client-request-list">{groupCaseSessions(result.requests).map(group=><li key={group.caseRootId}><ClientCasePanel group={group} onReload={reload} onMessagesUpdated={updateMessages} /></li>)}</ul>
        {result.pages > 1 && <nav className="client-request-pagination" aria-label="Request pages"><button className="client-secondary-button" disabled={page === 1} onClick={() => changePage(page - 1)}>Previous</button><span>Page {page} of {result.pages}</span><button className="client-secondary-button" disabled={page >= result.pages} onClick={() => changePage(page + 1)}>Next</button></nav>}
      </>}
  </section>;
}
