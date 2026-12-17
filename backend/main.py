import re
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

from .db import ADMIN_PIN, db

ROOT_DIR = Path(__file__).resolve().parent.parent

app = FastAPI(title="FreshCart Kirana Service API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def verify_admin(x_admin_pin: Optional[str] = Header(default=None)) -> None:
    if x_admin_pin != ADMIN_PIN:
        raise HTTPException(status_code=401, detail="Invalid Admin PIN")


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower().strip()).strip("-")


def parse_coords(url: str) -> Dict[str, Optional[float]]:
    m = re.search(r"(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)", url or "")
    if not m:
        return {"lat": None, "lng": None}
    return {"lat": float(m.group(1)), "lng": float(m.group(2))}


class StoreCreate(BaseModel):
    name: str
    handle: Optional[str] = ""
    area: str
    whatsapp: str
    upiId: str
    mapsUrl: str
    pin: str = "1234"
    supportsDelivery: bool = True
    supportsTakeaway: bool = True
    productIds: List[str] = []


class StorePatch(BaseModel):
    name: Optional[str] = None
    area: Optional[str] = None
    whatsapp: Optional[str] = None
    upiId: Optional[str] = None
    mapsUrl: Optional[str] = None
    pin: Optional[str] = None
    supportsDelivery: Optional[bool] = None
    supportsTakeaway: Optional[bool] = None
    isActive: Optional[bool] = None
    productIds: Optional[List[str]] = None


class ShopkeeperLogin(BaseModel):
    storeSlug: str
    pin: str


class StoreProductToggle(BaseModel):
    product_id: str
    action: str = "add"  # add | remove


class ProductUpsert(BaseModel):
    product_id: Optional[str] = None
    product_name: str
    brand: str = ""
    variant: str = ""
    price: float
    mrp: Optional[float] = None
    inventory: int = 10
    is_sold_out: bool = False
    category_slug: str = "general"
    image_url: str = ""
    description: str = ""
    is_common: bool = False


class OrderCreate(BaseModel):
    storeSlug: str
    customerPhone: str
    fulfillment: str = "delivery"
    totalAmount: float
    summary: str = ""
    upiTxn: str = ""
    note: str = ""
    items: List[Dict[str, Any]] = []


class OrderPatch(BaseModel):
    status: str


class SettingsUpdate(BaseModel):
    platform_name: Optional[str] = None
    announcement: Optional[str] = None
    support_whatsapp: Optional[str] = None


# --- Public API ---
@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "ok": True,
        "db": db.status(),
        "counts": {
            "products": len(db.list_products()),
            "stores": len(db.list_stores()),
            "orders": len(db.list_orders()),
        },
    }


@app.get("/api/settings")
def get_settings() -> Dict[str, Any]:
    return db.get_settings()


@app.get("/api/stats")
def get_stats() -> Dict[str, Any]:
    products = db.list_products()
    brands = {p.get("brand") for p in products if p.get("brand")}
    cats = {p.get("category_slug") for p in products if p.get("category_slug")}
    return {
        "total_products": len(products),
        "total_brands": len(brands),
        "total_categories": len(cats),
        "total_stores": len([s for s in db.list_stores() if s.get("isActive", True)]),
    }


@app.get("/api/categories")
def get_categories() -> Dict[str, Any]:
    products = db.list_products()
    counts: Dict[str, Dict[str, Any]] = {}
    for p in products:
        slug = p.get("category_slug") or "general"
        if slug not in counts:
            counts[slug] = {
                "l0_cat": str(p.get("l0_cat") or ""),
                "l1_cat": str(p.get("l1_cat") or ""),
                "category_slug": slug,
                "product_count": 0,
            }
        counts[slug]["product_count"] += 1
    ordered = sorted(counts.values(), key=lambda c: c["product_count"], reverse=True)
    return {"categories": ordered}


def _filter_products(
    products: List[Dict[str, Any]],
    store_slug: Optional[str] = None,
    l0_cat: Optional[str] = None,
    l1_cat: Optional[str] = None,
    category_slug: Optional[str] = None,
    brand: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    in_stock: Optional[bool] = None,
    q: Optional[str] = None,
) -> List[Dict[str, Any]]:
    allowed_ids = None
    if store_slug:
        store = db.get_store(store_slug)
        if not store:
            return []
        allowed_ids = {str(x) for x in store.get("productIds", [])}

    res = []
    q_low = (q or "").strip().lower()
    brand_low = (brand or "").strip().lower()

    for p in products:
        pid = str(p.get("product_id", ""))
        if allowed_ids is not None and pid not in allowed_ids:
            continue
        if category_slug and p.get("category_slug") != category_slug:
            continue
        if l0_cat and str(p.get("l0_cat", "")) != str(l0_cat):
            continue
        if l1_cat and str(p.get("l1_cat", "")) != str(l1_cat):
            continue
        if brand_low and brand_low not in (p.get("brand") or "").lower():
            continue
        price = float(p.get("price") or 0)
        if min_price is not None and price < min_price:
            continue
        if max_price is not None and price > max_price:
            continue
        if in_stock and (p.get("is_sold_out") or int(p.get("inventory") or 0) <= 0):
            continue
        if q_low:
            hay = f"{p.get('product_name', '')} {p.get('brand', '')} {p.get('category_slug', '')}".lower()
            if q_low not in hay:
                continue
        res.append(p)
    return res


