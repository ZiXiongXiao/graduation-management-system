#!/usr/bin/env python3
"""
Compare 数据/待导入 (canonical) vs 数据/raw-data/往届-24-25/待导入文件 (raw copy).
For each .xlsx/.xls under raw with the same relative path under canonical:
  - SHA256 match -> remove raw copy (duplicate)
  - SHA256 differ -> keep raw copy, report
If relative path only exists under raw -> keep raw copy, report

Non-Excel under raw are never deleted.

Usage:
  python scripts/dedupe_pending_import_excel.py              # delete duplicates
  python scripts/dedupe_pending_import_excel.py --dry-run  # report only
"""
from __future__ import annotations

import argparse
import hashlib
import os
import sys
from pathlib import Path


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def rel_paths(root: Path) -> dict[str, Path]:
    root = root.resolve()
    out: dict[str, Path] = {}
    if not root.is_dir():
        return out
    for p in root.rglob("*"):
        if p.is_file():
            rel = str(p.relative_to(root)).replace("\\", "/")
            out[rel] = p
    return out


def main() -> int:
    if sys.platform == "win32" and hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass

    ap = argparse.ArgumentParser(description="Remove raw Excel duplicates that match 待导入 byte-for-byte.")
    ap.add_argument("--dry-run", action="store_true", help="Only print actions, do not delete.")
    ap.add_argument(
        "--canonical",
        type=Path,
        default=None,
        help="Canonical tree (default: 数据/待导入 under repo root)",
    )
    ap.add_argument(
        "--raw",
        type=Path,
        default=None,
        help="Raw tree (default: 数据/raw-data/往届-24-25/待导入文件 under repo root)",
    )
    args = ap.parse_args()

    repo = Path(__file__).resolve().parents[1]
    canonical = (args.canonical or repo / "数据" / "待导入").resolve()
    raw_root = (args.raw or repo / "数据" / "raw-data" / "往届-24-25" / "待导入文件").resolve()

    canon_map = rel_paths(canonical)
    raw_map = rel_paths(raw_root)

    excel_ext = {".xlsx", ".xls"}
    to_delete: list[Path] = []
    mismatch: list[tuple[str, str, str, int, int]] = []  # rel, ha, hb, la, lb
    only_raw: list[str] = []

    for rel, rpath in sorted(raw_map.items()):
        ext = rpath.suffix.lower()
        if ext not in excel_ext:
            continue
        if rel not in canon_map:
            only_raw.append(rel)
            continue
        cpath = canon_map[rel]
        la = cpath.stat().st_size
        lb = rpath.stat().st_size
        if la != lb:
            ha = sha256_file(cpath)
            hb = sha256_file(rpath)
            mismatch.append((rel, ha, hb, la, lb))
            continue
        ha = sha256_file(cpath)
        hb = sha256_file(rpath)
        if ha == hb:
            to_delete.append(rpath)
        else:
            mismatch.append((rel, ha, hb, la, lb))

    print("=== 待导入去重（按相对路径 + SHA256）===")
    print(f"canonical: {canonical}  ({len(canon_map)} files)")
    print(f"raw:       {raw_root}  ({len(raw_map)} files)")
    print()
    print(f"Excel 与 canonical 二进制一致，将{'（dry-run）' if args.dry_run else ''}删除 raw 副本: {len(to_delete)}")
    print(f"Excel 同路径但内容不同（保留 raw）: {len(mismatch)}")
    print(f"Excel 仅在 raw（保留 raw）: {len(only_raw)}")

    if mismatch:
        print("\n--- 同路径 SHA256 不同（已保留 raw）---")
        for rel, ha, hb, la, lb in mismatch:
            print(f"  {rel}")
            print(f"    size canon={la} raw={lb}")
            print(f"    sha256 canon={ha}")
            print(f"    sha256 raw    ={hb}")

    if only_raw:
        print("\n--- 仅在 raw 的 Excel ---")
        for rel in only_raw:
            print(f"  {rel}")

    if args.dry_run and to_delete:
        print("\n--- dry-run：将删除的 raw 文件 ---")
        for p in to_delete:
            print(f"  {p.relative_to(raw_root)}")

    if not args.dry_run:
        for p in to_delete:
            p.unlink(missing_ok=True)
        # prune empty dirs under raw_root
        if raw_root.is_dir():
            for dirpath, dirnames, filenames in os.walk(raw_root, topdown=False):
                d = Path(dirpath)
                try:
                    if not any(d.iterdir()):
                        d.rmdir()
                except OSError:
                    pass

        left = list(raw_root.rglob("*")) if raw_root.is_dir() else []
        files_left = [p for p in left if p.is_file()]
        print(f"\n删除后 raw 剩余文件: {len(files_left)}")
        for p in sorted(files_left, key=lambda x: str(x)):
            print(f"  {p.relative_to(raw_root).as_posix()}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
