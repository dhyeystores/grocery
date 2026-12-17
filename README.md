# grocery — Blinkit Catalog Scraper & Cloudflare Worker API

Resumable async Python scraper for Blinkit's hyperlocal product catalog and full product details, paired with a **Cloudflare Worker + D1 (SQLite + FTS5)** REST API.

---

## Project Structure

```text
.
├── scraper.py              # Async resumable Blinkit scraper (listings + details)
├── requirements.txt        # Python dependencies (httpx)
├── .gitignore              # Excludes output/, .venv/, node_modules/, sql_batches/
├── output/                 # Scraped data (ignored by git)
│   ├── listings.jsonl      # Stage 1: category product cards (~620 B/SKU)
│   ├── listings_state.json # Checkpoint of completed categories
│   └── products.jsonl      # Stage 2: enriched SKU details (~2.5–4 KB/SKU)
└── worker/                 # Cloudflare Worker + D1 API
    ├── src/index.ts        # Hono API endpoints + edge caching
    ├── schema.sql          # D1 tables, indexes, and FTS5 search index
    ├── import_to_d1.py     # Converts products.jsonl -> batched SQL -> D1
    ├── wrangler.jsonc      # Worker & D1 configuration
    ├── package.json
    └── tsconfig.json
```

---

## 1. Python Scraper Setup & Usage

### First-time setup
```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
```

### Run the scraper
Default location is **Vadodara, Gujarat** (`--lat 22.3072 --lon 73.1812`).

```powershell
# Run both stages (listings -> details)
.venv\Scripts\python.exe scraper.py all

# Or run stage by stage:
.venv\Scripts\python.exe scraper.py listings
.venv\Scripts\python.exe scraper.py details
```

### Useful options
- `--lat <LAT> --lon <LON>`: Target a different city or neighborhood dark store.
- `--concurrency 2`: Max concurrent requests (default `2`).
- `--delay 0.8`: Global minimum interval in seconds between requests (default `0.8`). The built-in `AdaptiveRateLimiter` automatically slows down on `429` responses and recovers gradually after clean streaks.
- `--limit-categories N` / `--limit-products N`: Small test runs.
- `--output-dir <DIR>`: Custom output folder (default `output`).

### Resumability
If interrupted (`Ctrl+C` or network drop), run the exact same command again:
- `listings` skips categories already saved in `output/listings_state.json` and deduplicates by `product_id`.
- `details` skips `product_id`s already written to `output/products.jsonl`.

### `listings.jsonl` vs `products.jsonl`
- **`listings.jsonl`**: Fast category-level snapshot (`POST /v1/layout/listing_widgets`), keyed by SKU `product_id`, including `variant_product_ids` for other pack sizes.
- **`products.jsonl`**: Enriched SKU details (`POST /v1/layout/product/{product_id}`) merged with listing metadata—includes full `images`, `categories`, and `attributes` (`Description`, `Key Features`, `Ingredients`, `Shelf Life`, `Unit`, nutrition, manufacturer/origin, etc.).

---

## 2. Deploy to Cloudflare Worker + D1 (Step-by-Step)

> **Important:** Never commit `output/*.jsonl` to GitHub. Data is uploaded **directly from your machine to Cloudflare D1** using `wrangler d1 execute --remote`.

### Step 1: Install Worker dependencies (first time only)
```powershell
cd worker
npm install
```

### Step 2: Log in to Cloudflare & create the D1 database
```powershell
npx wrangler login
npx wrangler d1 create grocery
```
Copy the `database_id` printed in the terminal and paste it into `worker/wrangler.jsonc`:
```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "grocery",
    "database_id": "<YOUR_DATABASE_ID>"
  }
]
```
Then regenerate types if you change bindings:
```powershell
npx wrangler types
```

### Step 3: Create the D1 tables & FTS5 search index
```powershell
npx wrangler d1 execute grocery --remote --file=schema.sql
```

### Step 4: Deploy the Worker API
```powershell
npm run deploy
```
Live Worker URL: `https://grocery.dhyeyp254.workers.dev`

### Step 5: Upload scraped data directly to Cloudflare D1
From the project root:
```powershell
cd ..
.venv\Scripts\python.exe worker/import_to_d1.py --execute --db grocery
```
This chunks `output/products.jsonl` into 400-SKU SQL batch files in `worker/sql_batches/` and executes each batch against your remote D1 database.

*(Note: Cloudflare D1 Free plan allows **100,000 rows written/day** and **500 MB per database**. Each product writes 2 rows—1 in `products` + 1 in `products_fts`—so ~33,000 products = ~66,000 writes, fitting in a single day's free quota.)*

---

## 3. API Endpoints

All `GET` responses include `Cache-Control: public, max-age=300` so repeated requests are served from Cloudflare's edge cache.

| Endpoint | Description |
| :--- | :--- |
| `GET /` | Service health and endpoint list |
| `GET /stats` | Total products, distinct brands, and categories count |
| `GET /categories` | All categories (`l0_cat`, `l1_cat`, `category_slug`) with product counts |
| `GET /products` | Paginated catalog with filters: `l0_cat`, `l1_cat`, `brand`, `min_price`, `max_price`, `in_stock=1`, `page`, `limit` (max 100) |
| `GET /products/:id` | Full SKU details (`images`, `categories`, `attributes`) |
| `GET /search?q=...` | Full-text search across `product_name`, `brand`, and `description` (`page`, `limit`) |

---

## 4. Notes for Future Scaling

- **India-level Blinkit catalog:** Run `scraper.py listings` across multiple major cities (`--lat` / `--lon`) into the same `output/` directory (it deduplicates by `product_id`), then run `scraper.py details`.
- **Adding Zepto later:** Zepto also uses SKU-level IDs (`productVariantId` = SKU, `productId` = parent group, `storeId` = dark store). Because `schema.sql` uses `TEXT` primary keys, it can store both integer IDs (Blinkit) and UUIDs (Zepto) if you add a `source` column or ID prefix.
