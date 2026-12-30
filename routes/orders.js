const router = require('express').Router();
const db = require('../db/database');

router.use(require('../middleware/requireLogin'));

// Load order items for a list of orders in a single query (avoids N+1).
function attachOrderItems(orders) {
  if (!orders.length) return [];
  const placeholders = orders.map(() => '?').join(', ');
  const rows = db
    .prepare(`SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`)
    .all(...orders.map(o => o.id));
  const byOrder = new Map();
  for (const row of rows) {
    if (!byOrder.has(row.order_id)) byOrder.set(row.order_id, []);
    byOrder.get(row.order_id).push(row);
  }
  return orders.map(o => ({ ...o, items: byOrder.get(o.id) || [] }));
}

router.get('/', (req, res) => {
  const orders = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC')
    .all(req.session.userId);
  res.json(attachOrderItems(orders));
});

router.post('/', (req, res) => {
  const address = String(req.body?.address || '').trim();
  const cart = Array.isArray(req.body?.items) ? req.body.items : [];
  if (address.length < 10 || !cart.length) {
    return res.status(400).json({ error: 'Check your cart and enter your full address.' });
  }

  // Merge duplicate productId entries so the 1..50 cap cannot be bypassed.
  const merged = new Map();
  for (const item of cart) {
    const productId = item?.productId;
    const qty = item?.quantity;
    if (!Number.isInteger(productId) || productId < 1 || !Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({ error: 'Check your cart and enter valid quantities.' });
    }
    const nextQty = (merged.get(productId) || 0) + qty;
    if (nextQty > 50) {
      return res.status(400).json({ error: 'Maximum quantity is 50 per item.' });
    }
    merged.set(productId, nextQty);
  }

  // Prices and availability always come from the database, never from the browser.
  const find = db.prepare('SELECT id, name, price_paise, available FROM products WHERE id = ?');
  const lines = [];
  for (const [productId, qty] of merged.entries()) {
    const product = find.get(productId);
    if (!product || !product.available) {
      return res.status(400).json({ error: 'One or more items in your cart are no longer available.' });
    }
    lines.push({ product, qty });
  }

  const total = lines.reduce((sum, l) => sum + l.product.price_paise * l.qty, 0);
  db.exec('BEGIN'); // save the whole order or nothing
  try {
    const id = db
      .prepare('INSERT INTO orders (user_id, delivery_address, total_paise) VALUES (?, ?, ?)')
      .run(req.session.userId, address, total).lastInsertRowid;
    const add = db.prepare(
      'INSERT INTO order_items (order_id, product_id, name, price_paise, quantity) VALUES (?, ?, ?, ?, ?)'
    );
    lines.forEach(l => add.run(id, l.product.id, l.product.name, l.product.price_paise, l.qty));
    db.exec('COMMIT');
    res.status(201).json({ id: Number(id), total_paise: total });
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Order was not saved. Try again.' });
  }
});

router.post('/:id/cancel', (req, res) => {
  const orderId = Number(req.params.id);
  if (!Number.isInteger(orderId) || orderId < 1) {
    return res.status(400).json({ error: 'Invalid order ID.' });
  }
  const order = db
    .prepare('SELECT id, status FROM orders WHERE id = ? AND user_id = ?')
    .get(orderId, req.session.userId);
  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }
  if (order.status !== 'placed') {
    return res.status(400).json({ error: 'Only orders with status "placed" can be cancelled.' });
  }
  db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(orderId);
  res.json({ id: orderId, status: 'cancelled' });
});

module.exports = router;
