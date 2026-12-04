const jwt = require('jsonwebtoken');
const ClientAccount = require('../models/ClientAccount');
function createRequireClient(Model = ClientAccount) {
  return async (req, res, next) => {
    try {
      const header = req.headers.authorization || '';
      if (!header.startsWith('Bearer ')) throw Error('No session');
      const payload = jwt.verify(header.slice(7), process.env.JWT_SECRET, { audience: 'ccsd-client', algorithms: ['HS256'] });
      if (payload.role !== 'client') throw Error('Not a client');
      const client = await Model.findById(payload.sub).select('+authVersion');
      if (!client || !client.active || !client.emailVerifiedAt || payload.version !== (client.authVersion || 0)) throw Error('Invalid session');
      req.client = client;
      return next();
    } catch { return res.status(401).json({ message: 'Your client session has expired. Please sign in again.' }); }
  };
}
module.exports = { createRequireClient, requireClient: createRequireClient() };
