ALTER TABLE stores ADD COLUMN product_quantities_json TEXT DEFAULT '{}';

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

INSERT OR IGNORE INTO curated_lists (id, name, description, product_ids_json)
VALUES
  ('daily-essentials', 'Daily Kitchen Essentials', 'Core staples every kirana shop needs', '["100633","common-atta-5kg","common-oil-1l","common-dal-1kg","common-salt-1kg"]'),
  ('tea-snacks', 'Tea Time & Snacks', 'Fast-moving biscuits, tea & noodles', '["101188","common-maggi-280g","common-tea-250g","common-biscuit-800g"]');
