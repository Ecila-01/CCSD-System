// backend/utils/mailer.js
const { google } = require('googleapis');
const MailComposer = require('nodemailer/lib/mail-composer');

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
const GMAIL_USER = process.env.GMAIL_USER;

// Escape user-supplied values before interpolating them into email HTML,
// so a crafted name/reason/etc. can't inject markup or links (phishing).
const esc = (v = '') => String(v)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

// --- OAuth2 Client Setup ---
const oauth2Client = new google.auth.OAuth2(
  process.env.OAUTH_CLIENT_ID,
  process.env.OAUTH_CLIENT_SECRET,
  'https://developers.google.com/oauthplayground'
);

oauth2Client.setCredentials({
  refresh_token: process.env.OAUTH_REFRESH_TOKEN,
});

const gmail = google.gmail({ version: 'v1', auth: oauth2Client });

// --- Core send function ---
const sendMail = async ({ to, subject, html, fromLabel = 'UB CCSD Team' }) => {
  const mail = new MailComposer({
    from: `"${fromLabel}" <${GMAIL_USER}>`,
    to,
    subject,
    html,
    textEncoding: 'base64',
  });

  const message = await mail.compile().build();
  const raw = Buffer.from(message)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  return gmail.users.messages.send({
    userId: 'me',
    requestBody: { raw },
  });
};

// --- Public mail functions ---

const sendRequestReceived = async (toEmail, serviceName, serviceInfo) => {
  const viewLink = `${FRONTEND_URL}/client-account`;

  const infoHtmlBlock = serviceInfo
    ? `
      <div style="background-color: #f8fafc; border-left: 4px solid #c00000; padding: 15px; margin: 20px 0;">
        <h4 style="margin: 0 0 8px 0; color: #1e293b;">Important Information regarding this service:</h4>
        <p style="margin: 0; color: #475569; font-size: 14px; white-space: pre-wrap;">${esc(serviceInfo)}</p>
      </div>
    `
    : '';

  return sendMail({
    to: toEmail,
    subject: `Request Received: ${serviceName}`,
    html: `
      <div style="font-family: sans-serif; max-width: 600px; border: 1px solid #eee; padding: 20px;">
        <h2 style="color: #c00000;">University of Baguio - CCSD</h2>
        <p>Hello,</p>
        <p>We have received your request for <strong>${esc(serviceName)}</strong>.</p>
        ${infoHtmlBlock}
        <p>You can track the status of your request by signing in to your client account:</p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${viewLink}" style="background-color: #c00000; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">
            View My Request
          </a>
        </div>
        <p style="font-size: 11px; color: #999;">This is an automated message. Please do not reply.</p>
      </div>
    `,
  });
};

const sendCounselorNotification = async (counselorEmail, studentName, department, serviceName) => {
  return sendMail({
    to: counselorEmail,
    subject: `New Request: ${department} - ${studentName}`,
    fromLabel: 'UB CCSD System',
    html: `
      <div style="font-family: sans-serif; border: 1px solid #eee; padding: 20px;">
        <h2 style="color: #c00000;">New Service Request</h2>
        <p>A student from your assigned department (<strong>${esc(department)}</strong>) has submitted a request.</p>
        <hr/>
        <p><strong>Student:</strong> ${esc(studentName)}</p>
        <p><strong>Service:</strong> ${esc(serviceName)}</p>
        <br/>
        <p>Please log in to the Admin Dashboard to review the details.</p>
      </div>
    `,
  });
};

const sendStatusUpdateToStudent = async (toEmail, serviceName, newStatus) => {
  const viewLink = `${FRONTEND_URL}/client-account`;

  return sendMail({
    to: toEmail,
    subject: `Update on your ${serviceName} Request`,
    html: `
      <div style="font-family: sans-serif; border: 1px solid #eee; padding: 20px; max-width: 600px;">
        <h2 style="color: #c00000;">Status Update</h2>
        <p>Hello,</p>
        <p>Your request for <strong>${esc(serviceName)}</strong> has been updated to: <span style="font-weight: bold; color: #2563eb;">${esc(String(newStatus).toUpperCase())}</span>.</p>
        <p>You can view the full details and track further updates by signing in to your client account:</p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${viewLink}" style="background-color: #c00000; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">
            View Request Status
          </a>
        </div>
        <p style="font-size: 11px; color: #999;">If the button above doesn't work, copy and paste this link: <br/> ${viewLink}</p>
      </div>
    `,
  });
};

