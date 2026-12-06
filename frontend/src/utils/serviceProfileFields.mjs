// One policy for the form maker, service API, and existing-service cleanup.
const profileNames = new Set([
  'email','emailaddress','studentemail','clientemail','referreremail',
  'name','fullname','studentname','clientname','referrername',
  'firstname','middlename','lastname','studentfirstname','studentmiddlename','studentlastname',
  'clientfirstname','clientmiddlename','clientlastname','referrerfirstname','referrermiddlename','referrerlastname',
  'department','school','schooldepartment','course','courseyear','courseprogram','program','yearlevel',
  'idnumber','studentidnumber','studentid','employeeid','employeeidnumber',
  'mobilenumber','contactnumber','phonenumber','dateofbirth','birthdate','birthday','dob',
]);
const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function isClientProfileField(field, serviceName = '') {
  if (!field || field.type === 'info') return false;
  if (String(serviceName).trim().toUpperCase() === 'REFERRAL' && /^(referredby|referrer(type|role)?|referringperson(type|role)?)$/.test(normalize(field.label)) ) return true;
  const name = normalize(field.name).replace(/\d+$/, '');
  const label = normalize(field.label);
  const linked = ['departments','courses'].includes(field.isSystemLinked);
  const profile = Boolean(field.namePart) || linked || profileNames.has(name) || profileNames.has(label) ||
    /^(first|middle|last|family|sur)name$/.test(label) || /^(student|employee)?idnumber/.test(label) ||
    /^emailaddress\((student|referrer)\)$/.test(String(field.label || '').toLowerCase().replace(/\s/g,''));
  if (!profile) return false;
  if (String(serviceName).trim().toUpperCase() !== 'REFERRAL') return true;

  // The submitter's registration cannot supply another person's identity.
  const text = `${field.name || ''} ${field.label || ''}`;
  const referrer = field.nameRole === 'referrer' || /referrer|referring|faculty/i.test(text);
  if (referrer) return true;
  const subject = field.nameRole === 'student' || /student|referred|referree|client to be referred/i.test(text);
  const subjectContext = linked || /department|school|course|program|year|idnumber|mobile|contact|phone|birth|dob/.test(name + label);
  return !(subject || subjectContext);
}

export function cleanServiceFields(fields = [], serviceName = '') {
  if (!Array.isArray(fields)) throw new Error('Service fields must be an array.');
  return fields.filter(field => !isClientProfileField(field, serviceName)).map(source => {
    const field = source.toObject ? source.toObject() : { ...source };
    if (String(serviceName).trim().toUpperCase() !== 'REFERRAL') return field;
    if (field.namePart && field.nameRole !== 'referrer') field.label = `${field.namePart[0].toUpperCase() + field.namePart.slice(1)} name (of person being referred)`;
    else field.label = String(field.label || '').replace(/\(of student\)/ig, '(of person being referred)');
    return field;
  });
}

export function withAppointmentFields(fields, requiresScheduling) {
  if (!requiresScheduling) return fields;
  const result = fields.map(field => ({ ...field }));
  const method = result.find(field => field.purpose === 'consultationMethod' || /^preferred consultation method$/i.test(String(field.label || '').trim()));
  if (!method) result.push({ purpose: 'consultationMethod', label: 'Preferred Consultation Method', type: 'select', required: true, options: ['Face-to-face', 'Google Meet', 'Zoom', 'Phone Call', 'Other'] });
  else { method.purpose = 'consultationMethod'; method.type = 'select'; method.required = true; }
  for (const [purpose, label, type] of [['appointmentDate', 'Preferred Date', 'date'], ['appointmentTime', 'Preferred Time', 'time']]) {
    const field = result.find(item => item.purpose === purpose || (item.type === type && (purpose === 'appointmentDate' ? /^(preferredDate|prefDate)$/i : /^(preferredTime|prefTime)$/i).test(item.name || '') && !/birth|dob/i.test(item.label || '')));
    if (!field) result.push({ purpose, label, type, required: true, options: [] });
    else { field.purpose = purpose; field.type = type; field.required = true; }
  }
  return result;
}
