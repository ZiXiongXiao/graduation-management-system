#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
从「与教务成绩册结构一致」的总表按 Sheet 拆成单课 xlsx，供 importCourseGradebookSingle 使用。

源（默认）：数据/raw-data/2026春课程成绩-raw/20260331--学生信息26春/A--2026年春季学生--按课程分类.xlsx
目标：      数据/待导入/拆分结果/A--2026年春季学生--按课程分类/<sheet名>.xlsx

跳过 Sheet：合计、删除重复（与后端 SKIP_SHEETS 一致）

依赖：pip install openpyxl

用法：python scripts/split_2026_spring_workbook.py
"""

from __future__ import annotations

import sys
from pathlib import Path

try:
    from openpyxl import Workbook, load_workbook
except ImportError:
    print("请先安装: pip install openpyxl", file=sys.stderr)
    sys.exit(1)

SKIP = {"合计", "删除重复", "删陳重复"}

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass


def copy_sheet_values(src, dst_ws) -> None:
    for row in src.iter_rows():
        for cell in row:
            dst_ws[cell.coordinate].value = cell.value


def main() -> None:
    repo = Path(__file__).resolve().parents[1]
    src_path = (
        repo
        / "数据"
        / "raw-data"
        / "2026春课程成绩-raw"
        / "20260331--学生信息26春"
        / "A--2026年春季学生--按课程分类.xlsx"
    )
    out_dir = (
        repo
        / "数据"
        / "待导入"
        / "拆分结果"
        / "A--2026年春季学生--按课程分类"
    )

    if not src_path.exists():
        print("源文件不存在:", src_path)
        sys.exit(1)

    out_dir.mkdir(parents=True, exist_ok=True)
    wb_src = load_workbook(src_path, data_only=False)
    n = 0
    try:
        for name in wb_src.sheetnames:
            if name in SKIP:
                continue
            ws_src = wb_src[name]
            wb_out = Workbook()
            wb_out.remove(wb_out.active)
            ws_dst = wb_out.create_sheet(title=name[:31])  # Excel sheet title limit
            copy_sheet_values(ws_src, ws_dst)
            dest_file = out_dir / f"{name}.xlsx"
            wb_out.save(dest_file)
            wb_out.close()
            n += 1
            print("OK", dest_file.relative_to(repo))
    finally:
        wb_src.close()

    print("完成，共写入", n, "个文件 ->", out_dir.relative_to(repo))


if __name__ == "__main__":
    main()