@app.get("/api/products")
def list_products(
    store_slug: Optional[str] = None,
    l0_cat: Optional[str] = None,
    l1_cat: Optional[str] = None,
    category_slug: Optional[str] = None,
    brand: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    in_stock: Optional[bool] = None,
    q: Optional[str] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=200),
) -> Dict[str, Any]:
    filtered = _filter_products(
        db.list_products(),
        store_slug=store_slug,
        l0_cat=l0_cat,
        l1_cat=l1_cat,
        category_slug=category_slug,
        brand=brand,
        min_price=min_price,
        max_price=max_price,
        in_stock=in_stock,
        q=q,
    )
    start = (page - 1) * limit
    return {
        "page": page,
        "limit": limit,
        "total": len(filtered),
        "products": filtered[start : start + limit],
    }


@app.get("/api/products/{product_id}")
def get_product(product_id: str) -> Dict[str, Any]:
    p = db.get_product(product_id)
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")
    return p


@app.get("/api/search")
def search_products(
    q: str = "",
    store_slug: Optional[str] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
) -> Dict[str, Any]:
    all_products = db.list_products()
    in_store = _filter_products(all_products, store_slug=store_slug, q=q)
    start = (page - 1) * limit
    other_stores = []
    if store_slug and q.strip() and len(in_store) == 0:
        for s in db.list_stores():
            if s["slug"] == store_slug or not s.get("isActive", True):
                continue
            matches = _filter_products(all_products, store_slug=s["slug"], q=q)
            if matches:
                other_stores.append({"store": s, "products": matches[:5], "count": len(matches)})

    return {
        "page": page,
        "limit": limit,
        "total": len(in_store),
        "products": in_store[start : start + limit],
        "other_stores": other_stores,
    }


def _public_store(store: Dict[str, Any]) -> Dict[str, Any]:
    return {k: v for k, v in store.items() if k != "pin"}


def verify_shopkeeper(slug: str, x_shopkeeper_pin: Optional[str], x_admin_pin: Optional[str]) -> Dict[str, Any]:
    store = db.get_store(slug)
    if not store:
        raise HTTPException(status_code=404, detail="Store not found")
    expected_pin = str(store.get("pin") or "1234")
    if x_admin_pin == ADMIN_PIN or (x_shopkeeper_pin and x_shopkeeper_pin == expected_pin):
        return store
    raise HTTPException(status_code=401, detail="Invalid Shopkeeper PIN")


@app.get("/api/stores")
def list_stores(include_inactive: bool = False) -> Dict[str, Any]:
    stores = db.list_stores()
    if not include_inactive:
        stores = [s for s in stores if s.get("isActive", True)]
    return {"stores": [_public_store(s) for s in stores]}


@app.post("/api/shopkeeper/login")
def shopkeeper_login(payload: ShopkeeperLogin) -> Dict[str, Any]:
    store = db.get_store(payload.storeSlug)
    if not store:
        raise HTTPException(status_code=404, detail="Store not found")
    expected_pin = str(store.get("pin") or "1234")
    if payload.pin.strip() != expected_pin and payload.pin.strip() != ADMIN_PIN:
        raise HTTPException(status_code=401, detail="Invalid Shopkeeper PIN")
    return {"ok": True, "store": _public_store(store)}


