const jwt = require('jsonwebtoken');
const StaffAccount = require('../models/StaffAccount');

// Verify the JWT from the Authorization header and attach { id, role } to req.user.
async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ message: 'Authentication required' });
  }
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    const claims = decoded.user;
    if (!claims?.id || !['admin', 'counsellor'].includes(claims.role)) {
      return res.status(401).json({ message: 'Invalid token payload' });
    }
    const staff = await StaffAccount.findById(claims.id).select('role authVersion');
    if (!staff || !['admin', 'counsellor'].includes(staff.role) || (staff.authVersion || 0) !== (claims.version || 0))
      return res.status(401).json({ message: 'Invalid or expired token' });
    req.user = { id: String(staff._id), role: staff.role };
    return next();
  } catch (err) {
    if (!['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(err.name)) return next(err);
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

// Restrict a route to one or more roles. Use AFTER requireAuth.
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden: insufficient permissions' });
    }
    return next();
  };
}

module.exports = { requireAuth, requireRole };
