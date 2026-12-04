export const normalizeClientEmail = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
export const studentIdFromEmail = email => normalizeClientEmail(email).match(/^([^\s@]+)@s\.ubaguio\.edu$/)?.[1] || '';
export function clientEmailError(email, type) {
  const value = normalizeClientEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || value.length > 254) return 'Enter a valid email address.';
  if (!['student','employee','alumni_outsider'].includes(type)) return 'Choose student, employee, or alumni / outsider.';
  if (type === 'student' && !/^[^\s@]+@s\.ubaguio\.edu$/.test(value)) return 'Students must use their @s.ubaguio.edu email.';
  if (type === 'employee' && !/^[^\s@]+@e\.ubaguio\.edu$/.test(value)) return 'Employees must use their @e.ubaguio.edu email.';
  return '';
}
export function clientPasswordError(password, confirmation) {
  if (typeof password !== 'string' || password.length < 8) return 'Use a password with at least 8 characters.';
  if (new TextEncoder().encode(password).length > 72) return 'Use a shorter password (up to 72 UTF-8 bytes).';
  if (confirmation !== undefined && password !== confirmation) return 'Passwords do not match.';
  return '';
}
