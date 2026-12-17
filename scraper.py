"""Resumable async Blinkit catalog & product detail scraper for a target location.

Default location: Vadodara, Gujarat (lat=22.3072, lon=73.1812).
Outputs JSONL files in the specified output directory.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import random
import re
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx

BASE_URL = "https://blinkit.com"
CATEGORIES_SITEMAP_URL = f"{BASE_URL}/sitemaps/categories.xml"

# Default coordinates for Vadodara, Gujarat
DEFAULT_LAT = "22.3072"
DEFAULT_LON = "73.1812"

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-IN,en;q=0.9",
    "app_client": "consumer_web",
    "web_app_version": "1008010016",
}

CATEGORY_URL_RE = re.compile(r"/cn/([^/]+)/cid/(\d+)/(\d+)")


@dataclass(frozen=True)
class Category:
    slug: str
    l0_cat: str
    l1_cat: str
    url: str

    @property
    def key(self) -> str:
        return f"{self.l0_cat}:{self.l1_cat}"


def build_headers(lat: str, lon: str) -> dict[str, str]:
    """Build request headers with hyperlocal coordinates."""
    return {
        **DEFAULT_HEADERS,
        "lat": str(lat),
        "lon": str(lon),
    }


class AdaptiveRateLimiter:
    """Smart AIMD rate limiter that observes request timing, headers, and 429s."""

    def __init__(self, min_interval: float) -> None:
        self._base_interval = max(0.0, min_interval)
        self._safe_floor = self._base_interval
        self._current_interval = self._base_interval
        self._lock = asyncio.Lock()
        self._next_allowed = 0.0
        self._cooldown_until = 0.0
        self._success_streak = 0
        self._recent_requests: list[float] = []

    @property
    def current_interval(self) -> float:
        return self._current_interval

    @property
    def requests_per_minute(self) -> int:
        cutoff = time.monotonic() - 60.0
        return sum(1 for t in self._recent_requests if t >= cutoff)

    async def wait(self) -> None:
        async with self._lock:
            now = time.monotonic()
            target = max(self._next_allowed, self._cooldown_until)
            if target > now:
                await asyncio.sleep(target - now)
                now = time.monotonic()
            jitter = random.uniform(0.05, 0.25) if self._current_interval > 0 else 0.0
            self._next_allowed = now + self._current_interval + jitter
            cutoff = now - 60.0
            self._recent_requests = [t for t in self._recent_requests if t >= cutoff]
            self._recent_requests.append(now)

    async def observe_headers(self, headers: httpx.Headers) -> None:
        """Proactively slow down if server sends rate-limit remaining/reset headers."""
        remaining = headers.get("X-RateLimit-Remaining") or headers.get("x-ratelimit-remaining")
        reset = headers.get("X-RateLimit-Reset") or headers.get("x-ratelimit-reset")
        if remaining is not None and remaining.isdigit() and int(remaining) <= 1 and reset:
            try:
                reset_val = float(reset)
                wait_sec = reset_val - time.time() if reset_val > 1_000_000_000 else reset_val
                if 0 < wait_sec <= 60.0:
                    async with self._lock:
                        self._cooldown_until = max(self._cooldown_until, time.monotonic() + wait_sec + 0.5)
                        self._next_allowed = max(self._next_allowed, self._cooldown_until)
            except ValueError:
                pass

    async def notify_rate_limit(self, cooldown: float) -> bool:
        """Record a 429, raise safe interval floor, and set a shared cooldown.

        Returns True if this call initiated a fresh cooldown window.
        """
        async with self._lock:
            now = time.monotonic()
            already_cooling = now < self._cooldown_until
            self._cooldown_until = max(self._cooldown_until, now + cooldown)
            self._next_allowed = max(self._next_allowed, self._cooldown_until)
            if not already_cooling:
                self._success_streak = 0
                self._safe_floor = min(max(self._safe_floor * 1.15, self._current_interval * 1.1, 1.2), 6.0)
                self._current_interval = min(max(self._current_interval * 1.5, 1.6), 8.0)
                return True
            return False

    async def notify_success(self) -> None:
        async with self._lock:
            self._success_streak += 1
            if self._success_streak % 30 == 0 and self._current_interval > self._safe_floor:
                self._current_interval = max(self._safe_floor, self._current_interval - 0.08)
            elif self._success_streak >= 120 and self._safe_floor > self._base_interval:
                self._safe_floor = max(self._base_interval, self._safe_floor - 0.05)
                self._success_streak = 0


async def request_with_retry(
    client: httpx.AsyncClient,
    method: str,
    url: str,
    *,
    limiter: AdaptiveRateLimiter | None = None,
    max_retries: int = 6,
    base_delay: float = 2.0,
    **kwargs: Any,
) -> httpx.Response:
    """Send an HTTP request with global rate limiting and backoff on 429/5xx."""
    last_exc: Exception | None = None
    for attempt in range(max_retries + 1):
        if limiter is not None:
            await limiter.wait()
        try:
            resp = await client.request(method, url, **kwargs)
            if limiter is not None:
                await limiter.observe_headers(resp.headers)
            if resp.status_code == 429:
                retry_after = resp.headers.get("Retry-After")
                cooldown = (
                    float(retry_after)
                    if retry_after and retry_after.isdigit()
                    else min(60.0, 10.0 * (2**attempt) + random.uniform(1.0, 3.0))
                )
                if limiter is not None:
                    initiated = await limiter.notify_rate_limit(cooldown)
                    if initiated and attempt < max_retries:
                        print(
                            f"[rate-limit] 429 hit; cooling down {cooldown:.1f}s "
                            f"(new interval={limiter.current_interval:.2f}s, attempt {attempt + 1}/{max_retries})",
                            file=sys.stderr,
                        )
                elif attempt < max_retries:
                    await asyncio.sleep(cooldown)
                if attempt < max_retries:
                    continue
            elif resp.status_code in (500, 502, 503, 504):
                if attempt < max_retries:
                    wait = base_delay * (2**attempt) + random.uniform(0.2, 0.8)
                    await asyncio.sleep(wait)
                    continue
            resp.raise_for_status()
            if limiter is not None:
                await limiter.notify_success()
            return resp
        except (httpx.RequestError, httpx.HTTPStatusError) as exc:
            last_exc = exc
            if attempt >= max_retries:
                raise
            wait = base_delay * (2**attempt) + random.uniform(0.2, 0.8)
            await asyncio.sleep(wait)
    assert last_exc is not None
    raise last_exc


async def fetch_categories(client: httpx.AsyncClient, limiter: AdaptiveRateLimiter | None = None) -> list[Category]:
    """Fetch all category (l0_cat, l1_cat) pairs from Blinkit's categories sitemap."""
    resp = await request_with_retry(client, "GET", CATEGORIES_SITEMAP_URL, limiter=limiter)
    locs = re.findall(r"<loc>(.*?)</loc>", resp.text)
    categories: list[Category] = []
    seen: set[str] = set()
    for loc in locs:
        match = CATEGORY_URL_RE.search(loc)
        if not match:
            continue
        slug, l0_cat, l1_cat = match.groups()
        cat = Category(slug=slug, l0_cat=l0_cat, l1_cat=l1_cat, url=loc)
        if cat.key not in seen:
            seen.add(cat.key)
            categories.append(cat)
    return categories


