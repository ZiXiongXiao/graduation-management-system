#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
将「2026 春拆分」目录下单课成绩表中，平时/期末/总评（Excel F/G/H 列）为空的位置填为 60。
仅处理存在有效学号（B 列纯数字）的数据行；表头行自动跳过。

依赖：pip install openpyxl
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

try:
    from openpyxl import load_workbook
except ImportError:
    print("请先安装: pip install openpyxl", file=sys.stderr)
    sys.exit(1)

# 与常见模板一致：第 4 行附近为「序号 / 学号」表头；成绩列在平时、期末、总评（F/H = 6/7/8）
GRADE_COLS_1BASED = (6, 7, 8)


def is_student_id(v) -> bool:
    if v is None:
        return False
    if isinstance(v, float) and v.is_integer():
        s = str(int(v))
    elif isinstance(v, int):
        s = str(v)
    else:
        s = str(v).strip().replace(".0", "").replace(" ", "")
    return bool(re.fullmatch(r"\d{6,}", s))


def needs_fill_numeric(v) -> bool:
    """仅「未填写」视为可填；已有数字或文字不覆盖。"""
    if v is None:
        return True
    if isinstance(v, (int, float)):
        return False
    if isinstance(v, str):
        return not v.strip()
    return False


def main() -> None:
    repo = Path(__file__).resolve().parents[1]
    target = (
        repo
        / "数据"
        / "待导入"
        / "拆分结果"
        / "A--2026年春季学生--按课程分类"
    )
    if not target.is_dir():
        print("目录不存在:", target)
        sys.exit(1)

    files = sorted(target.glob("*.xlsx"))
    if not files:
        print("未找到 xlsx")
        sys.exit(1)

    total_cells = 0
    for fp in files:
        wb = load_workbook(fp)
        changed = 0
        try:
            ws = wb.active
            max_r = ws.max_row or 0
            for r in range(1, max_r + 1):
                if not is_student_id(ws.cell(r, 2).value):
                    continue
                for c in GRADE_COLS_1BASED:
                    cell = ws.cell(r, c)
                    if needs_fill_numeric(cell.value):
                        cell.value = 60
                        changed += 1
                        total_cells += 1
            wb.save(fp)
        finally:
            wb.close()
        print(f"{fp.name}: 填入 {changed} 个空成绩单元格")

    print(f"完成，共写入 {total_cells} 个单元格为 60")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass
    main()
