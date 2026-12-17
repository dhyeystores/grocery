import { Hono } from "hono";
import { cors } from "hono/cors";

const app = new Hono<{ Bindings: Env }>();

app.use("*", cors());

interface ProductRow {
  product_id: string;
  group_id: string | null;
  merchant_id: string | null;
  product_name: string;
  brand: string | null;
  variant: string | null;
  price: number | null;
  mrp: number | null;
  inventory: number | null;
  is_sold_out: number;
  rating: number | null;
  rating_count: string | null;
  offer: string | null;
  description: string | null;
  l0_cat: string | null;
  l1_cat: string | null;
  category_slug: string | null;
  images_json: string | null;
  categories_json: string | null;
  attributes_json: string | null;
  product_url: string | null;
  updated_at: string | null;
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function serializeProduct(row: ProductRow, includeDetails: boolean) {
  const images = safeJsonParse<string[]>(row.images_json, []);
  const base = {
    product_id: row.product_id,
    group_id: row.group_id,
    merchant_id: row.merchant_id,
    product_name: row.product_name,
    brand: row.brand,
    variant: row.variant,
    price: row.price,
    mrp: row.mrp,
    inventory: row.inventory,
    is_sold_out: Boolean(row.is_sold_out),
    rating: row.rating,
    rating_count: row.rating_count,
    offer: row.offer,
    l0_cat: row.l0_cat,
    l1_cat: row.l1_cat,
    category_slug: row.category_slug,
    image_url: images[0] ?? null,
    product_url: row.product_url,
    updated_at: row.updated_at,
  };

  if (!includeDetails) {
    return base;
  }

  return {
    ...base,
    description: row.description,
    images,
    categories: safeJsonParse<unknown[]>(row.categories_json, []),
    attributes: safeJsonParse<Record<string, unknown>>(row.attributes_json, {}),
  };
}

function parsePagination(pageParam: string | undefined, limitParam: string | undefined) {
  const page = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(limitParam ?? "20", 10) || 20));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

interface StoreRow {
  slug: string;
  name: string;
  area: string;
  whatsapp: string;
  upi_id: string;
  maps_url: string;
  lat: number | null;
  lng: number | null;
  pin: string | null;
  supports_delivery: number;
  supports_takeaway: number;
  is_active: number;
  product_ids_json: string | null;
  product_quantities_json: string | null;
}

interface CuratedListRow {
  id: string;
  name: string;
  description: string | null;
  product_ids_json: string | null;
  created_at: string | null;
}

function serializeStore(row: StoreRow) {
  return {
    slug: row.slug,
    name: row.name,
    area: row.area,
    whatsapp: row.whatsapp,
    upiId: row.upi_id,
    mapsUrl: row.maps_url,
    lat: row.lat,
    lng: row.lng,
    supportsDelivery: Boolean(row.supports_delivery),
    supportsTakeaway: Boolean(row.supports_takeaway),
    isActive: Boolean(row.is_active),
    productIds: safeJsonParse<string[]>(row.product_ids_json, []).map(String),
    quantities: safeJsonParse<Record<string, number>>(row.product_quantities_json, {}),
  };
}

function serializeList(row: CuratedListRow) {
  const productIds = safeJsonParse<string[]>(row.product_ids_json, []).map(String);
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    productIds,
    count: productIds.length,
    created_at: row.created_at,
  };
}

const MAX_PIN_ATTEMPTS = 5;
const LOCK_DURATION_SEC = 15 * 60;

function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

async function checkPinLock(db: D1Database, attemptKey: string): Promise<number> {
  const row = await db
    .prepare("SELECT failures, locked_until FROM pin_attempts WHERE attempt_key = ?")
    .bind(attemptKey)
    .first<{ failures: number; locked_until: number }>();
  if (!row) return 0;
  const now = Math.floor(Date.now() / 1000);
  if (row.locked_until > now) {
    return row.locked_until - now;
  }
  return 0;
}