def _text(obj: Any) -> str | None:
    if isinstance(obj, dict):
        val = obj.get("text")
        return str(val) if val is not None else None
    return None


def _parse_rupees(text: str | None) -> float | None:
    if not text:
        return None
    cleaned = re.sub(r"[^\d.]", "", text)
    try:
        return float(cleaned) if cleaned else None
    except ValueError:
        return None


def extract_listing_item(snippet: dict[str, Any], category: Category) -> dict[str, Any] | None:
    """Normalize a product card snippet from listing_widgets into a flat record."""
    data = snippet.get("data")
    if not isinstance(data, dict):
        return None

    product_id = data.get("product_id")
    if not product_id:
        return None

    price_text = _text(data.get("normal_price"))
    mrp_text = _text(data.get("mrp"))
    rating_bar = (data.get("rating") or {}).get("bar") or {}

    variant_ids: list[str] = []
    for variant in data.get("variant_list") or []:
        if not isinstance(variant, dict):
            continue
        vid = variant.get("product_id") or (variant.get("data") or {}).get("product_id")
        if vid is not None:
            variant_ids.append(str(vid))

    return {
        "product_id": str(product_id),
        "group_id": str(data["group_id"]) if data.get("group_id") is not None else None,
        "merchant_id": str(data["merchant_id"]) if data.get("merchant_id") is not None else None,
        "merchant_type": data.get("merchant_type"),
        "name": _text(data.get("name")) or _text(data.get("display_name")),
        "brand": _text(data.get("brand_name")),
        "variant": _text(data.get("variant")),
        "price": _parse_rupees(price_text),
        "mrp": _parse_rupees(mrp_text) or _parse_rupees(price_text),
        "offer": _text(data.get("offer")),
        "inventory": data.get("inventory"),
        "is_sold_out": data.get("is_sold_out"),
        "product_state": data.get("product_state"),
        "rating": rating_bar.get("value"),
        "rating_count": _text(rating_bar.get("title")),
        "image_url": (data.get("image") or {}).get("url"),
        "category_slug": category.slug,
        "l0_cat": category.l0_cat,
        "l1_cat": category.l1_cat,
        "variant_product_ids": variant_ids,
        "product_url": f"{BASE_URL}/prn/-/prid/{product_id}",
    }


