const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const fs = require('fs');

// Isolate test database & avoid console noise before requiring server.js
const tempDbPath = path.join(os.tmpdir(), `sweet-crumbs-test-${Date.now()}-${process.pid}.db`);
process.env.DB_PATH = tempDbPath;
process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-secret-for-automated-tests-only';
process.env.AUTH_RATE_LIMIT_MAX = '100';

const { app, db, sessionStore } = require('../server');

let server;
let baseUrl;

function extractCookie(res) {
  const header = res.headers.get('set-cookie');
  return header ? header.split(';')[0] : '';
}

async function req(urlPath, { method = 'GET', body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, cookie: extractCookie(res), headers: res.headers };
}

before(async () => {
  await new Promise(resolve => {
    server = app.listen(0, () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  sessionStore.stopCleanup();
  await new Promise(resolve => server.close(resolve));
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const file = tempDbPath + suffix;
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
});

describe('Sweet Crumbs API', () => {
  let userCookie = '';
  let adminCookie = '';
  let firstProduct;
  let placedOrderId;

  it('returns seeded products with database metadata', async () => {
    const res = await req('/api/products');
    assert.equal(res.status, 200);
    assert.equal(res.data.length, 16);
    firstProduct = res.data[0];

    const cheesecake = res.data.find(p => p.name === 'New York cheesecake');
    const redVelvet = res.data.find(p => p.name === 'Red velvet cake');
    assert.equal(cheesecake.tag, 'POPULAR');
    assert.equal(cheesecake.description, 'Creamy, dreamy and totally irresistible.');
    assert.equal(redVelvet.description, 'Velvety crumb with a creamy finish.');

    const assetsDir = path.join(__dirname, '..', 'public', 'assets');
    for (const product of res.data) {
      assert.match(product.image, /^\/assets\/.+\.jpg$/);
      const filePath = path.join(assetsDir, path.basename(product.image));
      assert.ok(fs.existsSync(filePath), `Missing image asset: ${filePath}`);
    }
  });

  it('sets security headers and returns JSON 404 for unknown API routes', async () => {
    const res = await req('/api/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.data.error, 'API endpoint not found.');
    assert.ok(res.headers.get('x-content-type-options'));
  });

  it('guards private routes with 401 when logged out', async () => {
    assert.equal((await req('/api/orders')).status, 401);
    assert.equal((await req('/api/profile')).status, 401);
    assert.equal((await req('/api/admin/orders')).status, 401);
  });

  it('signs up, prevents duplicates, logs out, and logs back in', async () => {
    const signup = await req('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Asha', email: 'asha@example.com', password: 'password123' }
    });
    assert.equal(signup.status, 200);
    assert.equal(signup.data.name, 'Asha');
    assert.equal(signup.data.manageUrl, undefined);
    assert.ok(signup.cookie.startsWith('sweetcrumbs.sid='));
    userCookie = signup.cookie;

    // Session is persisted in SQLite
    const sessionCount = db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n;
    assert.ok(sessionCount >= 1);

    const dup = await req('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Asha Again', email: 'asha@example.com', password: 'password123' }
    });
    assert.equal(dup.status, 409);

    const logout = await req('/api/auth/logout', { method: 'POST', cookie: userCookie });
    assert.equal(logout.status, 200);
    assert.equal((await req('/api/profile', { cookie: userCookie })).status, 401);

    const login = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'asha@example.com', password: 'password123' }
    });
    assert.equal(login.status, 200);
    userCookie = login.cookie;
  });

  it('updates profile and changes password', async () => {
    const update = await req('/api/profile', {
      method: 'PUT',
      cookie: userCookie,
      body: { name: 'Asha Rao', email: 'asha@example.com', address: '42 Bakery Lane, Pune 411001' }
    });
    assert.equal(update.status, 200);
    assert.equal(update.data.name, 'Asha Rao');

    const badPw = await req('/api/profile/password', {
      method: 'PUT',
      cookie: userCookie,
      body: { currentPassword: 'wrongpassword', newPassword: 'newpassword123' }
    });
    assert.equal(badPw.status, 401);

    const goodPw = await req('/api/profile/password', {
      method: 'PUT',
      cookie: userCookie,
      body: { currentPassword: 'password123', newPassword: 'newpassword123' }
    });
    assert.equal(goodPw.status, 200);

    const loginNew = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'asha@example.com', password: 'newpassword123' }
    });
    assert.equal(loginNew.status, 200);
    userCookie = loginNew.cookie;
  });

  it('recalculates prices server-side and merges duplicate product IDs', async () => {
    // Rejects duplicate entries exceeding 50 combined
    const overCap = await req('/api/orders', {
      method: 'POST',
      cookie: userCookie,
      body: {
        address: '42 Bakery Lane, Pune 411001',
        items: [
          { productId: firstProduct.id, quantity: 30 },
          { productId: firstProduct.id, quantity: 25 }
        ]
      }
    });
    assert.equal(overCap.status, 400);

    // Client attempts to spoof price_paise: 1 and splits same product across two rows
    const order = await req('/api/orders', {
      method: 'POST',
      cookie: userCookie,
      body: {
        address: '42 Bakery Lane, Pune 411001',
        items: [
          { productId: firstProduct.id, quantity: 1, price_paise: 1 },
          { productId: firstProduct.id, quantity: 2, price_paise: 1 }
        ]
      }
    });
    assert.equal(order.status, 201);
    assert.equal(order.data.total_paise, firstProduct.price_paise * 3);
    placedOrderId = order.data.id;

    const history = await req('/api/orders', { cookie: userCookie });
    assert.equal(history.status, 200);
    assert.equal(history.data.length, 1);
    assert.equal(history.data[0].items.length, 1);
    assert.equal(history.data[0].items[0].quantity, 3);
  });

  it('allows cancelling a placed order', async () => {
    const cancel = await req(`/api/orders/${placedOrderId}/cancel`, {
      method: 'POST',
      cookie: userCookie
    });
    assert.equal(cancel.status, 200);
    assert.equal(cancel.data.status, 'cancelled');

    // Cannot cancel twice
    const secondCancel = await req(`/api/orders/${placedOrderId}/cancel`, {
      method: 'POST',
      cookie: userCookie
    });
    assert.equal(secondCancel.status, 400);
  });

  it('enforces admin role and hides management UI assets from unauthorized visitors', async () => {
    const health = await req('/api/health');
    assert.equal(health.status, 200);
    assert.deepEqual(health.data, { ok: true });

    assert.equal((await req('/admin.html')).status, 404);
    assert.equal((await req('/%61dmin.html')).status, 404);
    assert.equal((await req('/js/admin.js')).status, 404);
    assert.equal((await req('/js/%61dmin.js')).status, 404);
    assert.equal((await req('/admin.html', { cookie: userCookie })).status, 404);
    assert.equal((await req('/%61dmin.html', { cookie: userCookie })).status, 404);
    assert.equal((await req('/js/admin.js', { cookie: userCookie })).status, 404);
    assert.equal((await req('/api/admin/orders', { cookie: userCookie })).status, 403);

    const signupAdmin = await req('/api/auth/signup', {
      method: 'POST',
      body: { name: 'Baker Admin', email: 'admin@example.com', password: 'adminpassword123' }
    });
    assert.equal(signupAdmin.status, 200);
    adminCookie = signupAdmin.cookie;

    db.prepare("UPDATE users SET role = 'admin' WHERE email = ?").run('admin@example.com');

    const adminPage = await req('/admin.html', { cookie: adminCookie });
    assert.equal(adminPage.status, 200);
    assert.equal(adminPage.headers.get('cache-control'), 'no-store');
    const adminJs = await req('/js/admin.js', { cookie: adminCookie });
    assert.equal(adminJs.status, 200);
    assert.equal(adminJs.headers.get('cache-control'), 'no-store');
    const meRes = await req('/api/auth/me', { cookie: adminCookie });
    assert.equal(meRes.data.manageUrl, 'admin.html');

    const orders = await req('/api/admin/orders', { cookie: adminCookie });
    assert.equal(orders.status, 200);
    assert.equal(orders.data.length, 1);

    const statusUpdate = await req(`/api/admin/orders/${placedOrderId}/status`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { status: 'baking' }
    });
    assert.equal(statusUpdate.status, 200);
    assert.equal(statusUpdate.data.status, 'baking');

    const createdProduct = await req('/api/admin/products', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        name: 'Mango mousse cup',
        price_paise: 15000,
        image: '🥭',
        category: 'Desserts',
        description: 'Silky tropical mango mousse.',
        tag: 'NEW'
      }
    });
    assert.equal(createdProduct.status, 201);
    const newId = createdProduct.data.id;

    // Hide product and verify public endpoint omits it
    const hidden = await req(`/api/admin/products/${newId}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { available: false }
    });
    assert.equal(hidden.status, 200);
    assert.equal(hidden.data.available, 0);

    const publicProducts = await req('/api/products');
    assert.ok(!publicProducts.data.some(p => p.id === newId));
  });
});
