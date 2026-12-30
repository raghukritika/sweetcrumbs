const router = require('express').Router();
const db = require('../db/database');

router.use(require('../middleware/requireLogin'));
router.use(require('../middleware/requireAdmin'));

const ALLOWED_STATUSES = ['placed', 'baking', 'out_for_delivery', 'delivered', 'cancelled'];

router.get('/orders', (req, res) => {
  const orders = db
    .prepare(
      'SELECT o.*, u.name AS customer_name, u.email AS customer_email ' +
      'FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.id DESC'
    )
    .all();
  if (!orders.length) return res.json([]);
  const placeholders = orders.map(() => '?').join(', ');
  const items = db
    .prepare(`SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`)
    .all(...orders.map(o => o.id));
  const byOrder = new Map();
  for (const item of items) {
    if (!byOrder.has(item.order_id)) byOrder.set(item.order_id, []);
    byOrder.get(item.order_id).push(item);
  }
  res.json(orders.map(o => ({ ...o, items: byOrder.get(o.id) || [] })));
});

router.patch('/orders/:id/status', (req, res) => {
  const orderId = Number(req.params.id);
  const status = String(req.body?.status || '').trim();
  if (!Number.isInteger(orderId) || orderId < 1 || !ALLOWED_STATUSES.includes(status)) {
    return res.status(400).json({ error: 'Invalid order ID or status.' });
  }
  const result = db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, orderId);
  if (!result.changes) return res.status(404).json({ error: 'Order not found.' });
  res.json({ id: orderId, status });
});

router.get('/products', (req, res) => {
  res.json(db.prepare('SELECT * FROM products ORDER BY id ASC').all());
});

router.post('/products', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const pricePaise = Number(req.body?.price_paise);
  const image = String(req.body?.image || '🧁').trim() || '🧁';
  const category = String(req.body?.category || 'Treats').trim() || 'Treats';
  const description = String(req.body?.description || 'A lovely little treat, freshly made for you.').trim();
  const tag = req.body?.tag ? String(req.body.tag).trim().toUpperCase() : null;
  if (!name || !Number.isInteger(pricePaise) || pricePaise < 0) {
    return res.status(400).json({ error: 'Enter a valid product name and non-negative price (in paise).' });
  }
  const r = db
    .prepare('INSERT INTO products (name, price_paise, image, category, description, tag, available) VALUES (?, ?, ?, ?, ?, ?, 1)')
    .run(name, pricePaise, image, category, description, tag);
  const created = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(r.lastInsertRowid));
  res.status(201).json(created);
});

router.patch('/products/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Invalid product ID.' });
  }
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
  const pricePaise = req.body?.price_paise !== undefined ? Number(req.body.price_paise) : existing.price_paise;
  const image = req.body?.image !== undefined ? String(req.body.image).trim() || '🧁' : existing.image;
  const category = req.body?.category !== undefined ? String(req.body.category).trim() || 'Treats' : existing.category;
  const description = req.body?.description !== undefined ? String(req.body.description).trim() : existing.description;
  const tag = req.body?.tag !== undefined ? (req.body.tag ? String(req.body.tag).trim().toUpperCase() : null) : existing.tag;
  const available = req.body?.available !== undefined ? (req.body.available ? 1 : 0) : existing.available;

  if (!name || !Number.isInteger(pricePaise) || pricePaise < 0) {
    return res.status(400).json({ error: 'Enter a valid product name and non-negative price (in paise).' });
  }

  db.prepare(
    'UPDATE products SET name = ?, price_paise = ?, image = ?, category = ?, description = ?, tag = ?, available = ? WHERE id = ?'
  ).run(name, pricePaise, image, category, description, tag, available, id);

  res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
});

module.exports = router;