async def scrape_category(
    client: httpx.AsyncClient,
    category: Category,
    limiter: AdaptiveRateLimiter,
    max_pages: int = 100,
) -> tuple[list[dict[str, Any]], bool]:
    """Paginate through listing_widgets for a category. Returns (items, completed_fully)."""
    url: str | None = f"/v1/layout/listing_widgets?l0_cat={category.l0_cat}&l1_cat={category.l1_cat}"
    items: list[dict[str, Any]] = []
    pages = 0

    try:
        while url and pages < max_pages:
            resp = await request_with_retry(client, "POST", f"{BASE_URL}{url}", limiter=limiter, json={})
            payload = resp.json()
            response_data = payload.get("response") or {}
            for snippet in response_data.get("snippets") or []:
                parsed = extract_listing_item(snippet, category)
                if parsed is not None:
                    items.append(parsed)

            pages += 1
            url = (response_data.get("pagination") or {}).get("next_url")
        return items, True
    except Exception as exc:
        print(f"[listings] WARN category {category.key} ({category.slug}) partial/failed on page {pages + 1}: {exc}", file=sys.stderr)
        return items, False


def load_jsonl_ids(path: Path, key: str = "product_id") -> set[str]:
    """Load already-scraped IDs from an existing JSONL file for resumability."""
    ids: set[str] = set()
    if not path.exists():
        return ids
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
                if key in obj and obj[key] is not None:
                    ids.add(str(obj[key]))
            except json.JSONDecodeError:
                continue
    return ids


def load_completed_categories(state_path: Path) -> set[str]:
    if not state_path.exists():
        return set()
    try:
        data = json.loads(state_path.read_text(encoding="utf-8"))
        return set(data.get("completed_categories", []))
    except (json.JSONDecodeError, OSError):
        return set()


def save_completed_categories(state_path: Path, completed: set[str]) -> None:
    tmp_path = state_path.with_suffix(".tmp")
    tmp_path.write_text(
        json.dumps({"completed_categories": sorted(completed)}, indent=2),
        encoding="utf-8",
    )
    tmp_path.replace(state_path)


