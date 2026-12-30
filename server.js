const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const path = require('path');
const crypto = require('crypto');

const db = require('./db/database');
const SQLiteSessionStore = require('./db/sessionStore');

const isProd = process.env.NODE_ENV === 'production';
if (isProd && !process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET must be set when NODE_ENV=production.');
}

const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.SESSION_SECRET && process.env.NODE_ENV !== 'test') {
  console.warn('Warning: SESSION_SECRET is not set. Using a temporary secret; restarts will log users out.');
}

const app = express();
const sessionStore = new SQLiteSessionStore(db);

if (isProd) {
  app.set('trust proxy', 1);
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      // Inline theme script in <head> prevents dark-mode flash before stylesheet paints.
      scriptSrc: ["'self'", "'unsafe-inline'", 'https://va.vercel-scripts.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      mediaSrc: ["'self'", 'blob:'],
      workerSrc: ["'self'", 'blob:'],
      connectSrc: ["'self'", 'https://vitals.vercel-insights.com'],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: isProd ? [] : null
    }
  }
}));

app.use(express.json({ limit: '100kb' }));

app.use(session({
  name: 'sweetcrumbs.sid',
  store: sessionStore,
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: 24 * 60 * 60 * 1000
  }
}));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' }
});

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/signup', authLimiter);

// Block unauthenticated or unauthorized access to management UI assets
function hasElevatedSession(req) {
  if (!req.session?.userId) return false;
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(req.session.userId);
  return Boolean(user && user.role === 'admin');
}

app.use((req, res, next) => {
  const p = req.path.toLowerCase();
  if ((p === '/admin.html' || p === '/js/admin.js') && !hasElevatedSession(req)) {
    return res.status(404).send('Not found');
  }
  next();
});

app.use('/assets', express.static(path.join(__dirname, 'public', 'assets'), {
  maxAge: '1d',
  etag: true
}));
app.use(express.static(path.join(__dirname, 'public')));

// API routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/products', require('./routes/products'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/profile', require('./routes/profile'));
app.use('/api/admin', require('./routes/admin'));

// JSON 404 for unknown API endpoints
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Global error handler (avoids leaking stack traces)
app.use((err, req, res, _next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }
  console.error(err);
  if (req.path.startsWith('/api/')) {
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
  res.status(500).send('Something went wrong. Please try again.');
});

function start() {
  const port = process.env.PORT || 3000;
  const server = app.listen(port, () => console.log(`Open http://localhost:${port}`));

  const shutdown = () => {
    sessionStore.stopCleanup();
    server.close(() => {
      try { db.close(); } catch { /* already closed */ }
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return server;
}

if (require.main === module) {
  start();
}

module.exports = { app, db, sessionStore, start };