async function recordPinFailure(db: D1Database, attemptKey: string): Promise<{ locked: boolean; remainingAttempts: number }> {
  const now = Math.floor(Date.now() / 1000);
  const row = await db
    .prepare("SELECT failures, locked_until FROM pin_attempts WHERE attempt_key = ?")
    .bind(attemptKey)
    .first<{ failures: number; locked_until: number }>();
  const prevFailures = row && row.locked_until <= now ? row.failures : 0;
  const nextFailures = prevFailures + 1;
  const lockedUntil = nextFailures >= MAX_PIN_ATTEMPTS ? now + LOCK_DURATION_SEC : 0;
  await db
    .prepare(
      `INSERT INTO pin_attempts (attempt_key, failures, locked_until)
       VALUES (?, ?, ?)
       ON CONFLICT(attempt_key) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until`
    )
    .bind(attemptKey, nextFailures, lockedUntil)
    .run();
  return {
    locked: lockedUntil > 0,
    remainingAttempts: Math.max(0, MAX_PIN_ATTEMPTS - nextFailures),
  };
}

async function clearPinFailures(db: D1Database, attemptKey: string): Promise<void> {
  await db.prepare("DELETE FROM pin_attempts WHERE attempt_key = ?").bind(attemptKey).run();
}

function getClientIp(c: { req: { header: (name: string) => string | undefined } }): string {
  return c.req.header("CF-Connecting-IP") || c.req.header("X-Forwarded-For") || "unknown";
}

app.get("/", (c) => {
  return c.json({
    service: "blinkit-catalog-api",
    endpoints: [
      "GET /stats",
      "GET /categories",
      "GET /products?l0_cat=&l1_cat=&brand=&min_price=&max_price=&in_stock=&page=1&limit=20",
      "GET /products/:id",
      "GET /search?q=...&page=1&limit=20",
    ],
  });
});

app.get("/stats", async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT
       COUNT(*) AS total_products,
       COUNT(DISTINCT brand) AS total_brands,
       COUNT(DISTINCT l0_cat || ':' || l1_cat) AS total_categories
     FROM products`
  ).first<{ total_products: number; total_brands: number; total_categories: number }>();

  c.header("Cache-Control", "public, max-age=300");
  return c.json(row ?? { total_products: 0, total_brands: 0, total_categories: 0 });
});

app.get("/categories", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT l0_cat, l1_cat, category_slug, COUNT(*) AS product_count
     FROM products
     WHERE l0_cat IS NOT NULL AND l1_cat IS NOT NULL
     GROUP BY l0_cat, l1_cat, category_slug
     ORDER BY product_count DESC`
  ).all<{ l0_cat: string; l1_cat: string; category_slug: string | null; product_count: number }>();

  c.header("Cache-Control", "public, max-age=300");
  return c.json({ categories: results });
});

