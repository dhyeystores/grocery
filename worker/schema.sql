CREATE TABLE IF NOT EXISTS products (
  product_id TEXT PRIMARY KEY,
  group_id TEXT,
  merchant_id TEXT,
  product_name TEXT NOT NULL,
  brand TEXT,
  variant TEXT,
  price REAL,
  mrp REAL,
  inventory INTEGER,
  is_sold_out INTEGER DEFAULT 0,
  rating REAL,
  rating_count TEXT,
  offer TEXT,
  description TEXT,
  l0_cat TEXT,
  l1_cat TEXT,
  category_slug TEXT,
  images_json TEXT,
  categories_json TEXT,
  attributes_json TEXT,
  product_url TEXT,
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand);
CREATE INDEX IF NOT EXISTS idx_products_cat ON products(l0_cat, l1_cat);
CREATE INDEX IF NOT EXISTS idx_products_price ON products(price);

CREATE VIRTUAL TABLE IF NOT EXISTS products_fts USING fts5(
  product_id UNINDEXED,
  product_name,
  brand,
  description
);

CREATE TABLE IF NOT EXISTS stores (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  area TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  upi_id TEXT NOT NULL,
  maps_url TEXT NOT NULL,
  lat REAL,
  lng REAL,
  pin TEXT DEFAULT '1234',
  supports_delivery INTEGER DEFAULT 1,
  supports_takeaway INTEGER DEFAULT 1,
  is_active INTEGER DEFAULT 1,
  product_ids_json TEXT DEFAULT '[]',
  updated_at TEXT DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO stores (slug, name, area, whatsapp, upi_id, maps_url, lat, lng, pin, supports_delivery, supports_takeaway, is_active, product_ids_json)
VALUES
  ('jay-mataji-provision-store', 'Jay Mataji Provision Store', 'Navrangpura, Ahmedabad', '918866697016', 'dhyeyp254@oksbi', 'https://maps.google.com/?q=23.0365,72.5611', 23.0365, 72.5611, '1234', 1, 1, 1, '[]'),
  ('shree-ganesh-kirana', 'Shree Ganesh Kirana & Mart', 'Satellite, Ahmedabad', '919876543210', 'ganeshmart@okicici', 'https://maps.google.com/?q=23.0258,72.5072', 23.0258, 72.5072, '1234', 1, 1, 1, '[]');

CREATE TABLE IF NOT EXISTS pin_attempts (
  attempt_key TEXT PRIMARY KEY,
  failures INTEGER DEFAULT 0,
  locked_until INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS curated_lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  product_ids_json TEXT DEFAULT '[]',
  created_at TEXT DEFAULT (datetime('now'))
);
