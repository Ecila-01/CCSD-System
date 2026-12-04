// Preview by default. Apply backs up originals before one atomic transaction.
const path = require('node:path');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const { MongoClient, BSON: { EJSON } } = require('mongodb');
const { normalizeAccountData } = require('../utils/normalizeAccountData');
require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });

async function main() {
  const connection = new MongoClient(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  const apply = process.argv.includes('--apply');
  let session;
  try {
    await connection.connect();
    session = connection.startSession();
    const db = connection.db();
    await session.withTransaction(async () => {
      const services = await db.collection('services').find({}, { session }).toArray();
      const requests = await db.collection('servicerequests').find({}, { session }).toArray();
      const clients = await db.collection('client_accounts').find({}, { session, projection: { password: 0, otpHash: 0, otpSalt: 0 } }).toArray();
      const result = await normalizeAccountData(services, requests, clients);
      const different = (before, after) => EJSON.stringify(before) !== EJSON.stringify(after);
      const serviceChanges = result.services.filter((row, i) => different(services[i], row));
      const requestChanges = result.requests.filter((row, i) => different(requests[i], row));
      console.log(JSON.stringify({ apply, servicesToUpdate: serviceChanges.length, requestsToUpdate: requestChanges.length,
        services: result.services.map(row => ({ name: row.name, keys: row.fields.map(f => f.name), nextFieldNumber: row.nextFieldNumber })) }, null, 2));
      if (!apply || !(serviceChanges.length + requestChanges.length)) return;
      const directory = path.resolve(__dirname, '../../_local/account-data-backups');
      await fs.mkdir(directory, { recursive: true });
      const backup = path.join(directory, `${Date.now()}-${crypto.randomUUID()}.json`);
      await fs.writeFile(backup, EJSON.stringify({ database: db.databaseName, services, servicerequests: requests }, null, 2), { flag: 'wx', mode: 0o600 });
      for (const row of serviceChanges) await db.collection('services').replaceOne({ _id: row._id }, row, { session });
      for (const row of requestChanges) await db.collection('servicerequests').replaceOne({ _id: row._id }, row, { session });
      console.log(`Original records backed up to ${backup}`);
    });
    if (apply) {
      const indexes = await db.collection('servicerequests').listIndexes().toArray();
      for (const index of indexes) if (Object.hasOwn(index.key, 'submitterEmailNormalized')) await db.collection('servicerequests').dropIndex(index.name);
    }
    console.log(apply ? 'Account data normalization completed.' : 'Preview only; use --apply to save.');
  } finally {
    if (session) await session.endSession();
    await connection.close();
  }
}
main().catch(error => { console.error(`Normalization failed: ${error.message}`); process.exitCode = 1; });
