const db = require('../db/database');

module.exports = (req, res, next) => {
  if (!req.session?.userId) {
    return res.status(401).json({ error: 'Please log in.' });
  }
  const user = db.prepare('SELECT id, role FROM users WHERE id = ?').get(req.session.userId);
  if (!user || user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden.' });
  }
  next();
};