app.get("/products", async (c) => {
  const { page, limit, offset } = parsePagination(c.req.query("page"), c.req.query("limit"));
  const l0Cat = c.req.query("l0_cat");
  const l1Cat = c.req.query("l1_cat");
  const brand = c.req.query("brand");
  const minPrice = c.req.query("min_price");
  const maxPrice = c.req.query("max_price");
  const inStock = c.req.query("in_stock");

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (l0Cat) {
    conditions.push("l0_cat = ?");
    params.push(l0Cat);
  }
  if (l1Cat) {
    conditions.push("l1_cat = ?");
    params.push(l1Cat);
  }
  if (brand) {
    conditions.push("LOWER(brand) = LOWER(?)");
    params.push(brand);
  }
  if (minPrice !== undefined && minPrice !== "") {
    const val = Number(minPrice);
    if (!Number.isNaN(val)) {
      conditions.push("price >= ?");
      params.push(val);
    }
  }
  if (maxPrice !== undefined && maxPrice !== "") {
    const val = Number(maxPrice);
    if (!Number.isNaN(val)) {
      conditions.push("price <= ?");
      params.push(val);
    }
  }
  if (inStock === "1" || inStock === "true") {
    conditions.push("is_sold_out = 0");
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const countRow = await c.env.DB.prepare(`SELECT COUNT(*) AS total FROM products ${where}`)
    .bind(...params)
    .first<{ total: number }>();

  const { results } = await c.env.DB.prepare(
    `SELECT * FROM products ${where} ORDER BY product_id LIMIT ? OFFSET ?`
  )
    .bind(...params, limit, offset)
    .all<ProductRow>();

  c.header("Cache-Control", "public, max-age=300");
  return c.json({
    page,
    limit,
    total: countRow?.total ?? 0,
    products: results.map((row) => serializeProduct(row, false)),
  });
});

app.get("/products/:id", async (c) => {
  const productId = c.req.param("id");
  const row = await c.env.DB.prepare("SELECT * FROM products WHERE product_id = ?")
    .bind(productId)
    .first<ProductRow>();

  if (!row) {
    return c.json({ error: "Product not found" }, 404);
  }

  c.header("Cache-Control", "public, max-age=300");
  return c.json(serializeProduct(row, true));
});

app.get("/search", async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  if (!q) {
    return c.json({ error: "Query parameter 'q' is required" }, 400);
  }

  const { page, limit, offset } = parsePagination(c.req.query("page"), c.req.query("limit"));
  const sanitizedTerms = q
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => `${term}*`)
    .join(" ");

  if (!sanitizedTerms) {
    return c.json({ page, limit, total: 0, products: [] });
  }

  const { results } = await c.env.DB.prepare(
    `SELECT p.*
     FROM products_fts f
     JOIN products p ON p.product_id = f.product_id
     WHERE products_fts MATCH ?
     ORDER BY rank
     LIMIT ? OFFSET ?`
  )
    .bind(sanitizedTerms, limit, offset)
    .all<ProductRow>();

  c.header("Cache-Control", "public, max-age=300");
  return c.json({
    query: q,
    page,
    limit,
    count: results.length,
    products: results.map((row) => serializeProduct(row, false)),
  });
});

app.get("/stores", async (c) => {
  const includeInactive = c.req.query("include_inactive") === "true";
  const sql = includeInactive
    ? "SELECT * FROM stores ORDER BY name"
    : "SELECT * FROM stores WHERE is_active = 1 ORDER BY name";
  const { results } = await c.env.DB.prepare(sql).all<StoreRow>();
  return c.json({ stores: results.map(serializeStore) });
});

