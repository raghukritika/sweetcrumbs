const { Store } = require('express-session');

const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Minimal persistent session store backed by Node's built-in SQLite connection.
 */
class SQLiteSessionStore extends Store {
  constructor(db, options = {}) {
    super();
    this.db = db;
    this.cleanupIntervalMs = options.cleanupIntervalMs ?? 15 * 60 * 1000;

    this.getStmt = db.prepare('SELECT sess, expires FROM sessions WHERE sid = ?');
    this.setStmt = db.prepare(
      'INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?) ' +
      'ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires'
    );
    this.destroyStmt = db.prepare('DELETE FROM sessions WHERE sid = ?');
    this.touchStmt = db.prepare('UPDATE sessions SET expires = ? WHERE sid = ?');
    this.pruneStmt = db.prepare('DELETE FROM sessions WHERE expires <= ?');

    this.prune();
    if (this.cleanupIntervalMs > 0) {
      this.timer = setInterval(() => this.prune(), this.cleanupIntervalMs);
      this.timer.unref();
    }
  }

  _getExpires(sess) {
    if (sess?.cookie?.expires) {
      const ts = new Date(sess.cookie.expires).getTime();
      if (!Number.isNaN(ts)) return ts;
    }
    const maxAge = typeof sess?.cookie?.maxAge === 'number' ? sess.cookie.maxAge : DEFAULT_TTL_MS;
    return Date.now() + maxAge;
  }

  prune() {
    try {
      this.pruneStmt.run(Date.now());
    } catch {
      // Ignore prune failures if the database is closing during shutdown.
    }
  }

  stopCleanup() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  get(sid, cb) {
    try {
      const row = this.getStmt.get(sid);
      if (!row) return cb(null, null);
      if (row.expires <= Date.now()) {
        this.destroyStmt.run(sid);
        return cb(null, null);
      }
      cb(null, JSON.parse(row.sess));
    } catch (err) {
      cb(err);
    }
  }

  set(sid, sess, cb) {
    try {
      this.setStmt.run(sid, JSON.stringify(sess), this._getExpires(sess));
      cb && cb(null);
    } catch (err) {
      cb && cb(err);
    }
  }

  touch(sid, sess, cb) {
    try {
      this.touchStmt.run(this._getExpires(sess), sid);
      cb && cb(null);
    } catch (err) {
      cb && cb(err);
    }
  }

  destroy(sid, cb) {
    try {
      this.destroyStmt.run(sid);
      cb && cb(null);
    } catch (err) {
      cb && cb(err);
    }
  }
}

module.exports = SQLiteSessionStore;
