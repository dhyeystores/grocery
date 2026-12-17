import json
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from pymongo import MongoClient

import tempfile

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

MONGODB_URI = os.getenv("MONGODB_URI", "").strip()
MONGODB_DB = os.getenv("MONGODB_DB", "freshcart").strip() or "freshcart"
ADMIN_PIN = os.getenv("ADMIN_PIN", "1234").strip() or "1234"
SEED_FILE = BASE_DIR / "seed_50_products.json"
LOCAL_DB_FILE = (
    BASE_DIR / "local_db.json"
    if os.access(BASE_DIR, os.W_OK)
    else Path(tempfile.gettempdir()) / "freshcart_local_db.json"
)

DEFAULT_SETTINGS = {
    "key": "site_settings",
    "platform_name": "FreshCart",
    "announcement": "10–15 min local delivery & self-takeaway from your neighbourhood kirana!",
    "support_whatsapp": "918866697016",
}


def build_default_stores(products: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    all_ids = [str(p["product_id"]) for p in products]
    first_half = all_ids[:30]
    second_half = all_ids[15:]
    return [
        {
            "slug": "jay-mataji-provision-store",
            "name": "Jay Mataji Provision Store",
            "area": "Navrangpura, Ahmedabad",
            "whatsapp": "918866697016",
            "upiId": "dhyeyp254@oksbi",
            "mapsUrl": "https://maps.google.com/?q=23.0365,72.5611",
            "lat": 23.0365,
            "lng": 72.5611,
            "supportsDelivery": True,
            "supportsTakeaway": True,
            "isActive": True,
            "productIds": first_half,
        },
        {
            "slug": "shree-ganesh-kirana",
            "name": "Shree Ganesh Kirana & Mart",
            "area": "Satellite, Ahmedabad",
            "whatsapp": "919876543210",
            "upiId": "ganeshmart@okicici",
            "mapsUrl": "https://maps.google.com/?q=23.0258,72.5072",
            "lat": 23.0258,
            "lng": 72.5072,
            "supportsDelivery": True,
            "supportsTakeaway": True,
            "isActive": True,
            "productIds": second_half,
        },
    ]


class DatabaseAdapter:
    """MongoDB Atlas adapter with automatic local JSON fallback when MONGODB_URI is not configured."""

    def __init__(self) -> None:
        self.mode = "local_json"
        self.error: Optional[str] = None
        self.client: Optional[MongoClient] = None
        self.db = None

        if MONGODB_URI and "<username>" not in MONGODB_URI:
            try:
                self.client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=5000)
                self.client.admin.command("ping")
                self.db = self.client[MONGODB_DB]
                self.db["products"].create_index("product_id", unique=True)
                self.db["stores"].create_index("slug", unique=True)
                self.db["orders"].create_index("id", unique=True)
                self.mode = "mongodb_atlas"
            except Exception as exc:
                self.error = str(exc)
                self.client = None
                self.db = None
                self.mode = "local_json"

        self._ensure_seeded()

    def _load_local(self) -> Dict[str, Any]:
        if not LOCAL_DB_FILE.exists():
            return {"products": [], "stores": [], "orders": [], "settings": dict(DEFAULT_SETTINGS)}
        return json.loads(LOCAL_DB_FILE.read_text(encoding="utf-8"))

    def _save_local(self, data: Dict[str, Any]) -> None:
        LOCAL_DB_FILE.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")

    def _ensure_seeded(self) -> None:
        if self.mode == "mongodb_atlas":
            if self.db["products"].count_documents({}) == 0:
                self.reseed(force=False)
            elif self.db["settings"].count_documents({"key": "site_settings"}) == 0:
                self.db["settings"].insert_one(dict(DEFAULT_SETTINGS))
        else:
            if not LOCAL_DB_FILE.exists():
                self.reseed(force=True)

    def reseed(self, force: bool = True) -> Dict[str, int]:
        seed_products = json.loads(SEED_FILE.read_text(encoding="utf-8"))
        default_stores = build_default_stores(seed_products)

        if self.mode == "mongodb_atlas":
            if force:
                self.db["products"].delete_many({})
                self.db["stores"].delete_many({})
            if self.db["products"].count_documents({}) == 0:
                self.db["products"].insert_many([dict(p) for p in seed_products])
            if self.db["stores"].count_documents({}) == 0:
                self.db["stores"].insert_many([dict(s) for s in default_stores])
            if self.db["settings"].count_documents({"key": "site_settings"}) == 0:
                self.db["settings"].insert_one(dict(DEFAULT_SETTINGS))
            return {
                "products": self.db["products"].count_documents({}),
                "stores": self.db["stores"].count_documents({}),
            }

        data = self._load_local() if not force else {"orders": []}
        data["products"] = seed_products
        data["stores"] = default_stores
        data.setdefault("orders", [])
        data.setdefault("settings", dict(DEFAULT_SETTINGS))
        self._save_local(data)
        return {"products": len(seed_products), "stores": len(default_stores)}

    def status(self) -> Dict[str, Any]:
        return {
            "mode": self.mode,
            "database": MONGODB_DB if self.mode == "mongodb_atlas" else LOCAL_DB_FILE.name,
            "error": self.error,
        }

    # --- Products ---
    def list_products(self) -> List[Dict[str, Any]]:
        if self.mode == "mongodb_atlas":
            return list(self.db["products"].find({}, {"_id": 0}))
        return self._load_local().get("products", [])

    def get_product(self, product_id: str) -> Optional[Dict[str, Any]]:
        if self.mode == "mongodb_atlas":
            return self.db["products"].find_one({"product_id": str(product_id)}, {"_id": 0})
        return next((p for p in self.list_products() if str(p["product_id"]) == str(product_id)), None)

    def upsert_product(self, product: Dict[str, Any]) -> Dict[str, Any]:
        pid = str(product["product_id"])
        product["product_id"] = pid
        if self.mode == "mongodb_atlas":
            self.db["products"].update_one({"product_id": pid}, {"$set": product}, upsert=True)
            return self.get_product(pid) or product
        data = self._load_local()
        products = data.get("products", [])
        idx = next((i for i, p in enumerate(products) if str(p["product_id"]) == pid), None)
        if idx is None:
            products.insert(0, product)
        else:
            products[idx] = {**products[idx], **product}
        data["products"] = products
        self._save_local(data)
        return product

    def delete_product(self, product_id: str) -> bool:
        pid = str(product_id)
        if self.mode == "mongodb_atlas":
            res = self.db["products"].delete_one({"product_id": pid})
            return res.deleted_count > 0
        data = self._load_local()
        before = len(data.get("products", []))
        data["products"] = [p for p in data.get("products", []) if str(p["product_id"]) != pid]
        self._save_local(data)
        return len(data["products"]) < before

    # --- Stores ---
    def list_stores(self) -> List[Dict[str, Any]]:
        if self.mode == "mongodb_atlas":
            return list(self.db["stores"].find({}, {"_id": 0}))
        return self._load_local().get("stores", [])

    def get_store(self, slug: str) -> Optional[Dict[str, Any]]:
        if self.mode == "mongodb_atlas":
            return self.db["stores"].find_one({"slug": slug}, {"_id": 0})
        return next((s for s in self.list_stores() if s["slug"] == slug), None)

    def upsert_store(self, store: Dict[str, Any]) -> Dict[str, Any]:
        slug = store["slug"]
        if self.mode == "mongodb_atlas":
            self.db["stores"].update_one({"slug": slug}, {"$set": store}, upsert=True)
            return self.get_store(slug) or store
        data = self._load_local()
        stores = data.get("stores", [])
        idx = next((i for i, s in enumerate(stores) if s["slug"] == slug), None)
        if idx is None:
            stores.append(store)
        else:
            stores[idx] = {**stores[idx], **store}
        data["stores"] = stores
        self._save_local(data)
        return store

    def delete_store(self, slug: str) -> bool:
        if self.mode == "mongodb_atlas":
            res = self.db["stores"].delete_one({"slug": slug})
            return res.deleted_count > 0
        data = self._load_local()
        before = len(data.get("stores", []))
        data["stores"] = [s for s in data.get("stores", []) if s["slug"] != slug]
        self._save_local(data)
        return len(data["stores"]) < before

    # --- Orders ---
    def list_orders(self, store_slug: Optional[str] = None) -> List[Dict[str, Any]]:
        if self.mode == "mongodb_atlas":
            query = {"storeSlug": store_slug} if store_slug else {}
            return list(self.db["orders"].find(query, {"_id": 0}))
        orders = self._load_local().get("orders", [])
        if store_slug:
            return [o for o in orders if o.get("storeSlug") == store_slug]
        return orders

    def insert_order(self, order: Dict[str, Any]) -> Dict[str, Any]:
        if self.mode == "mongodb_atlas":
            self.db["orders"].insert_one(dict(order))
            return order
        data = self._load_local()
        data.setdefault("orders", []).append(order)
        self._save_local(data)
        return order

    def update_order(self, order_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        if self.mode == "mongodb_atlas":
            self.db["orders"].update_one({"id": order_id}, {"$set": patch})
            return self.db["orders"].find_one({"id": order_id}, {"_id": 0})
        data = self._load_local()
        for o in data.get("orders", []):
            if o.get("id") == order_id:
                o.update(patch)
                self._save_local(data)
                return o
        return None

    # --- Dynamic Site Settings ---
    def get_settings(self) -> Dict[str, Any]:
        if self.mode == "mongodb_atlas":
            doc = self.db["settings"].find_one({"key": "site_settings"}, {"_id": 0})
            return doc or dict(DEFAULT_SETTINGS)
        return self._load_local().get("settings", dict(DEFAULT_SETTINGS))

    def update_settings(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        current = self.get_settings()
        updated = {**current, **patch, "key": "site_settings"}
        if self.mode == "mongodb_atlas":
            self.db["settings"].update_one({"key": "site_settings"}, {"$set": updated}, upsert=True)
            return updated
        data = self._load_local()
        data["settings"] = updated
        self._save_local(data)
        return updated


db = DatabaseAdapter()
