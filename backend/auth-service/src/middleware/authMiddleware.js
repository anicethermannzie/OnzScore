const { verifyToken } = require('../utils/jwt');

/**
 * Express middleware that validates the Authorization: Bearer <token> header.
 * On success, attaches the decoded payload to req.user.
 */
async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authorization header missing or malformed' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = verifyToken(token, 'access');
    const sessions = require('../models/sessionModel');
    if (!decoded.sid || !await sessions.active(decoded.sid)) {
      // A session pushed out by a third sign-in says so, so the app can explain it.
      const replaced = decoded.sid && await sessions.endReasonBySid(decoded.sid).catch(() => null) === 'replaced';
      return res.status(401).json(replaced
        ? { error: 'Your account was opened on another device.', code: 'session_replaced' }
        : { error: 'Session revoked or expired' });
    }
    req.user = decoded;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Access token has expired' });
    }
    return res.status(401).json({ error: 'Invalid access token' });
  }
}

module.exports = { authenticate };
