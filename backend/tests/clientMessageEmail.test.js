const test = require('node:test');
const assert = require('node:assert/strict');
const { clientMessageEmail } = require('../utils/clientMessageEmail');

test('client message email includes the message and author, safely escapes markup, and links to authenticated accounts', () => {
  const result = clientMessageEmail('client@example.test', 'Please visit CCSD.\n<script>alert("test")</script> & follow up.', 'Counselor <One>', 'https://ccsd.example.test');
  assert.equal(result.to, 'client@example.test');
  assert.ok(result.html.includes('Please visit CCSD.<br>'));
  assert.ok(result.html.includes('&lt;script&gt;alert(&quot;test&quot;)&lt;/script&gt; &amp; follow up.'));
  assert.ok(result.html.includes('Counselor &lt;One&gt;'));
  assert.ok(!result.html.includes('<script>'));
  assert.ok(result.html.includes('https://ccsd.example.test/client-account'));
  assert.ok(!result.html.includes('view-request'));
});