const sendStatusUpdateToReferrer = async (toEmail, studentName, newStatus) => {
  const viewLink = `${FRONTEND_URL}/client-account`;

  return sendMail({
    to: toEmail,
    subject: `Update: Referral for ${studentName}`,
    html: `
      <div style="font-family: sans-serif; border: 1px solid #eee; padding: 20px; max-width: 600px;">
        <h2 style="color: #c00000;">Referral Status Update</h2>
        <p>Hello,</p>
        <p>Regarding your referral for <strong>${esc(studentName)}</strong>: the case status has been updated to <span style="font-weight: bold; color: #2563eb;">${esc(String(newStatus).toUpperCase())}</span>.</p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${viewLink}" style="background-color: #c00000; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">
            Track Case Progress
          </a>
        </div>
        <p style="color: #666; font-size: 12px; border-top: 1px solid #eee; padding-top: 10px;">
          Note: For confidentiality reasons, the student has NOT been notified of this specific status change via email.
        </p>
      </div>
    `,
  });
};

const sendCancellationNotification = async (counselorEmail, studentName, serviceName, reason) => {
  return sendMail({
    to: counselorEmail,
    subject: `Appointment Cancelled: ${studentName} — ${serviceName}`,
    fromLabel: 'UB CCSD System',
    html: `
      <div style="font-family: sans-serif; border: 1px solid #eee; padding: 20px; max-width: 600px;">
        <h2 style="color: #c00000;">Appointment Cancelled</h2>
        <p>The following appointment has been cancelled by the client:</p>
        <hr/>
        <p><strong>Student:</strong> ${esc(studentName)}</p>
        <p><strong>Service:</strong> ${esc(serviceName)}</p>
        ${reason ? `<p><strong>Reason:</strong> ${esc(reason)}</p>` : ''}
        <br/>
        <p>Please log in to the dashboard to review and take action.</p>
      </div>
    `,
  });
};

const sendAppointmentReminder = async (toEmail, studentName, serviceName, appointmentDate, timeSlot) => {
  return sendMail({
    to: toEmail,
    subject: `Reminder: Your ${serviceName} appointment is in 1 hour`,
    html: `
      <div style="font-family: sans-serif; border: 1px solid #eee; padding: 20px; max-width: 600px;">
        <h2 style="color: #c00000;">Appointment Reminder</h2>
        <p>Hello${studentName ? ' ' + esc(studentName) : ''},</p>
        <p>This is a reminder that your <strong>${esc(serviceName)}</strong> appointment is scheduled <strong>in about 1 hour</strong>.</p>
        <div style="background-color: #f8fafc; border-left: 4px solid #c00000; padding: 15px; margin: 20px 0;">
          <p style="margin: 0;"><strong>Date:</strong> ${esc(appointmentDate)}</p>
          <p style="margin: 6px 0 0 0;"><strong>Time:</strong> ${esc(timeSlot)}</p>
        </div>
        <p>Please make sure you are ready or contact CCSD if you need to reschedule.</p>
        <p style="font-size: 11px; color: #999;">This is an automated reminder. Please do not reply.</p>
      </div>
    `,
  });
};

const sendRescheduleRequestToStudent = async (toEmail, serviceName) => {
  const viewLink = `${FRONTEND_URL}/client-account`;
  return sendMail({
    to: toEmail,
    subject: `Action Required: Please reschedule your ${serviceName} appointment`,
    html: `
      <div style="font-family: sans-serif; border: 1px solid #eee; padding: 20px; max-width: 600px;">
        <h2 style="color: #c00000;">Reschedule Requested</h2>
        <p>Hello,</p>
        <p>Your counsellor has requested that you propose a new date and time for your <strong>${esc(serviceName)}</strong> appointment.</p>
        <p>Please use the link below to submit your preferred schedule at your earliest convenience:</p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${viewLink}" style="background-color: #c00000; color: white; padding: 12px 25px; text-decoration: none; border-radius: 5px; font-weight: bold;">
            Reschedule My Appointment
          </a>
        </div>
        <p style="font-size: 11px; color: #999;">If the button above does not work, copy and paste this link: <br/> ${viewLink}</p>
      </div>
    `,
  });
};

