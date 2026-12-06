import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MdVisibility, MdVisibilityOff } from 'react-icons/md';
import { clientEmailError, clientPasswordError, clientNameError, clientMobileError, normalizeClientEmail, studentIdFromEmail } from '../utils/clientAuthValidation.mjs';
import { clientApi, saveClientSession } from '../utils/clientSession';

const emptyProfile = { clientType: 'student', firstName: '', middleName: '', lastName: '', dateOfBirth: '', department: '', course: '', yearLevel: '', idNumber: '', mobileNumber: '', organization: '' };
const titles = { login: 'Client login', register: 'Create your client account', verify: 'Verify your email', forgot: 'Forgot your password?', reset: 'Reset your password' };

function PasswordInput({ id, label, value, onChange, autoComplete = 'new-password', hint }) {
  const [visible, setVisible] = useState(false);
  return <div className="inputGroup"><label htmlFor={id}>{label}</label><div className="client-password-input">
    <input id={id} type={visible ? 'text' : 'password'} value={value} onChange={onChange} autoComplete={autoComplete} required minLength={8} aria-describedby={hint ? `${id}-hint` : undefined} />
    <button type="button" aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <MdVisibilityOff size={20}/> : <MdVisibility size={20}/>}</button>
  </div>{hint && <p className="client-field-hint" id={`${id}-hint`}>{hint}</p>}</div>;
}

