// This setup renames collections; it never copies, merges, or deletes accounts.
// The application must be stopped while the physical staff collection is renamed.
function compatibleEmailIndex(index) {
  const key = index.key || {};
  if (Object.keys(key).length !== 1 || key.email !== 1 || index.unique !== true) return false;
  // Both account schemas require a string email. These older partial indexes
  // therefore cover every valid account just like an unfiltered email index.
  const partial = index.partialFilterExpression;
  return !partial || JSON.stringify(partial) === JSON.stringify({ email: { $type: 'string' } }) ||
    JSON.stringify(partial) === JSON.stringify({ email: { $exists: true } });
}

async function ensureEmailIndex(collection) {
  const indexes = await collection.listIndexes().toArray();
  const existing = indexes.find(compatibleEmailIndex);
  if (existing) return { name: existing.name, reused: true };
  // An existing email_1 can have a different key/options. Never overwrite or
  // drop it; create the required unique index under an unused explicit name.
  const names = new Set(indexes.map(index => index.name));
  let name = 'ccsd_email_unique', suffix = 1;
  while (names.has(name)) name = `ccsd_email_unique_${suffix++}`;
  const created = await collection.createIndex({ email: 1 }, { name, unique: true });
  return { name: created, reused: false };
}

async function setupStep(stage, action) {
  try { return await action(); }
  catch (error) { error.setupStage = stage; throw error; }
}

async function setupAccountCollections(db, { apply = false } = {}) {
  const names = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name));
  const usersCount = names.has('users') ? await db.collection('users').countDocuments({}) : 0;
  const destinationCount = names.has('staff_accounts') ? await db.collection('staff_accounts').countDocuments({}) : 0;
  const bothExist = names.has('users') && names.has('staff_accounts');
  const conflict = bothExist && usersCount > 0 && destinationCount > 0;
  const source = names.has('users') && (!names.has('staff_accounts') || usersCount > 0) ? 'users' : names.has('staff_accounts') ? 'staff_accounts' : null;
  const staffCount = source === 'users' ? usersCount : destinationCount;
  const result = { staffSource: source, staffTarget: 'staff_accounts', staffCount,
    usersCount, destinationCount, conflict,
    renameRequired: source === 'users', clientCollection: 'client_accounts', applied: false };
  if (!apply) {
    const describe = async name => names.has(name) ? (await db.collection(name).listIndexes().toArray())
      .map(index => ({ name: index.name, key: index.key, unique: Boolean(index.unique), partial: Boolean(index.partialFilterExpression) })) : [];
    return { ...result, staffIndexes: source ? await describe(source) : [], clientIndexes: await describe('client_accounts') };
  }
  if (conflict) {
    throw new Error(`Both users (${usersCount} accounts) and staff_accounts (${destinationCount} accounts) contain records. Nothing was changed. Review the accounts before choosing a collection.`);
  }
  let archivedCollection;
  if (bothExist) {
    // Mongoose can auto-create the destination before the rename runs. Preserve
    // the empty collection under a new name instead of dropping or overwriting it.
    const emptyName = source === 'users' ? 'staff_accounts' : 'users';
    if (await db.collection(emptyName).countDocuments({}) !== 0) {
      throw new Error('Both users and staff_accounts changed during setup. Stop the backend and rerun; nothing was changed.');
    }
    archivedCollection = `${emptyName}_empty_${require('node:crypto').randomUUID().replaceAll('-', '')}`;
    await setupStep('archive-empty-collection', () => db.collection(emptyName).rename(archivedCollection, { dropTarget: false }));
  }
  if (source === 'users') await setupStep('rename-staff-collection', () => db.collection('users').rename('staff_accounts', { dropTarget: false }));
  else if (!source) await setupStep('create-staff-collection', () => db.createCollection('staff_accounts'));
  if (!names.has('client_accounts')) await setupStep('create-client-collection', () => db.createCollection('client_accounts'));
  const staffEmailIndex = await setupStep('staff-email-index', () => ensureEmailIndex(db.collection('staff_accounts')));
  const clientEmailIndex = await setupStep('client-email-index', () => ensureEmailIndex(db.collection('client_accounts')));
  return { ...result, archivedCollection, staffEmailIndex, clientEmailIndex, applied: true };
}
module.exports = { setupAccountCollections, ensureEmailIndex };
