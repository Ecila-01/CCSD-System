import { useEffect, useRef, useState } from 'react';
import '../styles/LoginModal.css';
import ubLogo from '../assets/darkUBlogo.png';
import StaffLoginPanel from './StaffLoginPanel';
import ClientLoginPanel from './ClientLoginPanel';

export default function LoginModal({ isOpen, onClose, onClientLogin }) {
  const [mode, setMode] = useState('client');
  const [expanded, setExpanded] = useState(false);
  const [registrationFlow, setRegistrationFlow] = useState(false);
  const [busy, setBusy] = useState(false);
  const dialog = useRef(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  const close = () => { setBusy(false);setExpanded(false);setRegistrationFlow(false);closeRef.current(); };

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.querySelector('[role="tab"][aria-selected="true"]')?.focus();
    const keyboard = event => {
      if (event.key === 'Escape') { setBusy(false);setExpanded(false);setRegistrationFlow(false);closeRef.current();return; }
      if (event.key !== 'Tab') return;
      const items = [...dialog.current.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex="0"]')]
        .filter(item => item.tabIndex >= 0 && item.getClientRects().length > 0);
      const first = items[0], last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault();last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault();first?.focus(); }
    };
    document.addEventListener('keydown', keyboard);
    return () => { document.removeEventListener('keydown', keyboard);document.body.style.overflow = overflow;if (previous?.isConnected) previous.focus(); };
  }, [isOpen]);
  if (!isOpen) return null;

  function switchMode(next) { if (busy) return;setExpanded(false);setMode(next); }
  return <div className="modalOverlay account-modal" onClick={event=>{if(event.target===event.currentTarget)close();}}>
    <div ref={dialog} className={`modalContent ${expanded ? 'client-registration-modal' : ''}`} role="dialog" aria-modal="true" aria-labelledby="account-access-title">
      <button type="button" className="closeButton" aria-label="Close account access" onClick={close}>&times;</button>
      <img src={ubLogo} alt="University of Baguio" className="modalLogo"/>
      {!registrationFlow && <div className="account-tabs" role="tablist" aria-label="Account type" onKeyDown={event=>{
        if (['ArrowLeft','ArrowRight'].includes(event.key) && !busy) {event.preventDefault();const next=mode==='client'?'staff':'client';switchMode(next);event.currentTarget.querySelector(`[data-mode="${next}"]`)?.focus();}
      }}>
        {['client','staff'].map(item=><button key={item} id={`account-tab-${item}`} data-mode={item} type="button" role="tab" aria-selected={mode===item} aria-controls={`account-panel-${item}`} tabIndex={mode===item?0:-1} disabled={busy} onClick={()=>switchMode(item)}>{item==='client'?'Client':'Staff'}</button>)}
      </div>}
      <div role={registrationFlow?undefined:'tabpanel'} id={`account-panel-${mode}`} aria-labelledby={registrationFlow?undefined:`account-tab-${mode}`}>
        {mode==='staff' ? <StaffLoginPanel isOpen onClose={close} onBusyChange={setBusy}/> : <ClientLoginPanel onClose={close} onSignedIn={onClientLogin} onRegisterChange={setExpanded} onRegistrationFlowChange={setRegistrationFlow} onBusyChange={setBusy}/>}
      </div>
    </div>
  </div>;
}