app.get("/stores/:slug/products", async (c) => {
  const slug = c.req.param("slug");
  const storeRow = await c.env.DB.prepare("SELECT * FROM stores WHERE slug = ?").bind(slug).first<StoreRow>();
  if (!storeRow) {
    return c.json({ detail: "Store not found" }, 404);
  }

  const productIds = safeJsonParse<string[]>(storeRow.product_ids_json, []).map(String);
  const quantities = safeJsonParse<Record<string, number>>(storeRow.product_quantities_json, {});
  const { page, limit, offset } = parsePagination(c.req.query("page"), c.req.query("limit"));

  if (productIds.length === 0) {
    return c.json({ page, limit, total: 0, products: [] });
  }

  const l0Cat = c.req.query("l0_cat");
  const l1Cat = c.req.query("l1_cat");
  const brand = c.req.query("brand");
  const minPrice = c.req.query("min_price");
  const maxPrice = c.req.query("max_price");
  const inStock = c.req.query("in_stock");
  const q = (c.req.query("q") ?? "").trim().toLowerCase();

  const conditions: string[] = ["product_id IN (SELECT value FROM json_each(?))"];
  const params: (string | number)[] = [JSON.stringify(productIds)];

  if (l0Cat) {
    conditions.push("l0_cat = ?");
    params.push(l0Cat);
  }
  if (l1Cat) {
    conditions.push("l1_cat = ?");
    params.push(l1Cat);
  }
  if (brand) {
    conditions.push("LOWER(brand) LIKE LOWER(?)");
    params.push(`%${brand}%`);
  }
  if (minPrice !== undefined && minPrice !== "") {
    const val = Number(minPrice);
    if (!Number.isNaN(val)) {
      conditions.push("price >= ?");
      params.push(val);
    }
  }
  if (maxPrice !== undefined && maxPrice !== "") {
    const val = Number(maxPrice);
    if (!Number.isNaN(val)) {
      conditions.push("price <= ?");
      params.push(val);
    }
  }
  if (inStock === "1" || inStock === "true") {
    conditions.push("is_sold_out = 0");
  }
  if (q) {
    conditions.push("(LOWER(product_name) LIKE ? OR LOWER(brand) LIKE ? OR LOWER(category_slug) LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like);
  }

  const where = `WHERE ${conditions.join(" AND ")}`;
  const countRow = await c.env.DB.prepare(`SELECT COUNT(*) AS total FROM products ${where}`)
    .bind(...params)
    .first<{ total: number }>();

  const { results } = await c.env.DB.prepare(
    `SELECT * FROM products ${where} ORDER BY product_name LIMIT ? OFFSET ?`
  )
    .bind(...params, limit, offset)
    .all<ProductRow>();

  return c.json({
    page,
    limit,
    total: countRow?.total ?? 0,
    products: results.map((row) => ({
      ...serializeProduct(row, false),
      store_quantity: quantities[row.product_id] ?? 10,
    })),
  });
});

app.post("/shopkeeper/login", async (c) => {
  const body = await c.req.json<{ storeSlug?: string; pin?: string }>();
  const slug = (body.storeSlug ?? "").trim();
  const pin = (body.pin ?? "").trim();
  const attemptKey = `shop:${slug}:${getClientIp(c)}`;

  const lockLeft = await checkPinLock(c.env.DB, attemptKey);
  if (lockLeft > 0) {
    const mins = Math.ceil(lockLeft / 60);
    return c.json({ detail: `Too many wrong PIN attempts. Locked for ${mins} minute(s).` }, 429);
  }

  const row = await c.env.DB.prepare("SELECT * FROM stores WHERE slug = ?").bind(slug).first<StoreRow>();
  if (!row) {
    return c.json({ detail: "Store not found" }, 404);
  }
  const expected = (row.pin ?? "1234").trim();
  if (!timingSafeEqualStr(pin, expected)) {
    const fail = await recordPinFailure(c.env.DB, attemptKey);
    if (fail.locked) {
      return c.json({ detail: "Too many wrong PIN attempts. Locked for 15 minutes." }, 429);
    }
    return c.json({ detail: `Invalid Shopkeeper PIN (${fail.remainingAttempts} attempts left)` }, 401);
  }
  await clearPinFailures(c.env.DB, attemptKey);
  return c.json({ ok: true, store: serializeStore(row) });
});

app.post("/shopkeeper/change-pin", async (c) => {
  const body = await c.req.json<{ storeSlug?: string; currentPin?: string; newPin?: string }>();
  const slug = (body.storeSlug ?? "").trim();
  const currentPin = (body.currentPin ?? "").trim();
  const newPin = (body.newPin ?? "").trim();
  const attemptKey = `shop:${slug}:${getClientIp(c)}`;

  const lockLeft = await checkPinLock(c.env.DB, attemptKey);
  if (lockLeft > 0) {
    return c.json({ detail: "Too many wrong PIN attempts. Try again later." }, 429);
  }
  if (!/^\d{4}$/.test(newPin)) {
    return c.json({ detail: "New PIN must be exactly 4 digits." }, 400);
  }

  const row = await c.env.DB.prepare("SELECT * FROM stores WHERE slug = ?").bind(slug).first<StoreRow>();
  if (!row) return c.json({ detail: "Store not found" }, 404);
  const expected = (row.pin ?? "1234").trim();
  if (!timingSafeEqualStr(currentPin, expected)) {
    await recordPinFailure(c.env.DB, attemptKey);
    return c.json({ detail: "Current PIN is incorrect" }, 401);
  }

  await clearPinFailures(c.env.DB, attemptKey);
  await c.env.DB.prepare("UPDATE stores SET pin = ?, updated_at = datetime('now') WHERE slug = ?")
    .bind(newPin, slug)
    .run();
  return c.json({ ok: true });
});

async function authenticateShopkeeperRequest(
  c: { env: Env; req: { header: (n: string) => string | undefined } },
  slug: string
): Promise<{ row?: StoreRow; errorStatus?: number; errorMessage?: string }> {
  const pin = (c.req.header("X-Shopkeeper-Pin") ?? "").trim();
  const attemptKey = `shop:${slug}:${getClientIp(c)}`;
  const lockLeft = await checkPinLock(c.env.DB, attemptKey);
  if (lockLeft > 0) {
    return { errorStatus: 429, errorMessage: "Too many wrong PIN attempts. Locked for 15 minutes." };
  }
  const row = await c.env.DB.prepare("SELECT * FROM stores WHERE slug = ?").bind(slug).first<StoreRow>();
  if (!row) return { errorStatus: 404, errorMessage: "Store not found" };
  const expected = (row.pin ?? "1234").trim();
  if (!timingSafeEqualStr(pin, expected)) {
    await recordPinFailure(c.env.DB, attemptKey);
    return { errorStatus: 401, errorMessage: "Invalid Shopkeeper PIN" };
  }
  await clearPinFailures(c.env.DB, attemptKey);
  return { row };
}

app.post("/shopkeeper/stores/:slug/products", async (c) => {
  const slug = c.req.param("slug");
  const auth = await authenticateShopkeeperRequest(c, slug);
  if (!auth.row) {
    return c.json({ detail: auth.errorMessage }, auth.errorStatus as 401 | 404 | 429);
  }
  const row = auth.row;

  const body = await c.req.json<{ product_id?: string; action?: string; quantity?: number }>();
  const pid = String(body.product_id ?? "").trim();
  const action = body.action ?? "add";
  let ids = safeJsonParse<string[]>(row.product_ids_json, []).map(String);
  const quantities = safeJsonParse<Record<string, number>>(row.product_quantities_json, {});

  if (action === "remove") {
    ids = ids.filter((x) => x !== pid);
    delete quantities[pid];
  } else if (action === "set_qty" && pid) {
    const qty = Math.max(0, Math.floor(Number(body.quantity ?? 0)));
    if (qty <= 0) {
      ids = ids.filter((x) => x !== pid);
      delete quantities[pid];
    } else {
      if (!ids.includes(pid)) ids.push(pid);
      quantities[pid] = qty;
    }
  } else if (pid) {
    if (!ids.includes(pid)) ids.push(pid);
    if (body.quantity !== undefined) {
      quantities[pid] = Math.max(1, Math.floor(Number(body.quantity)));
    } else if (quantities[pid] === undefined) {
      quantities[pid] = 10;
    }
  }

  await c.env.DB.prepare(
    "UPDATE stores SET product_ids_json = ?, product_quantities_json = ?, updated_at = datetime('now') WHERE slug = ?"
  )
    .bind(JSON.stringify(ids), JSON.stringify(quantities), slug)
    .run();

  const updated = await c.env.DB.prepare("SELECT * FROM stores WHERE slug = ?").bind(slug).first<StoreRow>();
  return c.json({ ok: true, store: serializeStore(updated!) });
});

app.get("/lists", async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM curated_lists ORDER BY created_at DESC").all<CuratedListRow>();
  return c.json({ lists: results.map(serializeList) });
});

