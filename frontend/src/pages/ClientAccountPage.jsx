import PageLoader from '../components/PageLoader';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MdOutlineAssignment, MdOutlinePersonOutline, MdOutlineLogout, MdArrowBack } from 'react-icons/md';
import { clientApi, clearClientSession } from '../utils/clientSession';
import '../styles/ClientAccount.css';
import '../styles/ClientPortal.css';
import ClientRequests from '../components/ClientRequests';
import ClientProfile from '../components/ClientProfile';

export default function ClientAccountPage() {
  const [client,setClient]=useState(null),[error,setError]=useState(''),[view,setView]=useState('requests');
  const navigate=useNavigate();
  useEffect(()=>{
    if(!localStorage.getItem('clientToken')){navigate('/',{replace:true});return;}
    const controller=new AbortController();
    clientApi('me',undefined,{authenticated:true,signal:controller.signal}).then(value=>{if(!controller.signal.aborted)setClient(value);}).catch(failure=>{if(controller.signal.aborted)return;if(failure.status===401)navigate('/',{replace:true});else setError(failure.message);});
    return()=>controller.abort();
  },[navigate]);
  return <main className="client-account-page client-portal"><header className="client-portal-header"><div><h1>My client account</h1>{client && <p>{client.firstName} {client.lastName}</p>}</div><button type="button" className="client-secondary-button" onClick={()=>{clearClientSession();navigate('/');}}><MdOutlineLogout aria-hidden="true" /> Sign out</button></header>
    {error?<p role="alert">{error} <button type="button" className="client-text-button" onClick={()=>window.location.reload()}>Retry</button></p>:!client?<PageLoader label="Loading your account…" />:<div className="client-portal-layout">
      <aside className="client-portal-sidebar"><nav aria-label="Client account"><button type="button" aria-current={view==='requests'?'page':undefined} onClick={()=>setView('requests')}><MdOutlineAssignment aria-hidden="true" /> My requests</button><button type="button" aria-current={view==='profile'?'page':undefined} onClick={()=>setView('profile')}><MdOutlinePersonOutline aria-hidden="true" /> My profile</button></nav><Link className="client-portal-home" to="/"><MdArrowBack aria-hidden="true" /> Back to home</Link></aside>
      <div className="client-portal-content">{view==='requests'?<ClientRequests />:<ClientProfile client={client} onSaved={setClient} />}</div>
    </div>}
  </main>;
}
