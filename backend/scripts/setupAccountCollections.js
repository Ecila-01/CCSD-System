const path = require('node:path');
const dns = require('node:dns');
const { MongoClient } = require('mongodb');
const { setupAccountCollections } = require('../utils/setupAccountCollections');
require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });

async function main() {
  if (!process.env.MONGO_URI) throw Error('MONGO_URI is not configured.');
  if (process.env.MONGODB_DNS_SERVERS) dns.setServers(process.env.MONGODB_DNS_SERVERS.split(',').map(s => s.trim()).filter(Boolean));
  const connection = new MongoClient(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000, connectTimeoutMS: 10000 });
  // Atlas SRV DNS resolution can otherwise outlive the driver's selection timeout.
  const deadline = setTimeout(() => {
    console.error('Database connection timed out. Check network access and MongoDB DNS settings.');
    process.exit(1);
  }, 20000);
  try {
    await connection.connect();
    const result = await setupAccountCollections(connection.db(), { apply: process.argv.includes('--apply') });
    console.log(JSON.stringify(result, null, 2));
    if (!result.applied) console.log('Read-only check. Stop the backend, then rerun with --apply to rename and create the collections.');
  } finally { await connection.close(); clearTimeout(deadline); }
}
main().catch(error => {
  // Do not print connection strings or credential-bearing driver diagnostics.
  const safe = /Both users|MONGO_URI is not configured/.test(error.message) ? error.message :
    `Database setup failed at ${error.setupStage || 'connection-or-inspection'} (${error.code || error.name}). Earlier setup steps may have completed. No service requests were modified. Run without --apply to inspect the current collections and indexes.`;
  console.error(safe);
  process.exitCode = 1;
});
