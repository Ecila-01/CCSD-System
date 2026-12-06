const test = require('node:test');
const assert = require('node:assert/strict');

test('appointment setting adds required questions once and reuses legacy date and time fields', async () => {
  const { withAppointmentFields } = await import('../utils/serviceProfileFields.mjs');
  const legacy = [{ name: 'preferredDate', label: 'Preferred Date', type: 'date' }, { name: 'preferredTime', label: 'Preferred Time', type: 'time' }];
  const fields = withAppointmentFields(legacy, true);
  assert.equal(fields.length, 3);
  assert.deepEqual(fields.map(field => field.purpose), ['appointmentDate', 'appointmentTime', 'consultationMethod']);
  assert.ok(fields.every(field => field.required));
  assert.equal(withAppointmentFields(fields, true).length, 3);
  assert.deepEqual(legacy, [{ name: 'preferredDate', label: 'Preferred Date', type: 'date' }, { name: 'preferredTime', label: 'Preferred Time', type: 'time' }]);
});

test('profile cleanup removes all three quick-add groups and birth dates while preserving scheduling and custom answers', async () => {
  const { cleanServiceFields } = await import('../utils/serviceProfileFields.mjs');
  const profile = [
    { name: 'email', label: 'Email Address', type: 'email' },
    { name: 'studentFirstName', namePart: 'first', type: 'text' },
    { name: 'studentMiddleName', namePart: 'middle', type: 'text' },
    { name: 'studentLastName', namePart: 'last', type: 'text' },
    { name: 'department', label: 'School / Department', isSystemLinked: 'departments', type: 'select' },
    { name: 'courseYear', label: 'Course / Program', isSystemLinked: 'courses', type: 'select' },
    { name: 'yearLevel', label: 'Year Level', type: 'select' },
    { name: 'idNumber', label: 'ID Number', type: 'text' },
    { name: 'mobileNumber', label: 'Mobile Number', type: 'text' },
    { name: 'dateOfBirth', label: 'Date of Birth', type: 'date' },
    { name: 'preferredDate', label: 'Date of Birth', type: 'date' },
  ];
  const retained = [{ name: 'preferredDate', label: 'Preferred Date', type: 'date' },
    { name: 'preferredTime', label: 'Preferred Time', type: 'time' },
    { name: 'reason', label: 'Reason for request', type: 'textarea' },
    { name: 'instructions', type: 'info', content: 'Bring your university ID.' }];
  assert.deepEqual(cleanServiceFields([...profile, ...retained], 'Good Moral Certificate'), retained);
  assert.deepEqual(cleanServiceFields(retained, 'Good Moral Certificate'), retained);
});

test('referral subject details remain separate from the referring client profile', async () => {
  const { cleanServiceFields } = await import('../utils/serviceProfileFields.mjs');
  const subject = [{ name: 'studentFirstName', namePart: 'first', nameRole: 'student', type: 'text' },
    { name: 'studentEmail', label: 'Email Address (Student)', type: 'email' },
    { name: 'department', label: 'School / Department', type: 'select', isSystemLinked: 'departments' },
    { name: 'idNumber', label: 'ID Number (of Student)', type: 'text' },
    { name: 'reason', label: 'Reason for referral', type: 'textarea' }];
  const referrer = [{ name: 'referrerFirstName', namePart: 'first', nameRole: 'referrer', type: 'text' },
    { name: 'email', label: 'Email Address (Referrer)', type: 'email' }];
  const result = cleanServiceFields([...referrer, ...subject, { name: 'field_20', label: 'Referred by:', type: 'select' }], 'Referral');
  assert.deepEqual(result.map(field => field.name), subject.map(field => field.name));
  assert.equal(result[0].label, 'First name (of person being referred)');
  assert.equal(result[3].label, 'ID Number (of person being referred)');
  assert.deepEqual(cleanServiceFields(result, 'Referral'), result);
});
