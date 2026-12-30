const router = require('express').Router();
const db = require('../db/database');

router.get('/', (req, res) => {
  const products = db
    .prepare('SELECT id, name, price_paise, image, category, description, tag FROM products WHERE available = 1 ORDER BY id ASC')
    .all();
  res.json(products);
});

module.exports = router;
