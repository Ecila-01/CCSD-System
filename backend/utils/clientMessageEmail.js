const escapeHtml = value => String(value || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));

function clientMessageEmail(toEmail, message, author, frontendUrl) {
  return {
    to: toEmail,
    subject: 'UB CCSD - Message from your counselor',
    html: `<div style="font-family:sans-serif;max-width:600px;padding:24px;color:#333">
      <h2 style="color:#c00000">Message from CCSD</h2>
      <p><strong>${escapeHtml(author)}</strong></p>
      <div style="padding:16px;background:#f7f7f7;line-height:1.7;overflow-wrap:anywhere">${escapeHtml(message).replace(/\r?\n/g, '<br>')}</div>
      <p>You can also read this message in My Requests.</p>
      <p><a href="${escapeHtml(frontendUrl)}/client-account">Open my client account</a></p>
      <p>This is an automated email. Please do not reply to this email.</p></div>`,
  };
}
module.exports = { clientMessageEmail };
