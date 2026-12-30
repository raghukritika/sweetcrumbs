const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../db/database');

router.use(require('../middleware/requireLogin'));

function formatProfile(user) {
  const out = { name: user.name, email: user.email, address: user.address };
  if (user.role === 'admin') {
    out.manageUrl = 'admin.html';
  }
  return out;
}

router.get('/', (req, res) => {
  const user = db.prepare('SELECT name, email, address, role FROM users WHERE id = ?').get(req.session.userId);
  res.json(formatProfile(user));
});

router.put('/', (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const address = String(req.body?.address || '').trim();
    if (!name || !/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a name and a valid email.' });
    }
    db.prepare('UPDATE users SET name = ?, email = ?, address = ? WHERE id = ?')
      .run(name, email, address, req.session.userId);
    const updated = db.prepare('SELECT name, email, address, role FROM users WHERE id = ?').get(req.session.userId);
    const out = { name: updated.name };
    if (updated.role === 'admin') out.manageUrl = 'admin.html';
    res.json(out);
  } catch (err) {
    if (String(err?.message || '').includes('UNIQUE')) {
      return res.status(409).json({ error: 'That email belongs to another account.' });
    }
    next(err);
  }
});

router.put('/password', async (req, res, next) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (!currentPassword || newPassword.length < 8) {
      return res.status(400).json({ error: 'Enter your current password and a new password of 8+ characters.' });
    }
    const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.session.userId);
    if (!user || !(await bcrypt.compare(currentPassword, user.password_hash))) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    const hash = await bcrypt.hash(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, req.session.userId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