const sendRescheduleNotificationToCounselor = async (counselorEmail, studentName, serviceName, newDate, newTime) => {
  return sendMail({
    to: counselorEmail,
    subject: `Reschedule Request: ${studentName} — ${serviceName}`,
    fromLabel: 'UB CCSD System',
    html: `
      <div style="font-family: sans-serif; border: 1px solid #eee; padding: 20px; max-width: 600px;">
        <h2 style="color: #c00000;">Appointment Rescheduled by Student</h2>
        <p>The following student has submitted a new preferred schedule:</p>
        <hr/>
        <p><strong>Student:</strong> ${esc(studentName)}</p>
        <p><strong>Service:</strong> ${esc(serviceName)}</p>
        <p><strong>New Date:</strong> ${esc(newDate)}</p>
        <p><strong>New Time:</strong> ${esc(newTime)}</p>
        <br/>
        <p>The request has been returned to <strong>Pending</strong>. Please log in to the dashboard to confirm or adjust the new schedule.</p>
      </div>
    `,
  });
};

const sendPasswordResetOtp = async (toEmail, otp) => {
  return sendMail({
    to: toEmail,
    subject: `UB CCSD - Password Reset OTP`,
    html: `
      <div style="font-family: sans-serif; border: 1px solid #eee; padding: 30px; max-width: 600px; text-align: center; margin: 0 auto;">
        <h2 style="color: #c00000; margin-bottom: 10px;">Password Reset Request</h2>
        <p style="color: #475569; font-size: 15px;">You requested to reset your password for the UB CCSD Admin Portal.</p>
        <p style="margin-top: 30px; color: #1e293b;">Your One-Time Password (OTP) is:</p>
        <div style="font-size: 36px; font-weight: 900; letter-spacing: 8px; color: #1e293b; margin: 10px 0 20px 0; padding: 15px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; display: inline-block;">
          ${esc(otp)}
        </div>
        <p style="color: #dc2626; font-weight: bold; font-size: 13px;">This code will expire in 10 minutes.</p>
        <div style="font-size: 11px; color: #94a3b8; margin-top: 40px; border-top: 1px solid #f1f5f9; padding-top: 20px;">
          If you did not request a password reset, please ignore this email. Your account remains secure.
        </div>
      </div>
    `,
  });
};

const sendClientOtp = async (toEmail, otp, purpose) => {
  const registration = purpose === 'registration';
  return sendMail({
    to: toEmail,
    subject: registration ? 'UB CCSD - Verify your email' : 'UB CCSD - Reset your password',
    html: `<div style="font-family:sans-serif;max-width:520px;padding:28px;color:#1e293b">
      <h2 style="color:#c00000">${registration ? 'Verify your email' : 'Reset your password'}</h2>
      <p>${registration ? 'Use this code to verify your CCSD client account.' : 'Use this code to reset your CCSD client account password.'}</p>
      <p style="font-size:32px;letter-spacing:6px;font-weight:bold">${esc(otp)}</p>
      <p>This code expires in 10 minutes. Do not share it with anyone.</p>
      <p>If you did not make this request, you can ignore this email.</p></div>`,
  });
};

const sendClientMessageNotice = async (toEmail, message, author) => sendMail(require('./clientMessageEmail').clientMessageEmail(toEmail, message, author, FRONTEND_URL));
const sendFollowUpNotice = async (toEmail, serviceName, date, time, confirmed) => sendMail({
  to: toEmail,
  subject: confirmed ? 'UB CCSD - Follow-up scheduled' : 'UB CCSD - Follow-up request received',
  html: `<div style="font-family:sans-serif;max-width:600px;padding:24px;color:#333"><h2 style="color:#c00000">${confirmed ? 'Follow-up scheduled' : 'Follow-up request received'}</h2>
    <p>${confirmed ? 'Your next session has been scheduled.' : 'Your proposed follow-up is pending staff review.'}</p>
    <p>${esc(serviceName)}<br>${esc(date)} at ${esc(time)} (Philippine time)</p>
    <p><a href="${FRONTEND_URL}/client-account">View My Requests</a></p></div>`,
});

module.exports = {
  sendFollowUpNotice,
  sendClientMessageNotice,
  sendClientOtp,
  sendRequestReceived,
  sendCounselorNotification,
  sendStatusUpdateToStudent,
  sendStatusUpdateToReferrer,
  sendPasswordResetOtp,
  sendCancellationNotification,
  sendAppointmentReminder,
  sendRescheduleNotificationToCounselor,
  sendRescheduleRequestToStudent,
};
