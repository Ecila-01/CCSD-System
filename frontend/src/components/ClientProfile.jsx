import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MdOutlineEdit, MdOutlineLock } from 'react-icons/md';
import { clientApi, saveClientSession } from '../utils/clientSession';

const typeLabel=type=>type==='alumni_outsider'?'Alumni / Outsider':type==='employee'?'Employee':'Student';
export default function ClientProfile({ client, onSaved }) {
  const [editing,setEditing]=useState(false),[draft,setDraft]=useState(client),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [departments,setDepartments]=useState([]);
  const navigate=useNavigate();
  useEffect(()=>{const controller=new AbortController();fetch(`${import.meta.env.VITE_API_URL || ''}/api/departments`,{signal:controller.signal}).then(response=>response.ok?response.json():[]).then(data=>{if(Array.isArray(data))setDepartments(data);}).catch(()=>{});return()=>controller.abort();},[]);
  const employee=client.clientType==='employee',student=client.clientType==='student';
  const initials=(client.middleName?.match(/[\p{L}\p{M}]+/gu) || []).map(word=>Array.from(word)[0].toLocaleUpperCase()+'.').join('');
  const department=departments.find(item=>item.name===draft.department);
  const personal=[['firstName','First name'],['middleName','Middle name'],['lastName','Last name'],['dateOfBirth','Date of birth'],['mobileNumber','Mobile number']];
  const academic=[...(!employee?[['idNumber','Student ID number']]:[]),['department',employee?'Department / Office':'School / Department'],...(!employee?[['course','Course / Program']]:[]),...(student?[['yearLevel','Year level']]:[]),...(!student&&!employee?[['organization','School / Organization']]:[])];
  const update=event=>setDraft(previous=>({...previous,[event.target.name]:event.target.value,...(event.target.name==='department'?{course:''}:{})}));
  const renderField=([name,label])=>{
    const optional=name==='middleName' || (!student && ['idNumber','department','course','organization'].includes(name) && !employee);
    const readOnly=name==='idNumber' && student;
    return <label key={name} htmlFor={`profile-${name}`}>{label}{optional && <span className="client-profile-optional"> (optional)</span>}
      <input id={`profile-${name}`} name={name} type={name==='dateOfBirth'?'date':name==='mobileNumber'?'tel':'text'} value={draft[name] || ''} onChange={update} required={!optional && !readOnly} readOnly={readOnly}
        maxLength={{mobileNumber:30,department:120,course:150,organization:150,idNumber:60,yearLevel:50}[name] || 100} max={name==='dateOfBirth'?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila'}).format(new Date()):undefined}
        list={name==='department'?'profile-departments':name==='course'?'profile-courses':name==='yearLevel'?'profile-years':undefined} />
    </label>;
  };
  async function save(event) {
    event.preventDefault();setBusy(true);setError('');setNotice('');
    try {
      const keys=[...personal,...academic].map(([key])=>key).filter(key=>key!=='idNumber' || !student);
      const saved=await clientApi('me',Object.fromEntries(keys.map(key=>[key,draft[key] || ''])),{authenticated:true,method:'PATCH'});
      onSaved(saved);saveClientSession(localStorage.getItem('clientToken'),saved);setDraft(saved);setEditing(false);setNotice('Your details have been updated.');
    } catch(failure) {if(failure.status===401)navigate('/',{replace:true});else setError(failure.message);}
    finally{setBusy(false);}
  }
  return <section className="client-profile" aria-labelledby="client-profile-heading"><div className="client-section-heading"><div><h2 id="client-profile-heading">My profile</h2><p>Your details for CCSD services.</p></div>{!editing && <button type="button" className="client-secondary-button" onClick={()=>{setDraft(client);setError('');setNotice('');setEditing(true);}}><MdOutlineEdit aria-hidden="true" /> Edit details</button>}</div>
    <div className="client-profile-identity"><div><span className="client-profile-avatar" aria-hidden="true">{client.firstName?.[0]}{client.lastName?.[0]}</span><div><h3>{client.lastName}, {client.firstName}{initials?` ${initials}`:''}</h3><p>{typeLabel(client.clientType)}</p></div></div><p><MdOutlineLock aria-hidden="true" /> {client.email}</p></div>
    {notice && <p className="client-profile-success" role="status">{notice}</p>}
    {editing ? <form className="client-profile-form" onSubmit={save}><fieldset disabled={busy}><legend>Personal information</legend><div>{personal.map(renderField)}</div></fieldset><fieldset disabled={busy}><legend>{employee?'Employment information':student?'Academic profile':'Background information (for alumni only)'}</legend><div>{academic.map(renderField)}</div></fieldset>
      <datalist id="profile-departments">{departments.map(item=><option key={item._id} value={item.name}>{item.fullName || item.name}</option>)}</datalist><datalist id="profile-courses">{(department?.courses || []).map(course=><option key={course} value={course} />)}</datalist><datalist id="profile-years">{['1st Year','2nd Year','3rd Year','4th Year','5th Year','6th Year','Graduate Studies'].map(year=><option key={year} value={year} />)}</datalist>
      {error && <p role="alert" className="client-action-error">{error}</p>}<div className="client-profile-save"><button type="button" className="client-secondary-button" disabled={busy} onClick={()=>{setEditing(false);setError('');}}>Cancel</button><button type="submit" className="client-primary-button" disabled={busy}>{busy?'Saving…':'Save changes'}</button></div>
    </form> : <div className="client-profile-sections">{[['Personal information',personal], [employee?'Employment information':student?'Academic profile':'Background information (for alumni only)',academic]].map(([title,fields])=><section key={title}><h3>{title}</h3><dl>{fields.map(([key,label])=><div key={key}><dt>{label}</dt><dd>{client[key] || 'Not provided'}</dd></div>)}</dl></section>)}</div>}
  </section>;
}
