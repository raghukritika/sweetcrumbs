const { DatabaseSync } = require('node:sqlite'); // built into Node 24+
const fs = require('fs');
const path = require('path');

const dbPath = process.env.DB_PATH || path.join(__dirname, 'shop.db');
if (dbPath !== ':memory:') {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}
const db = new DatabaseSync(dbPath);

db.exec('PRAGMA foreign_keys = ON;');
if (dbPath !== ':memory:') {
  db.exec('PRAGMA journal_mode = WAL;');
}

// Safely upgrade older tables that were created before new columns existed.
function hasColumn(table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === column);
}

function tableExists(table) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
}

if (tableExists('users') && !hasColumn('users', 'role')) {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin'));");
}
if (tableExists('products')) {
  if (!hasColumn('products', 'category')) {
    db.exec("ALTER TABLE products ADD COLUMN category TEXT NOT NULL DEFAULT 'Treats';");
  }
  if (!hasColumn('products', 'description')) {
    db.exec("ALTER TABLE products ADD COLUMN description TEXT NOT NULL DEFAULT 'A lovely little treat, freshly made for you.';");
  }
  if (!hasColumn('products', 'tag')) {
    db.exec('ALTER TABLE products ADD COLUMN tag TEXT DEFAULT NULL;');
  }
  if (!hasColumn('products', 'available')) {
    db.exec('ALTER TABLE products ADD COLUMN available INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1));');
  }
}

db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

// Rich seed catalog using local high-resolution photography stored in public/assets/.
const seedProducts = [
  ['Chocolate truffle cake', 55000, '/assets/chocolate-truffle-cake.jpg', 'Cakes', 'A celebration-worthy slice of pure joy.', 'BESTSELLER'],
  ['Butter croissant', 9000, '/assets/butter-croissant.jpg', 'Pastries', 'Buttery, flaky layers baked golden.', null],
  ['Blueberry muffin', 11000, '/assets/blueberry-muffin.jpg', 'Cupcakes & Muffins', 'Soft, fluffy and bursting with flavour.', null],
  ['Choco chip cookies (6)', 18000, '/assets/choco-chip-cookies.jpg', 'Cookies', 'A little crunchy, a little chewy.', null],
  ['Sourdough loaf', 22000, '/assets/sourdough-loaf.jpg', 'Breads', 'Slow-made comfort in every slice.', null],
  ['Glazed doughnut', 8000, '/assets/glazed-doughnut.jpg', 'Pastries', 'A fluffy bite with a sweet finish.', null],
  ['Fudgy chocolate brownie', 14000, '/assets/chocolate-brownie.jpg', 'Brownies', 'Rich, fudgy and wonderfully chocolatey.', null],
  ['New York cheesecake', 32000, '/assets/new-york-cheesecake.jpg', 'Cakes', 'Creamy, dreamy and totally irresistible.', 'POPULAR'],
  ['Strawberry cream tart', 19000, '/assets/strawberry-cream-tart.jpg', 'Pastries', 'A crisp shell with a lovely filling.', null],
  ['Vanilla bean cupcake', 8500, '/assets/vanilla-bean-cupcake.jpg', 'Cupcakes & Muffins', 'A tiny cake with a big personality.', null],
  ['Cinnamon swirl roll', 12000, '/assets/cinnamon-swirl-roll.jpg', 'Pastries', 'Warm spice, soft swirls, sweet comfort.', null],
  ['French macarons (4)', 16000, '/assets/french-macarons.jpg', 'Cookies', 'Delicate, colourful little delights.', null],
  ['Banana walnut bread', 17500, '/assets/banana-walnut-bread.jpg', 'Breads', 'Moist, mellow and freshly baked.', null],
  ['Red velvet cake', 62000, '/assets/red-velvet-cake.jpg', 'Cakes', 'Velvety crumb with a creamy finish.', 'BESTSELLER'],
  ['Garlic herb bread', 15000, '/assets/garlic-herb-bread.jpg', 'Breads', 'Savoury, fragrant and oven-warm.', null],
  ['Classic tea cake slice', 9500, '/assets/classic-tea-cake-slice.jpg', 'Cakes', 'Your favourite cake, by the slice.', null]
];

const addIfMissing = db.prepare(
  'INSERT INTO products (name, price_paise, image, category, description, tag) ' +
  'SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM products WHERE name = ?)'
);
const backfillMetadata = db.prepare(
  "UPDATE products SET category = ?, description = ?, tag = ? " +
  "WHERE name = ? AND category = 'Treats'"
);
const upgradeEmojiToAsset = db.prepare(
  "UPDATE products SET image = ? WHERE name = ? AND (image IS NULL OR image NOT LIKE '/assets/%')"
);

for (const [name, price, image, category, description, tag] of seedProducts) {
  addIfMissing.run(name, price, image, category, description, tag, name);
  backfillMetadata.run(category, description, tag, name);
  upgradeEmojiToAsset.run(image, name);
}

module.exports = db;
