const test = require('node:test');
const assert = require('node:assert/strict');

test('removed questions retain their definitions and keys without changing saved answers or reusing numbers', async () => {
  const { archiveRemovedFields } = await import('../../shared/archiveServiceFields.mjs');
  const { stableFields } = await import('../../shared/serviceFieldKeys.mjs');
  const existing = [{ name: 'field_1', label: 'How old are you?', type: 'number' }, { name: 'field_2', label: 'Purpose', type: 'text' }];
  const answers = { field_1: '21', field_2: 'Employment' };
  const current = stableFields([existing[1]], { existing, nextFieldNumber: 3 });
  assert.deepEqual(current.fields.map(field => field.name), ['field_2']);
  const archived = archiveRemovedFields(existing, current.fields);
  assert.deepEqual(archived, [existing[0]]);
  assert.equal(archived.find(field => field.name === 'field_1').label, 'How old are you?');
  assert.deepEqual(answers, { field_1: '21', field_2: 'Employment' });
  const next = stableFields([...current.fields, { label: 'New question' }], { existing: current.fields, nextFieldNumber: current.nextFieldNumber });
  assert.deepEqual(next.fields.map(field => field.name), ['field_2', 'field_3']);
  assert.deepEqual(archiveRemovedFields(current.fields, next.fields, archived), archived);
});