app.post("/admin/lists", async (c) => {
  const adminPin = (c.req.header("X-Admin-Pin") ?? "").trim();
  const attemptKey = `admin:${getClientIp(c)}`;
  const lockLeft = await checkPinLock(c.env.DB, attemptKey);
  if (lockLeft > 0) return c.json({ detail: "Too many wrong Admin PIN attempts." }, 429);
  if (!timingSafeEqualStr(adminPin, "1234")) {
    await recordPinFailure(c.env.DB, attemptKey);
    return c.json({ detail: "Invalid Admin PIN" }, 401);
  }
  await clearPinFailures(c.env.DB, attemptKey);

  const body = await c.req.json<{ id?: string; name?: string; description?: string; productIds?: string[] }>();
  const name = (body.name ?? "").trim();
  if (!name) return c.json({ detail: "List name is required" }, 400);
  const id = (body.id ?? "").trim() || name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const description = (body.description ?? "").trim();
  const productIds = (body.productIds ?? []).map(String);

  await c.env.DB.prepare(
    `INSERT INTO curated_lists (id, name, description, product_ids_json)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description, product_ids_json = excluded.product_ids_json`
  )
    .bind(id, name, description, JSON.stringify(productIds))
    .run();

  const saved = await c.env.DB.prepare("SELECT * FROM curated_lists WHERE id = ?").bind(id).first<CuratedListRow>();
  return c.json({ ok: true, list: serializeList(saved!) });
});

