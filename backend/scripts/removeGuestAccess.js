const path = require('node:path');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const { MongoClient, BSON: { EJSON } } = require('mongodb');
require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });

async function main() {
  const connection = new MongoClient(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  let session;
  const apply = process.argv.includes('--apply');
  try {
    await connection.connect();
    const db = connection.db(), collection = db.collection('servicerequests');
    session = connection.startSession();
    await session.withTransaction(async () => {
      const records = await collection.find({ guestToken: { $exists: true } }, { session }).toArray();
      console.log(JSON.stringify({ apply, requestTokensToRemove: records.length }));
      if (!apply || !records.length) return;
      const directory = path.resolve(__dirname, '../../_local/account-data-backups');
      await fs.mkdir(directory, { recursive: true });
      const backup = path.join(directory, `guest-removal-${Date.now()}-${crypto.randomUUID()}.json`);
      await fs.writeFile(backup, EJSON.stringify({ database: db.databaseName, servicerequests: records }, null, 2), { flag: 'wx', mode: 0o600 });
      await collection.updateMany({ guestToken: { $exists: true } }, { $unset: { guestToken: '' } }, { session });
      console.log(`Original records backed up to ${backup}`);
    });
    if (apply) {
      for (const index of await collection.listIndexes().toArray()) if (Object.hasOwn(index.key, 'guestToken')) await collection.dropIndex(index.name);
      console.log('Guest tokens and their indexes removed.');
    }
  } finally {
    if (session) await session.endSession();
    await connection.close();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