export default function ClientLoginPanel({ onClose, onSignedIn, onRegisterChange, onRegistrationFlowChange, onBusyChange }) {
  const [view, setView] = useState('login');
  const [profile, setProfile] = useState(emptyProfile);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [unverified, setUnverified] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [departments, setDepartments] = useState([]);
  const [departmentError, setDepartmentError] = useState(false);
  const [otherDepartment, setOtherDepartment] = useState(false);
  const [otherCourse, setOtherCourse] = useState(false);
  const pending = useRef(null);
  const heading = useRef(null);
  const navigate = useNavigate();
  const isRegister = view === 'register';
  useEffect(() => { onRegisterChange(isRegister); }, [isRegister, onRegisterChange]);
  const registrationFlow = isRegister || view === 'verify';
  useEffect(() => { onRegistrationFlowChange(registrationFlow); }, [registrationFlow, onRegistrationFlowChange]);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const content = heading.current?.closest('.modalContent');
    if (content) content.scrollTop = 0;
  }, [view]);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!remaining) return;
    const timer = setTimeout(() => setRemaining(value => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);
  useEffect(() => {
    if (!isRegister) return;
    const controller = new AbortController();
    fetch(`${import.meta.env.VITE_API_URL || ''}/api/departments`, { signal: controller.signal })
      .then(response => { if (!response.ok) throw Error(); return response.json(); })
      .then(data => { if (!Array.isArray(data)) throw Error(); setDepartments(data);setDepartmentError(false); })
      .catch(() => { if (!controller.signal.aborted) setDepartmentError(true); });
    return () => controller.abort();
  }, [isRegister]);

  function changeView(next, notice = '') {
    setError('');setMessage(notice);setPassword('');setConfirmPassword('');setOtp('');setUnverified(false);setView(next);
  }
  async function run(action) {
    if (pending.current) return;
    const controller = new AbortController();pending.current = controller;
    const timeout = setTimeout(() => controller.abort('timeout'), 20000);
    setBusy(true);onBusyChange(true);setError('');setMessage('');
    try { await action(controller.signal); }
    catch (failure) {
      if (!controller.signal.aborted) { setError(failure.message || 'We could not connect. Please try again.');setUnverified(failure.code === 'EMAIL_UNVERIFIED'); }
      else if (controller.signal.reason === 'timeout') setError('The request timed out. Please check your connection and try again.');
    } finally {
      clearTimeout(timeout);pending.current = null;
      if (!controller.signal.aborted || controller.signal.reason === 'timeout') { setBusy(false);onBusyChange(false); }
    }
  }
  const update = event => setProfile(value => ({ ...value, [event.target.name]: event.target.value }));
  async function submit(event) {
    event.preventDefault();
    const normalized = normalizeClientEmail(email);
    if (isRegister) {
      const validationError = clientNameError(profile.firstName, 'First name') || clientNameError(profile.middleName, 'Middle name', true) ||
        clientNameError(profile.lastName, 'Last name') || clientEmailError(normalized, profile.clientType) ||
        clientMobileError(profile.mobileNumber) || clientPasswordError(password, confirmPassword);
      if (validationError) { setError(validationError);return; }
      return run(async signal => {
        const result = await clientApi('register', { ...profile, idNumber: profile.clientType==='student'?studentIdFromEmail(normalized):profile.idNumber, email: normalized, password, confirmPassword }, { signal });
        if (signal.aborted) return;
        setEmail(normalized);setRemaining(result.retryAfter || 60);changeView('verify', result.message);
      });
    }
    if (view === 'login') return run(async signal => {
      const result = await clientApi('login', { email: normalized, password }, { signal });
      if (signal.aborted) return;
      saveClientSession(result.token, result.client);onClose();
      if (onSignedIn) onSignedIn(result.client);else navigate('/client-account');
    });
    if (view === 'verify') return run(async signal => {
      const result = await clientApi('verify-email', { email: normalized, otp }, { signal });
      if (!signal.aborted) changeView('login', result.message);
    });
    if (view === 'forgot') return run(async signal => {
      const result = await clientApi('forgot-password', { email: normalized }, { signal });
      if (!signal.aborted) { setEmail(normalized);setRemaining(result.retryAfter || 60);changeView('reset', result.message); }
    });
    const validationError = clientPasswordError(password, confirmPassword);
    if (validationError) { setError(validationError);return; }
    return run(async signal => {
      const result = await clientApi('reset-password', { email: normalized, otp, newPassword: password, confirmPassword }, { signal });
      if (!signal.aborted) changeView('login', result.message);
    });
  }
  function resend(purpose) {
    run(async signal => {
      const result = await clientApi(purpose === 'verify' ? 'resend-verification' : 'forgot-password', { email: normalizeClientEmail(email) }, { signal });
      if (!signal.aborted) { setOtp('');setRemaining(result.retryAfter || 60);setMessage(result.message);if (purpose === 'verify') {setView('verify');setUnverified(false);} }
    });
  }
  const department = departments.find(item => item.name === profile.department);
  const courses = department?.courses || [];
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
  const emailHint = profile.clientType === 'student' ? 'Use your student ID, such as 20193357@s.ubaguio.edu.' : profile.clientType === 'employee' ? 'Use your @e.ubaguio.edu email.' : 'Use an email address you can access.';
  const emailInput = <div className="inputGroup"><label htmlFor="client-email">Email address</label><input id="client-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={event => {setEmail(event.target.value);setUnverified(false);}} aria-describedby={isRegister ? 'client-email-hint' : undefined}/>{isRegister && <p id="client-email-hint" className="client-field-hint">{emailHint}</p>}</div>;
  const otpInput = <div className="inputGroup"><label htmlFor="client-otp">Six-digit code</label><input id="client-otp" className="client-otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, ''))}/><p className="client-field-hint">Sent to {email}. The code expires in 10 minutes.</p></div>;
  const actionLabel = { login: 'Sign in', register: 'Create account', verify: 'Verify email', forgot: 'Send reset code', reset: 'Reset password' }[view];
  return <div className="client-login-panel">
    <div className="modalHeader"><h2 ref={heading} tabIndex={-1} id="account-access-title">{titles[view]}</h2>{!['login','register'].includes(view) && <p>{view === 'verify' ? 'Verify your email before signing in.' : 'Recover access to your client account.'}</p>}</div>
    {error && <p className="client-auth-error" role="alert">{error}</p>}
    {message && <p className="client-auth-message" role="status">{message}</p>}
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="client-auth-fields">
        {isRegister ? <>
          <fieldset className="client-type"><legend>Client type</legend><div>{['student','employee','alumni_outsider'].map(type => <label key={type}><input type="radio" name="clientType" value={type} checked={profile.clientType === type} onChange={event => {update(event);setProfile(value=>({...value,department:'',course:'',yearLevel:'',idNumber:'',organization:''}));setOtherCourse(false);setOtherDepartment(false);}}/>{type === 'student' ? 'Student' : type === 'employee' ? 'Employee' : 'Alumni / Outsider'}</label>)}</div></fieldset>
          <fieldset className="client-profile-group"><legend>Basic information</legend><div className="client-profile-grid">
            <div className="inputGroup"><label htmlFor="client-firstName">First name</label><input id="client-firstName" name="firstName" autoComplete="given-name" required maxLength={100} value={profile.firstName} onChange={update}/></div>
            <div className="inputGroup"><label htmlFor="client-middleName">Middle name <span>(optional)</span></label><input id="client-middleName" name="middleName" autoComplete="additional-name" maxLength={100} value={profile.middleName} onChange={update}/></div>
            <div className="inputGroup"><label htmlFor="client-lastName">Last name</label><input id="client-lastName" name="lastName" autoComplete="family-name" required maxLength={100} value={profile.lastName} onChange={update}/></div>
            <div className="inputGroup"><label htmlFor="client-dateOfBirth">Date of birth</label><input id="client-dateOfBirth" type="date" name="dateOfBirth" autoComplete="bday" required max={today} value={profile.dateOfBirth} onChange={update}/></div>
            {emailInput}
            {profile.clientType !== 'employee' && <div className="inputGroup"><label htmlFor="client-idNumber">Student ID number {profile.clientType==='alumni_outsider' && <span>(optional)</span>}</label><input id="client-idNumber" name="idNumber" readOnly={profile.clientType==='student'} maxLength={60} value={profile.clientType==='student'?studentIdFromEmail(email):profile.idNumber} onChange={update}/></div>}
            <div className="inputGroup"><label htmlFor="client-mobileNumber">Mobile number</label><input id="client-mobileNumber" name="mobileNumber" type="tel" autoComplete="tel" required value={profile.mobileNumber} onChange={update}/></div>
          </div></fieldset>
          <fieldset className="client-profile-group"><legend>{profile.clientType === 'employee' ? 'Work information' : profile.clientType === 'alumni_outsider' ? 'Background information (for alumni only)' : 'Academic profile'}</legend><div className="client-profile-grid">
            <div className="inputGroup"><label htmlFor="client-department">{profile.clientType === 'employee' ? 'Department / Office' : 'School / Department'} {profile.clientType === 'alumni_outsider' && <span>(optional)</span>}</label>
              {departmentError ? <input id="client-department" name="department" required={profile.clientType !== 'alumni_outsider'} maxLength={120} value={profile.department} onChange={update}/> : <select id="client-department" required={profile.clientType !== 'alumni_outsider'} value={otherDepartment ? 'Other' : profile.department} onChange={event=>{const other=event.target.value==='Other';setOtherDepartment(other);setProfile(value=>({...value,department:other?'':event.target.value,course:''}));setOtherCourse(false);}}><option value="">Select a department</option>{departments.map(item=><option key={item._id} value={item.name}>{item.fullName || item.name}</option>)}<option value="Other">Other</option></select>}
              {otherDepartment && !departmentError && <input className="client-other" aria-label="Specify department or office" name="department" placeholder="Department or office" required={profile.clientType !== 'alumni_outsider'} maxLength={120} value={profile.department} onChange={update}/>}
              {departmentError && <p className="client-field-hint">The department list is unavailable. Enter your department.</p>}
            </div>
            {profile.clientType !== 'employee' && <div className="inputGroup"><label htmlFor="client-course">Course / Program {profile.clientType === 'alumni_outsider' && <span>(optional)</span>}</label>{courses.length && !otherDepartment ? <><select id="client-course" value={otherCourse?'Other':profile.course} required={profile.clientType === 'student'} onChange={event=>{const other=event.target.value==='Other';setOtherCourse(other);setProfile(value=>({...value,course:other?'':event.target.value}));}}><option value="">Select a course</option>{courses.map(course=><option key={course}>{course}</option>)}<option value="Other">Other</option></select>{otherCourse && <input className="client-other" aria-label="Specify course or program" name="course" required={profile.clientType === 'student'} maxLength={150} value={profile.course} onChange={update}/>}</> : <input id="client-course" name="course" required={profile.clientType === 'student'} maxLength={150} value={profile.course} onChange={update}/>}</div>}
            {profile.clientType === 'alumni_outsider' && <div className="inputGroup"><label htmlFor="client-organization">School / Organization <span>(optional)</span></label><input id="client-organization" name="organization" maxLength={150} value={profile.organization} onChange={update}/></div>}
            {profile.clientType === 'student' && <div className="inputGroup"><label htmlFor="client-yearLevel">Year level</label><select id="client-yearLevel" name="yearLevel" required value={profile.yearLevel} onChange={update}><option value="">Select your year</option>{['1st Year','2nd Year','3rd Year','4th Year','5th Year','6th Year','Graduate Studies'].map(year=><option key={year}>{year}</option>)}</select></div>}
          </div></fieldset>
          <fieldset className="client-profile-group"><legend>Password</legend><div className="client-profile-grid"><PasswordInput id="client-password" label="Password" value={password} onChange={event=>setPassword(event.target.value)} hint="At least 8 characters."/><PasswordInput id="client-confirm-password" label="Confirm password" value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)}/></div></fieldset>
        </> : <>
          {['login','forgot'].includes(view) && emailInput}
          {['verify','reset'].includes(view) && otpInput}
          {['login','reset'].includes(view) && <PasswordInput id="client-password" label={view==='reset'?'New password':'Password'} value={password} onChange={event=>setPassword(event.target.value)} autoComplete={view==='login'?'current-password':'new-password'} hint={view==='reset'?'At least 8 characters.':undefined}/>}
          {view==='reset' && <PasswordInput id="client-confirm-password" label="Confirm password" value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)}/>}
        </>}
        {view==='login' && <div className="forgotPassword"><button type="button" className="client-text-button" onClick={()=>changeView('forgot')}>Forgot password?</button></div>}
        <button type="submit" className="loginSubmitBtn">{busy ? 'Please wait…' : actionLabel}</button>
      </fieldset>
    </form>
    {view==='login' && <p className="client-auth-footer">Don’t have an account? <button type="button" className="client-text-button" disabled={busy} onClick={()=>changeView('register')}>Register account</button></p>}
    {unverified && <p className="client-auth-footer"><button type="button" className="client-text-button" disabled={busy} onClick={()=>resend('verify')}>Send verification code</button></p>}
    {['verify','reset'].includes(view) && <p className="client-auth-footer"><button type="button" className="client-text-button" disabled={busy || remaining>0} onClick={()=>resend(view)}>{remaining ? `Resend code in ${remaining}s` : 'Resend code'}</button></p>}
    {view!=='login' && <p className="client-auth-footer"><button type="button" className="client-text-button" disabled={busy} onClick={()=>changeView('login')}>Back to sign in</button></p>}
  </div>;
}
