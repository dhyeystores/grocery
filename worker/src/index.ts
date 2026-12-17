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
  };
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

app.post("/shopkeeper/login", async (c) => {
  const body = await c.req.json<{ storeSlug?: string; pin?: string }>();
  const slug = (body.storeSlug ?? "").trim();
  const pin = (body.pin ?? "").trim();
  const row = await c.env.DB.prepare("SELECT * FROM stores WHERE slug = ?").bind(slug).first<StoreRow>();
  if (!row) {
    return c.json({ detail: "Store not found" }, 404);
  }
  const expected = (row.pin ?? "1234").trim();
  if (pin !== expected) {
    return c.json({ detail: "Invalid Shopkeeper PIN" }, 401);
  }
  return c.json({ ok: true, store: serializeStore(row) });
});

app.post("/shopkeeper/stores/:slug/products", async (c) => {
  const slug = c.req.param("slug");
  const pin = (c.req.header("X-Shopkeeper-Pin") ?? "").trim();
  const row = await c.env.DB.prepare("SELECT * FROM stores WHERE slug = ?").bind(slug).first<StoreRow>();
  if (!row) {
    return c.json({ detail: "Store not found" }, 404);
  }
  const expected = (row.pin ?? "1234").trim();
  if (pin !== expected) {
    return c.json({ detail: "Invalid Shopkeeper PIN" }, 401);
  }

  const body = await c.req.json<{ product_id?: string; action?: string }>();
  const pid = String(body.product_id ?? "").trim();
  const action = body.action === "remove" ? "remove" : "add";
  let ids = safeJsonParse<string[]>(row.product_ids_json, []).map(String);
  if (action === "remove") {
    ids = ids.filter((x) => x !== pid);
  } else if (pid && !ids.includes(pid)) {
    ids.push(pid);
  }

  await c.env.DB.prepare("UPDATE stores SET product_ids_json = ?, updated_at = datetime('now') WHERE slug = ?")
    .bind(JSON.stringify(ids), slug)
    .run();

  const updated = await c.env.DB.prepare("SELECT * FROM stores WHERE slug = ?").bind(slug).first<StoreRow>();
  return c.json({ ok: true, store: serializeStore(updated!) });
});

app.patch("/stores/:slug", async (c) => {
  const slug = c.req.param("slug");
  const pin = (c.req.header("X-Shopkeeper-Pin") ?? "").trim();
  const row = await c.env.DB.prepare("SELECT * FROM stores WHERE slug = ?").bind(slug).first<StoreRow>();
  if (!row) {
    return c.json({ detail: "Store not found" }, 404);
  }
  const expected = (row.pin ?? "1234").trim();
  if (pin !== expected) {
    return c.json({ detail: "Invalid Shopkeeper PIN" }, 401);
  }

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
