const API_BASE = import.meta.env.VITE_API_URL || '';
export function saveClientSession(token, client) {
  localStorage.setItem('clientToken', token);
  localStorage.setItem('client', JSON.stringify(client));
  window.dispatchEvent(new Event('client-session-change'));
}
export function clearClientSession() {
  localStorage.removeItem('clientToken');
  localStorage.removeItem('client');
  window.dispatchEvent(new Event('client-session-change'));
}
export async function clientApi(action, body, { signal, authenticated = false, method } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (authenticated) headers.Authorization = `Bearer ${localStorage.getItem('clientToken') || ''}`;
  const response = await fetch(`${API_BASE}/api/client-auth/${action}`, {
    method: method || (body === undefined ? 'GET' : 'POST'), headers, signal,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (authenticated && response.status === 401) clearClientSession();
    const error = Error(data.message || 'The request could not be completed. Please try again.');
    error.code = data.code;error.status = response.status;
    throw error;
  }
  return data;
}
