import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFormSections } from './formPages.js';

test('editor and client page breaks keep appointment date and time together', () => {
  const fields = [
    ...Array.from({ length: 9 }, (_, index) => ({ name: `question_${index}`, type: 'text' })),
    { name: 'date', type: 'date', purpose: 'appointmentDate' },
    { name: 'time', type: 'time', purpose: 'appointmentTime' },
    { name: 'instructions', type: 'info', content: 'Please arrive early.' },
    ...Array.from({ length: 8 }, (_, index) => ({ name: `extra_${index}`, type: 'text' })),
  ];
  const pages = computeFormSections(fields);
  assert.equal(pages.length, 3);
  assert.deepEqual(pages.map(page => page[0].name), ['question_0', 'date', 'extra_4']);
  assert.deepEqual(pages[1].slice(0, 2).map(field => field.name), ['date', 'time']);
});