@app.post("/api/shopkeeper/stores/{slug}/products")
def shopkeeper_toggle_product(
    slug: str,
    payload: StoreProductToggle,
    x_shopkeeper_pin: Optional[str] = Header(default=None),
    x_admin_pin: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    store = verify_shopkeeper(slug, x_shopkeeper_pin, x_admin_pin)
    pid = str(payload.product_id).strip()
    ids = [str(x) for x in store.get("productIds", [])]
    if payload.action == "remove":
        ids = [x for x in ids if x != pid]
    elif pid and pid not in ids:
        ids.append(pid)
    updated = db.upsert_store({**store, "productIds": ids})
    return {"ok": True, "store": _public_store(updated)}


@app.post("/api/stores")
def register_store(payload: StoreCreate) -> Dict[str, Any]:
    base_slug = slugify(payload.handle or payload.name) or f"store-{int(time.time())}"
    slug = base_slug
    existing = {s["slug"] for s in db.list_stores()}
    if slug in existing:
        slug = f"{base_slug}-{int(time.time()) % 1000}"

    coords = parse_coords(payload.mapsUrl)
    product_ids = list(payload.productIds)
    if not product_ids:
        product_ids = [str(p["product_id"]) for p in db.list_products() if p.get("is_common")]

    store = {
        "slug": slug,
        "name": payload.name.strip(),
        "area": payload.area.strip(),
        "whatsapp": re.sub(r"\D", "", payload.whatsapp),
        "upiId": payload.upiId.strip(),
        "mapsUrl": payload.mapsUrl.strip(),
        "pin": (payload.pin or "1234").strip(),
        "lat": coords["lat"],
        "lng": coords["lng"],
        "supportsDelivery": payload.supportsDelivery,
        "supportsTakeaway": payload.supportsTakeaway,
        "isActive": True,
        "productIds": product_ids,
    }
    return _public_store(db.upsert_store(store))


@app.patch("/api/stores/{slug}")
def update_store(
    slug: str,
    payload: StorePatch,
    x_shopkeeper_pin: Optional[str] = Header(default=None),
    x_admin_pin: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    store = verify_shopkeeper(slug, x_shopkeeper_pin, x_admin_pin)
    patch = payload.model_dump(exclude_none=True)
    if "mapsUrl" in patch:
        coords = parse_coords(patch["mapsUrl"])
        patch["lat"] = coords["lat"]
        patch["lng"] = coords["lng"]
    updated = {**store, **patch}
    return _public_store(db.upsert_store(updated))


@app.get("/api/orders")
def list_orders(store_slug: Optional[str] = None) -> Dict[str, Any]:
    return {"orders": db.list_orders(store_slug=store_slug)}


@app.post("/api/orders")
def create_order(payload: OrderCreate) -> Dict[str, Any]:
    order = {
        "id": f"ord-{int(time.time() * 1000)}",
        "storeSlug": payload.storeSlug,
        "customerPhone": re.sub(r"\D", "", payload.customerPhone),
        "fulfillment": payload.fulfillment,
        "totalAmount": payload.totalAmount,
        "summary": payload.summary,
        "upiTxn": payload.upiTxn,
        "note": payload.note,
        "items": payload.items,
        "status": "pending",
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    return db.insert_order(order)


@app.patch("/api/orders/{order_id}")
def patch_order(order_id: str, payload: OrderPatch) -> Dict[str, Any]:
    updated = db.update_order(order_id, {"status": payload.status})
    if not updated:
        raise HTTPException(status_code=404, detail="Order not found")
    return updated


# --- Admin API ---
@app.get("/api/admin/overview", dependencies=[Depends(verify_admin)])
def admin_overview() -> Dict[str, Any]:
    products = db.list_products()
    stores = db.list_stores()
    orders = db.list_orders()
    revenue = sum(float(o.get("totalAmount") or 0) for o in orders)
    return {
        "db": db.status(),
        "total_products": len(products),
        "total_stores": len(stores),
        "total_orders": len(orders),
        "total_revenue": revenue,
        "settings": db.get_settings(),
    }


@app.post("/api/admin/products", dependencies=[Depends(verify_admin)])
def admin_create_or_update_product(payload: ProductUpsert) -> Dict[str, Any]:
    pid = payload.product_id or f"prod-{int(time.time() * 1000)}"
    doc = {
        "product_id": str(pid),
        "product_name": payload.product_name.strip(),
        "brand": payload.brand.strip(),
        "variant": payload.variant.strip(),
        "price": payload.price,
        "mrp": payload.mrp if payload.mrp is not None else payload.price,
        "inventory": payload.inventory,
        "is_sold_out": payload.is_sold_out,
        "category_slug": payload.category_slug.strip() or "general",
        "image_url": payload.image_url.strip(),
        "description": payload.description.strip(),
        "is_common": payload.is_common,
    }
    return db.upsert_product(doc)


@app.delete("/api/admin/products/{product_id}", dependencies=[Depends(verify_admin)])
def admin_delete_product(product_id: str) -> Dict[str, Any]:
    if not db.delete_product(product_id):
        raise HTTPException(status_code=404, detail="Product not found")
    return {"deleted": True}


@app.delete("/api/admin/stores/{slug}", dependencies=[Depends(verify_admin)])
def admin_delete_store(slug: str) -> Dict[str, Any]:
    if not db.delete_store(slug):
        raise HTTPException(status_code=404, detail="Store not found")
    return {"deleted": True}


@app.put("/api/admin/settings", dependencies=[Depends(verify_admin)])
def admin_update_settings(payload: SettingsUpdate) -> Dict[str, Any]:
    return db.update_settings(payload.model_dump(exclude_none=True))


@app.post("/api/admin/seed", dependencies=[Depends(verify_admin)])
def admin_reseed() -> Dict[str, Any]:
    counts = db.reseed(force=True)
    return {"reseeded": True, **counts}


# --- Static Frontend & Clean Store URLs ---
STATIC_FILES = {"index.html", "styles.css", "app.js", "store-data.js"}


@app.get("/")
def serve_root() -> FileResponse:
    return FileResponse(ROOT_DIR / "index.html")


@app.get("/{full_path:path}")
def serve_static_or_spa(full_path: str) -> FileResponse:
    if full_path in STATIC_FILES:
        return FileResponse(ROOT_DIR / full_path)
    return FileResponse(ROOT_DIR / "index.html")
