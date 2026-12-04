const test = require('node:test');
const assert = require('node:assert/strict');
const { setupAccountCollections, ensureEmailIndex } = require('../utils/setupAccountCollections');

function database(collectionNames, records = {}) {
  const collections = new Map(collectionNames.map(name => [name, records[name] || (name === 'users' ? [{ _id: 'original-id', password: 'unchanged-hash' }] : [])]));
  const writes = [];
  const db = {
    listCollections: () => ({ toArray: async () => [...collections.keys()].map(name => ({ name })) }),
    collection: name => ({
      countDocuments: async () => collections.get(name).length,
      listIndexes: () => ({ toArray: async () => [{ name: '_id_', key: { _id: 1 } }] }),
      rename: async (target, options) => {
        assert.equal(options.dropTarget, false);
        assert.ok(!collections.has(target));
        writes.push('rename'); collections.set(target, collections.get(name)); collections.delete(name);
      },
      createIndex: async (key, options) => { writes.push('index'); return options.name; },
    }),
    createCollection: async name => { writes.push('create'); collections.set(name, []); },
  };
  return { db, collections, writes };
}

test('setup is read-only by default; apply preserves staff IDs/passwords and never touches requests', async () => {
  const { db, collections, writes } = database(['users', 'servicerequests']);
  const staff = collections.get('users'), requests = collections.get('servicerequests');
  assert.equal((await setupAccountCollections(db)).renameRequired, true);
  assert.equal(writes.length, 0);
  await setupAccountCollections(db, { apply: true });
  assert.equal(collections.get('staff_accounts'), staff);
  assert.equal(collections.get('servicerequests'), requests);
  assert.ok(collections.has('client_accounts'));
  assert.ok(!collections.has('users'));
  await setupAccountCollections(db, { apply: true });
  assert.equal(writes.filter(w => w === 'rename').length, 1);
});

test('setup refuses a conflicting destination without changing either collection', async () => {
  const { db, writes } = database(['users', 'staff_accounts'], { staff_accounts: [{ _id: 'another-account' }] });
  await assert.rejects(setupAccountCollections(db, { apply: true }), /Both users/);
  assert.equal(writes.length, 0);
});

test('an empty auto-created destination is archived before renaming the real staff collection', async () => {
  const { db, collections, writes } = database(['users', 'staff_accounts', 'servicerequests']);
  const accounts = collections.get('users'), emptyDestination = collections.get('staff_accounts');
  const plan = await setupAccountCollections(db);
  assert.equal(plan.usersCount, 1);assert.equal(plan.destinationCount, 0);assert.equal(plan.conflict, false);
  assert.equal(writes.length, 0);
  const result = await setupAccountCollections(db, { apply: true });
  assert.equal(collections.get('staff_accounts'), accounts);
  assert.equal(collections.get(result.archivedCollection), emptyDestination);
  assert.equal(collections.has('users'), false);
});

test('an empty legacy users collection does not replace existing staff accounts', async () => {
  const { db, collections } = database(['users', 'staff_accounts'], { users: [], staff_accounts: [{ _id: 'current-staff' }] });
  const accounts = collections.get('staff_accounts');
  const result = await setupAccountCollections(db, { apply: true });
  assert.equal(collections.get('staff_accounts'), accounts);
  assert.match(result.archivedCollection, /^users_empty_/);
  assert.equal(collections.has('users'), false);
});

test('existing unique email indexes are reused, including the old string-only partial index', async () => {
  for (const extras of [{}, { partialFilterExpression: { email: { $type: 'string' } } }]) {
    const result = await ensureEmailIndex({
      listIndexes: () => ({ toArray: async () => [{ name: 'existing_email', key: { email: 1 }, unique: true, ...extras }] }),
      createIndex: async () => { assert.fail('A compatible unique email index must be reused'); },
    });
    assert.deepEqual(result, { name: 'existing_email', reused: true });
  }
});

test('a conflicting index name is preserved and a unique unused name is selected', async () => {
  let created;
  const result = await ensureEmailIndex({
    listIndexes: () => ({ toArray: async () => [
      { name: 'email_1', key: { oldEmail: 1 } },
      { name: 'ccsd_email_unique', key: { email: 1 }, unique: true, partialFilterExpression: { active: true } },
    ] }),
    createIndex: async (key, options) => { created = { key, options }; return options.name; },
  });
  assert.deepEqual(created, { key: { email: 1 }, options: { unique: true, name: 'ccsd_email_unique_1' } });
  assert.equal(result.reused, false);
});

test('index failures identify the failed step and setup can be rerun after a completed rename', async () => {
  const { db, collections } = database(['users']);
  const originalCollection = db.collection;
  let fail = true;
  db.collection = name => {
    const collection = originalCollection(name);
    if (name === 'staff_accounts') collection.createIndex = async (key, options) => {
      if (fail) { const error = Error('index conflict'); error.code = 86; throw error; }
      return options.name;
    };
    return collection;
  };
  await assert.rejects(setupAccountCollections(db, { apply: true }), error => error.code === 86 && error.setupStage === 'staff-email-index');
  assert.equal(collections.has('users'), false);
  assert.equal(collections.get('staff_accounts')[0]._id, 'original-id');
  fail = false;
  assert.equal((await setupAccountCollections(db, { apply: true })).applied, true);
});
