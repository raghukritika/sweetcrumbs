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

const trustProxyEnv = process.env.TRUST_PROXY;
if (trustProxyEnv !== undefined && trustProxyEnv !== '') {
  const parsed = Number(trustProxyEnv);
  app.set('trust proxy', Number.isInteger(parsed) && parsed >= 0 ? parsed : trustProxyEnv);
} else if (isProd) {
  app.set('trust proxy', 1);
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      // Inline theme script in <head> prevents dark-mode flash before stylesheet paints.
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      mediaSrc: ["'self'", 'blob:'],
      workerSrc: ["'self'", 'blob:'],
      connectSrc: ["'self'"],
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

const rawAuthMax = Number(process.env.AUTH_RATE_LIMIT_MAX);
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number.isInteger(rawAuthMax) && rawAuthMax > 0 ? rawAuthMax : 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' }
});

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/signup', authLimiter);

// Serve management UI strictly from private/ (outside public/) so static hosts
// like Vercel and URL-encoding tricks cannot bypass role enforcement.
function hasElevatedSession(req) {
  if (!req.session?.userId) return false;
  const user = db.prepare('SELECT role FROM users WHERE id = ?').get(req.session.userId);
  return Boolean(user && user.role === 'admin');
}

const privateDir = path.join(__dirname, 'private');
app.get('/admin.html', (req, res) => {
  if (!hasElevatedSession(req)) return res.status(404).send('Not found');
  res.set('Cache-Control', 'no-store');
  return res.sendFile(path.join(privateDir, 'admin.html'));
});
app.get('/js/admin.js', (req, res) => {
  if (!hasElevatedSession(req)) return res.status(404).send('Not found');
  res.set('Cache-Control', 'no-store');
  return res.sendFile(path.join(privateDir, 'admin.js'));
});

app.use('/assets', express.static(path.join(__dirname, 'public', 'assets'), {
  maxAge: '1d',
  etag: true
}));
app.use(express.static(path.join(__dirname, 'public')));

// Health check for Railway / load balancers
app.get('/api/health', (req, res) => {
  try {
    db.prepare('SELECT 1').get();
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(503).json({ ok: false });
  }
});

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
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  const server = app.listen(port, host, () => console.log(`Open http://localhost:${port}`));

  const shutdown = () => {
    sessionStore.stopCleanup();
    const forceTimer = setTimeout(() => process.exit(1), 10000);
    forceTimer.unref();
    server.closeIdleConnections?.();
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
