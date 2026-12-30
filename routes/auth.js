const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../db/database');

function publicUser(user) {
  const out = { name: user.name };
  if (user.role === 'admin') {
    out.manageUrl = 'admin.html';
  }
  return out;
}

// Start a fresh session on login/signup (prevents session fixation)
function logIn(req, res, user) {
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: 'Could not log in. Try again.' });
    req.session.userId = user.id;
    res.json(publicUser(user));
  });
}

router.post('/signup', async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8) {
      return res.status(400).json({ error: 'Enter a name, a valid email and a password of 8+ characters.' });
    }
    const hash = await bcrypt.hash(password, 10);
    const result = db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)').run(name, email, hash);
    logIn(req, res, { id: Number(result.lastInsertRowid), name, role: 'customer' });
  } catch (err) {
    if (String(err?.message || '').includes('UNIQUE')) {
      return res.status(409).json({ error: 'That email is already registered. Log in instead.' });
    }
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const user = db.prepare('SELECT id, name, password_hash, role FROM users WHERE email = ?').get(email);
    if (!user || !(await bcrypt.compare(String(req.body?.password || ''), user.password_hash))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }
    logIn(req, res, user);
  } catch (err) {
    next(err);
  }
});

router.get('/me', (req, res) => {
  if (!req.session?.userId) return res.json(null);
  const user = db.prepare('SELECT name, role FROM users WHERE id = ?').get(req.session.userId);
  res.json(user ? publicUser(user) : null);
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('sweetcrumbs.sid', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production'
    });
    res.json({ ok: true });
  });
});

module.exports = router;
