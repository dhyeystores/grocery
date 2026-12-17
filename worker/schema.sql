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