def extract_product_details(product_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    """Extract structured product details from /v1/layout/product/{id} response."""
    response_data = payload.get("response") or {}
    seo = (
        response_data.get("tracking", {})
        .get("le_meta", {})
        .get("custom_data", {})
        .get("seo", {})
    )

    attributes: dict[str, Any] = {}
    for attr in seo.get("attributes") or []:
        if not isinstance(attr, dict):
            continue
        attr_name = attr.get("attribute_name") or attr.get("name")
        if attr_name:
            attributes[str(attr_name)] = attr.get("value")

    categories = [
        {
            "id": c.get("id"),
            "name": c.get("name"),
            "level": c.get("level"),
        }
        for c in (seo.get("categories") or [])
        if isinstance(c, dict)
    ]

    return {
        "product_id": str(seo.get("id") or product_id),
        "product_name": seo.get("product_name"),
        "brand": seo.get("brand"),
        "price": seo.get("price"),
        "mrp": seo.get("mrp"),
        "inventory": seo.get("inventory"),
        "additional_charges": seo.get("additional_charges"),
        "is_unicorn": seo.get("is_unicorn"),
        "images": seo.get("images") or [],
        "categories": categories,
        "attributes": attributes,
        "product_url": f"{BASE_URL}/prn/-/prid/{product_id}",
    }


async def run_listings_stage(
    client: httpx.AsyncClient,
    output_dir: Path,
    concurrency: int,
    limiter: AdaptiveRateLimiter,
    limit_categories: int | None,
) -> Path:
    """Discover all categories and scrape product listings into listings.jsonl."""
    output_dir.mkdir(parents=True, exist_ok=True)
    listings_path = output_dir / "listings.jsonl"
    state_path = output_dir / "listings_state.json"

    categories = await fetch_categories(client, limiter=limiter)
    if limit_categories is not None:
        categories = categories[:limit_categories]

    completed = load_completed_categories(state_path)
    seen_products = load_jsonl_ids(listings_path, "product_id")
    pending = [c for c in categories if c.key not in completed]

    print(
        f"[listings] Total categories: {len(categories)} | "
        f"Already completed: {len(completed)} | Remaining: {len(pending)} | "
        f"Unique products so far: {len(seen_products)}"
    )

    if not pending:
        return listings_path

    sem = asyncio.Semaphore(concurrency)
    write_lock = asyncio.Lock()
    done_count = 0

    async def process_cat(cat: Category, fh: Any) -> None:
        nonlocal done_count
        async with sem:
            items, ok = await scrape_category(client, cat, limiter=limiter)

            async with write_lock:
                for item in items:
                    pid = item["product_id"]
                    if pid not in seen_products:
                        seen_products.add(pid)
                        fh.write(json.dumps(item, ensure_ascii=False) + "\n")
                fh.flush()
                if ok:
                    completed.add(cat.key)
                done_count += 1
                if done_count % 10 == 0 or done_count == len(pending):
                    save_completed_categories(state_path, completed)
                    print(
                        f"[listings] Progress: {done_count}/{len(pending)} categories | "
                        f"Unique products: {len(seen_products)} | "
                        f"Pace: {limiter.current_interval:.2f}s ({limiter.requests_per_minute} req/min)"
                    )

    with listings_path.open("a", encoding="utf-8") as fh:
        await asyncio.gather(*(process_cat(cat, fh) for cat in pending))

    save_completed_categories(state_path, completed)
    print(f"[listings] Done. Total unique products saved: {len(seen_products)} -> {listings_path}")
    return listings_path


async def run_details_stage(
    client: httpx.AsyncClient,
    output_dir: Path,
    concurrency: int,
    limiter: AdaptiveRateLimiter,
    limit_products: int | None,
) -> Path:
    """Enrich every unique product from listings.jsonl with full PDP details."""
    listings_path = output_dir / "listings.jsonl"
    details_path = output_dir / "products.jsonl"

    if not listings_path.exists():
        raise FileNotFoundError(f"Listings file not found: {listings_path}. Run 'listings' stage first.")

    listings_by_id: dict[str, dict[str, Any]] = {}
    all_product_ids: list[str] = []
    seen_order: set[str] = set()

    with listings_path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                item = json.loads(line)
            except json.JSONDecodeError:
                continue
            pid = str(item.get("product_id", ""))
            if not pid:
                continue
            listings_by_id[pid] = item
            if pid not in seen_order:
                seen_order.add(pid)
                all_product_ids.append(pid)
            for vid in item.get("variant_product_ids") or []:
                vid_s = str(vid)
                if vid_s and vid_s not in seen_order:
                    seen_order.add(vid_s)
                    all_product_ids.append(vid_s)

    if limit_products is not None:
        all_product_ids = all_product_ids[:limit_products]

    done_ids = load_jsonl_ids(details_path, "product_id")
    pending_ids = [pid for pid in all_product_ids if pid not in done_ids]

    print(
        f"[details] Total unique product IDs: {len(all_product_ids)} | "
        f"Already scraped: {len(done_ids)} | Remaining: {len(pending_ids)}"
    )

    if not pending_ids:
        return details_path

    sem = asyncio.Semaphore(concurrency)
    write_lock = asyncio.Lock()
    done_count = 0

    async def process_product(pid: str, fh: Any) -> None:
        nonlocal done_count
        async with sem:
            try:
                resp = await request_with_retry(
                    client,
                    "POST",
                    f"{BASE_URL}/v1/layout/product/{pid}",
                    limiter=limiter,
                    json={},
                )
                details = extract_product_details(pid, resp.json())
            except Exception as exc:
                print(f"[details] WARN product {pid} failed: {exc}", file=sys.stderr)
                return

            listing = listings_by_id.get(pid, {})
            merged = {
                **details,
                "variant": listing.get("variant"),
                "group_id": listing.get("group_id"),
                "merchant_id": listing.get("merchant_id"),
                "is_sold_out": listing.get("is_sold_out"),
                "rating": listing.get("rating"),
                "rating_count": listing.get("rating_count"),
                "offer": listing.get("offer"),
            }

            async with write_lock:
                fh.write(json.dumps(merged, ensure_ascii=False) + "\n")
                done_count += 1
                if done_count % 50 == 0 or done_count == len(pending_ids):
                    fh.flush()
                    print(
                        f"[details] Progress: {done_count}/{len(pending_ids)} products enriched | "
                        f"Pace: {limiter.current_interval:.2f}s ({limiter.requests_per_minute} req/min)"
                    )

    with details_path.open("a", encoding="utf-8") as fh:
        await asyncio.gather(*(process_product(pid, fh) for pid in pending_ids))

    print(f"[details] Done. Enriched products saved -> {details_path}")
    return details_path


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Resumable Blinkit product & category scraper (default: Vadodara)."
    )
    parser.add_argument(
        "stage",
        choices=["listings", "details", "all"],
        default="all",
        nargs="?",
        help="Which stage to run: 'listings', 'details', or 'all' (default: all).",
    )
    parser.add_argument("--lat", default=DEFAULT_LAT, help=f"Latitude (default: {DEFAULT_LAT} for Vadodara)")
    parser.add_argument("--lon", default=DEFAULT_LON, help=f"Longitude (default: {DEFAULT_LON} for Vadodara)")
    parser.add_argument("--output-dir", default="output", help="Output directory (default: output)")
    parser.add_argument("--concurrency", type=int, default=2, help="Max concurrent requests (default: 2)")
    parser.add_argument("--delay", type=float, default=0.8, help="Global min interval between requests in seconds (default: 0.8)")
    parser.add_argument("--limit-categories", type=int, default=None, help="Limit number of categories (for testing)")
    parser.add_argument("--limit-products", type=int, default=None, help="Limit number of products in details stage")
    return parser.parse_args()


async def async_main() -> None:
    args = parse_args()
    output_dir = Path(args.output_dir)
    headers = build_headers(args.lat, args.lon)

    limiter = AdaptiveRateLimiter(min_interval=args.delay)
    start = time.monotonic()
    async with httpx.AsyncClient(headers=headers, timeout=20.0, follow_redirects=True) as client:
        if args.stage in ("listings", "all"):
            await run_listings_stage(
                client,
                output_dir=output_dir,
                concurrency=args.concurrency,
                limiter=limiter,
                limit_categories=args.limit_categories,
            )
        if args.stage in ("details", "all"):
            await run_details_stage(
                client,
                output_dir=output_dir,
                concurrency=args.concurrency,
                limiter=limiter,
                limit_products=args.limit_products,
            )

    elapsed = time.monotonic() - start
    print(f"Completed in {elapsed:.1f}s")


if __name__ == "__main__":
    asyncio.run(async_main())
