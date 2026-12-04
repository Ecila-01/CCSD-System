async function normalizeAccountData(services, requests, clients) {
  const { cleanServiceFields, isClientProfileField } = await import('../../shared/serviceProfileFields.mjs');
  const { stableFields } = await import('../../shared/serviceFieldKeys.mjs');
  const definitions = new Map();
  const normalizedServices = services.map(service => {
    const remaining = cleanServiceFields(service.fields || [], service.name);
    const stable = stableFields(remaining, { nextFieldNumber: service.nextFieldNumber || 1, existing: service.fields });
    const keys = new Map(remaining.map((field, index) => [field.name, stable.fields[index]]));
    for (const field of service.archivedFields || []) keys.set(field.name, field);
    definitions.set(String(service._id), { original: service, keys, fields: stable.fields });
    return { ...service, ...stable };
  });
  const accounts = new Map(clients.map(client => [String(client._id), client]));
  const normalizedRequests = requests.map(request => {
    const definition = definitions.get(String(request.serviceId));
    if (!definition) throw Error('A request references a missing service. No records were changed.');
    const client = accounts.get(String(request.submittedByClientId));
    if (!client) throw Error('A request has no valid submitting client account. Resolve its ownership before cleanup.');
    const data = {};
    for (const [key, value] of Object.entries(request.requestData || {})) {
      const field = definition.keys.get(key);
      if (field) { if (field.type !== 'info') data[field.name] = value; continue; }
      const original = definition.original.fields.find(f => f.name === key);
      if (original?.type === 'info' || isClientProfileField(original || { name: key }, definition.original.name)) continue;
      throw Error('A request contains an unmapped service answer. Cleanup stopped to preserve it.');
    }
    const result = { ...request, requestData: data };
    for (const key of ['clientId', 'subjectClientId', 'studentName', 'studentEmail', 'studentIdNumber', 'referrerName', 'referrerEmail', 'submitterEmailNormalized']) delete result[key];
    const name = [client.firstName, client.middleName, client.lastName].filter(Boolean).join(' ');
    result.submissionFingerprint = require('./submissionGuard').fingerprint({ ...result, studentName: /^referral$/i.test(request.serviceName) ? require('./formValidation').fullName(definition.fields, data, 'student') : name, studentIdNumber: /^referral$/i.test(request.serviceName) ? data[definition.fields.find(f => f.purpose === 'studentId')?.name] || '' : client.idNumber }, definition.fields, client.email);
    return result;
  });
  return { services: normalizedServices, requests: normalizedRequests };
}
module.exports = { normalizeAccountData };
