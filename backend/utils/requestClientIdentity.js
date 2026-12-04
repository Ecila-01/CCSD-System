// Request submitters are established by authentication, never by posted names,
// email addresses, IDs, or account references. Referral subjects stay separate.
function applyClientIdentity(body, serviceName, client) {
  const name = [client.firstName, client.middleName, client.lastName].filter(Boolean).join(' ');
  body.requestData = { ...body.requestData };
  if (String(serviceName).trim().toUpperCase() === 'REFERRAL') {
    body.referrerName = name;
    body.referrerEmail = client.email;
  } else {
    body.studentName = name;
    body.studentEmail = client.email;
    body.studentIdNumber = client.idNumber || '';
    body.referrerName = '';
    body.referrerEmail = '';
  }
  return body;
}
module.exports = { applyClientIdentity };
