// Names identify answers permanently; labels are editable presentation text.
export function fieldPurpose(field) {
  if (field.purpose) return field.purpose;
  const name = String(field.name || '').toLowerCase();
  if (field.isSystemLinked === 'departments' || name === 'department') return 'department';
  if (field.isSystemLinked === 'courses' || ['courseyear', 'course'].includes(name)) return 'course';
  if (name === 'yearlevel') return 'yearLevel';
  if (field.type === 'date' && /^(preferredDate|prefDate)$/i.test(field.name || '') && !/birth|dob/i.test(field.label || '')) return 'appointmentDate';
  if (field.type === 'time' && /^(preferredTime|prefTime)$/i.test(field.name || '')) return 'appointmentTime';
  if (/^(student)?idnumber$/i.test(field.name || '')) return 'studentId';
  if (field.type === 'email') return 'email';
  return '';
}

export function stableFields(fields, { nextFieldNumber = 1, existing = [] } = {}) {
  const existingById = new Map(existing.filter(f => f._id).map(f => [String(f._id), f]));
  let next = Math.max(nextFieldNumber, 1, ...existing.concat(fields).map(f => /^field_\d+$/.test(f.name || '') ? Number(f.name.slice(6)) + 1 : 1));
  const used = new Set();
  const result = fields.map(source => {
    const field = source.toObject ? source.toObject() : { ...source };
    const previous = existingById.get(String(field._id));
    const name = previous?.name || field.name;
    if (/^field_[1-9]\d*$/.test(name || '') && Number(name.slice(6)) < nextFieldNumber && !existing.some(f => f.name === name)) {
      throw Error('A retired question identifier cannot be reused. Reload the service and add the question again.');
    }
    const permanent = /^field_[1-9]\d*$/.test(name || '') ? name : `field_${next++}`;
    if (used.has(permanent)) throw Error('Each form question must have a unique identifier.');
    used.add(permanent);
    return { ...field, name: permanent, purpose: Object.hasOwn(field, 'purpose') ? String(field.purpose || '') : previous?.purpose || fieldPurpose(field) };
  });
  for (const field of result) {
    if ((field.purpose === 'appointmentDate' && field.type !== 'date') || (field.purpose === 'appointmentTime' && field.type !== 'time')) throw Error('Appointment fields must use the matching date or time field type.');
    if (['appointmentDate', 'appointmentTime'].includes(field.purpose) && result.filter(f => f.purpose === field.purpose).length > 1) throw Error('Use only one appointment date and one appointment time field.');
    if (!field.dependsOnField && field.dependsOnLabel) field.dependsOnField = result.find(parent => parent.label === field.dependsOnLabel)?.name || '';
    if (field.dependsOnField) {
      const parent = result.find(parent => parent.name === field.dependsOnField);
      if (!parent) throw Error('A question depends on a removed question. Update the dependent question before saving.');
      field.dependsOnLabel = parent.label;
    }
  }
  return { fields: result, nextFieldNumber: next };
}
