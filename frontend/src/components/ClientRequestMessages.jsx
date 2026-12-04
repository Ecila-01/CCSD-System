import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { clientApi } from '../utils/clientSession';

export default function ClientRequestMessages({ request, onMessagesUpdated }) {
  const [readIds, setReadIds] = useState([]);
  const [received, setReceived] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();
  const messages = [...new Map([...received, ...(request.clientMessages || [])].map(message=>[message._id,message])).values()].sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
  const unread = messages.filter(message => message.senderRole !== 'client' && !message.readAt && !readIds.includes(message._id));
  const update = messages => {setReceived(messages);onMessagesUpdated?.(request._id,messages);};
  const failure = error => {if(error.status===401)navigate('/',{replace:true});else setError(error.message);};
  async function markRead() {
    setBusy(true);setError('');
    const ids = unread.slice(0, 100).map(message => message._id);
    try {
      const data = await clientApi(`requests/${request._id}/messages/read`, { messageIds: ids }, { authenticated: true, method: 'PATCH' });
      setReadIds(previous => [...previous, ...ids]);update(data.clientMessages);
    } catch (error) { failure(error); }
    finally { setBusy(false); }
  }
  async function send(event) {
    event.preventDefault();setBusy(true);setError('');setNotice('');
    try {
      const data = await clientApi(`requests/${request._id}/messages`, {text:text.trim()}, {authenticated:true});
      update(data.clientMessages);setText('');setNotice('Message sent to CCSD.');
    } catch (error) {failure(error);}
    finally {setBusy(false);}
  }
  return <section className="client-conversation" aria-labelledby={`conversation-${request._id}`}>
    <div className="client-conversation-heading"><h5 id={`conversation-${request._id}`}>Messages</h5>{unread.length>0 && <span className="client-message-unread">{unread.length} unread</span>}</div>
    {messages.length ? <ol className="case-message-list">{messages.map(message => <li key={message._id} className={message.senderRole==='client'?'conversation-client':''}>
      <div className="case-message-meta"><strong>{message.senderRole==='client'?'You':message.author}</strong><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })}</time></div>
      <p className="case-message-text">{message.text}</p>
      {message.senderRole==='client' && <small>{message.staffReadAt?'Read by CCSD':'Sent'}</small>}
    </li>)}</ol> : <p className="client-conversation-empty">No messages yet.</p>}
    {unread.length>0 && <button type="button" className="client-text-button conversation-read-button" disabled={busy} onClick={markRead}>Mark messages as read</button>}
    <form onSubmit={send} aria-label="Send message to CCSD">
      <label htmlFor={`client-message-${request._id}`}>Message to CCSD</label>
      <textarea id={`client-message-${request._id}`} required maxLength={5000} value={text} disabled={busy} onChange={event=>setText(event.target.value)} placeholder="Write a message about this session…" />
      {error && <p role="alert" className="client-action-error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <button className="client-primary-button conversation-send-button" type="submit" disabled={busy || !text.trim()}>{busy?'Sending…':'Send message'}</button>
    </form>
  </section>;
}