app.delete("/admin/lists/:id", async (c) => {
  const adminPin = (c.req.header("X-Admin-Pin") ?? "").trim();
  const attemptKey = `admin:${getClientIp(c)}`;
  const lockLeft = await checkPinLock(c.env.DB, attemptKey);
  if (lockLeft > 0) return c.json({ detail: "Too many wrong Admin PIN attempts." }, 429);
  if (!timingSafeEqualStr(adminPin, "1234")) {
    await recordPinFailure(c.env.DB, attemptKey);
    return c.json({ detail: "Invalid Admin PIN" }, 401);
  }
  await clearPinFailures(c.env.DB, attemptKey);

  await c.env.DB.prepare("DELETE FROM curated_lists WHERE id = ?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});

app.post("/shopkeeper/stores/:slug/import-list", async (c) => {
  const slug = c.req.param("slug");
  const auth = await authenticateShopkeeperRequest(c, slug);
  if (!auth.row) {
    return c.json({ detail: auth.errorMessage }, auth.errorStatus as 401 | 404 | 429);
  }
  const body = await c.req.json<{ listId?: string }>();
  const listRow = await c.env.DB.prepare("SELECT * FROM curated_lists WHERE id = ?")
    .bind(String(body.listId ?? ""))
    .first<CuratedListRow>();
  if (!listRow) return c.json({ detail: "List not found" }, 404);

  const listIds = safeJsonParse<string[]>(listRow.product_ids_json, []).map(String);
  const existingIds = safeJsonParse<string[]>(auth.row.product_ids_json, []).map(String);
  const quantities = safeJsonParse<Record<string, number>>(auth.row.product_quantities_json, {});

  const mergedSet = new Set(existingIds);
  let addedCount = 0;
  for (const pid of listIds) {
    if (!mergedSet.has(pid)) {
      mergedSet.add(pid);
      addedCount++;
    }
    if (quantities[pid] === undefined) {
      quantities[pid] = 10;
    }
  }

  await c.env.DB.prepare(
    "UPDATE stores SET product_ids_json = ?, product_quantities_json = ?, updated_at = datetime('now') WHERE slug = ?"
  )
    .bind(JSON.stringify(Array.from(mergedSet)), JSON.stringify(quantities), slug)
    .run();

  const updated = await c.env.DB.prepare("SELECT * FROM stores WHERE slug = ?").bind(slug).first<StoreRow>();
  return c.json({ ok: true, added: addedCount, store: serializeStore(updated!) });
});

app.patch("/stores/:slug", async (c) => {
  const slug = c.req.param("slug");
  const auth = await authenticateShopkeeperRequest(c, slug);
  if (!auth.row) {
    return c.json({ detail: auth.errorMessage }, auth.errorStatus as 401 | 404 | 429);
  }
  const row = auth.row;

  const body = await c.req.json<{
    supportsDelivery?: boolean;
    supportsTakeaway?: boolean;
    productIds?: string[];
  }>();

  const supportsDelivery = body.supportsDelivery ?? Boolean(row.supports_delivery);
  const supportsTakeaway = body.supportsTakeaway ?? Boolean(row.supports_takeaway);
  const productIds = body.productIds
    ? body.productIds.map(String)
    : safeJsonParse<string[]>(row.product_ids_json, []).map(String);

  await c.env.DB.prepare(
    "UPDATE stores SET supports_delivery = ?, supports_takeaway = ?, product_ids_json = ?, updated_at = datetime('now') WHERE slug = ?"
  )
    .bind(supportsDelivery ? 1 : 0, supportsTakeaway ? 1 : 0, JSON.stringify(productIds), slug)
    .run();

  const updated = await c.env.DB.prepare("SELECT * FROM stores WHERE slug = ?").bind(slug).first<StoreRow>();
  return c.json(serializeStore(updated!));
});

app.onError((err, c) => {
  console.error(JSON.stringify({ level: "error", message: err.message, path: c.req.path }));
  return c.json({ error: "Internal server error" }, 500);
});

export default app;
