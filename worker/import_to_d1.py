"""Convert output/products.jsonl (+ listings.jsonl metadata) into chunked SQL batches for Cloudflare D1.

Usage:
  1. Generate SQL batches:
       python worker/import_to_d1.py
  2. Upload directly to remote Cloudflare D1 (no GitHub required):
       python worker/import_to_d1.py --execute --db blinkit-catalog
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path
from typing import Any


def sql_str(val: Any) -> str:
    if val is None:
        return "NULL"
    s = str(val).replace("'", "''")
    return f"'{s}'"


def sql_num(val: Any) -> str:
    if val is None or val == "":
        return "NULL"
    try:
        return str(float(val) if isinstance(val, float) or "." in str(val) else int(val))
    except (TypeError, ValueError):
        return "NULL"


def load_listings_meta(listings_path: Path) -> dict[str, dict[str, Any]]:
    meta: dict[str, dict[str, Any]] = {}
    if not listings_path.exists():
        return meta
    with listings_path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            pid = str(obj.get("product_id") or "")
            if pid:
                meta[pid] = {
                    "l0_cat": obj.get("l0_cat"),
                    "l1_cat": obj.get("l1_cat"),
                    "category_slug": obj.get("category_slug"),
                }
    return meta


def build_upsert_sql(item: dict[str, Any], cat_meta: dict[str, Any]) -> str:
    pid = str(item.get("product_id") or "")
    name = item.get("product_name") or item.get("name") or ""
    brand = item.get("brand")
    attrs = item.get("attributes") or {}
    description = attrs.get("Description") if isinstance(attrs, dict) else None

    l0_cat = cat_meta.get("l0_cat")
    l1_cat = cat_meta.get("l1_cat")
    cat_slug = cat_meta.get("category_slug")

    return (
        "INSERT OR REPLACE INTO products ("
        "product_id, group_id, merchant_id, product_name, brand, variant, "
        "price, mrp, inventory, is_sold_out, rating, rating_count, offer, "
        "description, l0_cat, l1_cat, category_slug, "
        "images_json, categories_json, attributes_json, product_url"
        ") VALUES ("
        f"{sql_str(pid)}, {sql_str(item.get('group_id'))}, {sql_str(item.get('merchant_id'))}, "
        f"{sql_str(name)}, {sql_str(brand)}, {sql_str(item.get('variant'))}, "
        f"{sql_num(item.get('price'))}, {sql_num(item.get('mrp'))}, {sql_num(item.get('inventory'))}, "
        f"{1 if item.get('is_sold_out') else 0}, {sql_num(item.get('rating'))}, "
        f"{sql_str(item.get('rating_count'))}, {sql_str(item.get('offer'))}, "
        f"{sql_str(description)}, {sql_str(l0_cat)}, {sql_str(l1_cat)}, {sql_str(cat_slug)}, "
        f"{sql_str(json.dumps(item.get('images') or [], ensure_ascii=False))}, "
        f"{sql_str(json.dumps(item.get('categories') or [], ensure_ascii=False))}, "
        f"{sql_str(json.dumps(attrs, ensure_ascii=False))}, "
        f"{sql_str(item.get('product_url'))}"
        ");"
    )


def generate_batches(
    products_path: Path,
    listings_path: Path,
    out_dir: Path,
    batch_size: int,
) -> list[Path]:
    if not products_path.exists():
        raise FileNotFoundError(f"Products file not found: {products_path}")

    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.sql"):
        old.unlink()

    listings_meta = load_listings_meta(listings_path)
    batches: list[Path] = []
    statements: list[str] = []
    batch_idx = 1
    total = 0

    def flush_batch() -> None:
        nonlocal batch_idx, statements
        if not statements:
            return
        batch_path = out_dir / f"batch_{batch_idx:04d}.sql"
        batch_path.write_text("\n".join(statements) + "\n", encoding="utf-8")
        batches.append(batch_path)
        statements = []
        batch_idx += 1

    with products_path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                item = json.loads(line)
            except json.JSONDecodeError:
                continue
            pid = str(item.get("product_id") or "")
            if not pid:
                continue
            prod_sql = build_upsert_sql(item, listings_meta.get(pid, {}))
            statements.append(prod_sql)
            total += 1
            if total % batch_size == 0:
                flush_batch()

    flush_batch()
    fts_rebuild_path = out_dir / "rebuild_fts.sql"
    fts_rebuild_path.write_text(
        "DELETE FROM products_fts;\n"
        "INSERT INTO products_fts (product_id, product_name, brand, description)\n"
        "SELECT product_id, product_name, brand, description FROM products;\n",
        encoding="utf-8",
    )
    batches.append(fts_rebuild_path)
    print(f"[import] Generated {len(batches) - 1} SQL batch files + rebuild_fts.sql for {total} products in {out_dir}")
    return batches


def execute_batches(batches: list[Path], db_name: str, worker_dir: Path, remote: bool) -> None:
    target_flag = "--remote" if remote else "--local"
    for idx, batch_path in enumerate(batches, start=1):
        cmd = [
            "npx",
            "wrangler",
            "d1",
            "execute",
            db_name,
            target_flag,
            "--yes",
            f"--file={batch_path.resolve()}",
        ]
        print(f"[import] Executing {idx}/{len(batches)}: {batch_path.name}")
        result = subprocess.run(cmd, cwd=worker_dir, shell=(sys.platform == "win32"))
        if result.returncode != 0:
            raise RuntimeError(f"wrangler d1 execute failed on {batch_path.name} (exit {result.returncode})")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate and optionally execute D1 SQL batches from products.jsonl.")
    parser.add_argument("--products", default="output/products.jsonl", help="Path to products.jsonl")
    parser.add_argument("--listings", default="output/listings.jsonl", help="Path to listings.jsonl for category metadata")
    parser.add_argument("--out-dir", default="worker/sql_batches", help="Directory for generated SQL batch files")
    parser.add_argument("--batch-size", type=int, default=400, help="Products per SQL batch file (default: 400)")
    parser.add_argument("--execute", action="store_true", help="Run wrangler d1 execute on all generated batches")
    parser.add_argument("--db", default="blinkit-catalog", help="D1 database name (default: blinkit-catalog)")
    parser.add_argument("--local", action="store_true", help="Execute against local D1 instead of --remote")
    args = parser.parse_args()

    batches = generate_batches(
        products_path=Path(args.products),
        listings_path=Path(args.listings),
        out_dir=Path(args.out_dir),
        batch_size=args.batch_size,
    )
    if args.execute:
        execute_batches(
            batches=batches,
            db_name=args.db,
            worker_dir=Path("worker"),
            remote=not args.local,
        )
        print("[import] All batches uploaded to D1 successfully.")


if __name__ == "__main__":
    main()
