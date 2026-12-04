import { useState } from 'react';
import axios from 'axios';

export default function CaseClientMessages({ request, onUpdated }) {
  const [text, setText] = useState('');
  const [sent, setSent] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [readIds,setReadIds]=useState([]);
  const messages = [...new Map([...sent, ...(request.clientMessages || [])].map(message => [message._id, message])).values()]
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  const incoming = messages.filter(message=>message.senderRole==='client' && !message.staffReadAt && !readIds.includes(message._id));
  async function markRead(){setBusy(true);setError('');const ids=incoming.slice(0,100).map(message=>message._id);try{const {data}=await axios.patch(`${import.meta.env.VITE_API_URL || ''}/api/requests/${request._id}/messages/read`,{messageIds:ids});setSent(data.clientMessages);setReadIds(previous=>[...previous,...ids]);onUpdated?.();}catch(failure){setError(failure.response?.data?.message || 'Could not mark messages as read.');}finally{setBusy(false);}}
  const referral = request.serviceName.trim().toUpperCase() === 'REFERRAL';
  async function send(event) {
    event.preventDefault();setBusy(true);setError('');setNotice('');
    try {
      const { data } = await axios.post(`${import.meta.env.VITE_API_URL || ''}/api/requests/${request._id}/messages`, { text: text.trim() });
      setSent(data.clientMessages);setText('');
      setNotice(data.emailNotificationSent ? 'Message sent to the client account and email.' : 'Message sent to the client account. The email could not be sent.');
      onUpdated?.();
    } catch (failure) { setError(failure.response?.data?.message || 'Could not send the message. Please try again.'); }
    finally { setBusy(false); }
  }
  return <section className="case-client-messages" aria-labelledby={`case-messages-${request._id}`}>
    <h3 id={`case-messages-${request._id}`}>Messages</h3>
    {referral && <p>Messages go to the referrer’s client account. The person being referred is not notified.</p>}
    <p className="case-message-recipient">Recipient: <strong>{referral ? request.referrerName : request.studentName}</strong></p>
    {incoming.length>0 && <p><span className="client-message-unread">{incoming.length} unread</span> <button type="button" className="client-text-button" disabled={busy} onClick={markRead}>Mark client messages as read</button></p>}
    {messages.length > 0 && <ol className="case-message-list">{messages.map(message => <li key={message._id} className={message.senderRole==='client'?'conversation-client':''}>
      <div className="case-message-meta"><strong>{message.author}{message.senderRole==='client'?' · Client':''}</strong><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' })}</time></div>
      <p className="case-message-text">{message.text}</p><span className="case-message-meta">{message.senderRole==='client' ? (message.staffReadAt || readIds.includes(message._id) ? 'Read by staff' : 'New client message') : message.readAt ? 'Read by client' : 'Not yet read'}</span>
    </li>)}</ol>}
    <form onSubmit={send}>
      <label htmlFor={`case-message-text-${request._id}`}>Message to client</label>
      <textarea id={`case-message-text-${request._id}`} required maxLength={5000} value={text} disabled={busy} onChange={event => setText(event.target.value)} placeholder="Write instructions or a follow-up for the client…" />
      {error && <p role="alert" className="client-action-error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <button className="case-message-send" type="submit" disabled={busy || !text.trim()}>{busy ? 'Sending…' : 'Send message to client'}</button>
    </form>
  </section>;
}
