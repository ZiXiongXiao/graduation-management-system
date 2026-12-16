#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
校验单课成绩 xlsx 是否与后端 courseGradebookImport / courseGradebookParse 期望一致（可导入）。

逻辑对齐 server/lib/courseGradebookParse.ts 与 importOneCourseSheet：
- 方式 A：前 25 行×前 8 列内某格含「课程」「学分」，且 parseCourseHeaderLine 成功，则表头行 = 课程行 + 1
- 方式 B：前 45 行内找到「序号」+「学号」表头（春季简表）
- 数据行：列 B(索引1) 学号、C 姓名、D 班级、G(索引6) 成绩；学号为纯数字则计为一行可导入记录

与「A-2025年春季学生--按课程分类统计-已更新」同目录下的标准单课表一致；若源表为「选课/学籍」导出
（无「课程：…课程学分：」、表头为「学生类别/学号…」等），则当前后端无法解析，需向数据源索取与
2025 春或 `数据/待导入/拆分结果` 中既有单课 xlsx 相同模板的文件。

用法：
  pip install openpyxl
  set PYTHONIOENCODING=utf-8
  python scripts/validate_gradebook_xlsx.py
  python scripts/validate_gradebook_xlsx.py --roots "数据/待导入/拆分结果/A--2026年春季学生--按课程分类"
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

# Windows 终端尽量输出中文
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

try:
    from openpyxl import load_workbook
except ImportError:
    print("请先安装: pip install openpyxl", file=sys.stderr)
    sys.exit(1)

SKIP_SHEETS = {"合计", "删除重复", "删陳重复"}


def cell_str(v) -> str:
    if v is None:
        return ""
    if isinstance(v, bool):
        return str(v)
    if isinstance(v, (int, float)):
        if isinstance(v, float) and v.is_integer():
            return str(int(v))
        return str(v)
    return str(v).strip()


def normalize_student_no(v) -> str | None:
    s = cell_str(v).replace(".0", "").replace(" ", "")
    if not s or not re.fullmatch(r"\d+", s):
        return None
    return s


def parse_course_header_line(line: str) -> dict | None:
    if not line or "课程" not in line:
        return None
    m = re.search(
        r"课程[：:]\s*[（(]?(\d+)[）)]?\s*(.+?)\s+合班标志[：:](.+?)\s+课程学分[：:](\d+(?:\.\d+)?)",
        line,
    )
    if m:
        return {"course_code": m.group(1), "credits": float(m.group(4))}
    m2 = re.search(r"课程[：:]\s*[（(]?(\d+)[）)]?(.+?)\s+课程学分[：:](\d+(?:\.\d+)?)", line)
    if m2:
        return {"course_code": m2.group(1), "credits": float(m2.group(3))}
    return None


def sheet_to_grid(ws, max_rows: int = 200) -> list[list]:
    grid: list[list] = []
    for i, row in enumerate(ws.iter_rows(max_row=max_rows, values_only=True)):
        grid.append(list(row) if row else [])
    return grid


def find_course_meta_and_header_row(grid: list[list]) -> tuple[dict, int] | None:
    max_r = min(25, len(grid))
    for i in range(max_r):
        row = grid[i] if i < len(grid) else []
        max_c = min(8, len(row))
        for j in range(max_c):
            cell = row[j] if j < len(row) else None
            if not isinstance(cell, str):
                continue
            if "课程" not in cell or "学分" not in cell:
                continue
            meta = parse_course_header_line(cell)
            if meta:
                header_row = i + 1
                if header_row + 1 >= len(grid):
                    return None
                return meta, header_row
    return None


def find_data_header_row_only(grid: list[list]) -> int | None:
    max_r = min(45, len(grid))
    for i in range(max_r):
        row = grid[i] if i < len(grid) else []
        c0 = cell_str(row[0] if len(row) > 0 else "").replace(" ", "")
        c1 = cell_str(row[1] if len(row) > 1 else "").replace(" ", "")
        if "序号" in c0 and "学号" in c1:
            return i
    return None


def sniff_template_hint(grid: list[list]) -> str:
    """粗略区分成绩单模板 vs 选课/学籍类导出。"""
    if len(grid) >= 3:
        row3_a = cell_str(grid[2][0]) if len(grid[2]) > 0 else ""
        if "课程" in row3_a and "学分" in row3_a:
            return "成绩单模板（第3行含课程/学分元信息，与后端期望一致）"
        if "学生类别" in row3_a or "选课" in row3_a:
            return "疑似选课/学籍导出（非课程成绩册；缺少课程学分行，当前导入器不支持）"
    if len(grid) >= 1:
        r1 = cell_str(grid[0][0]) if len(grid[0]) > 0 else ""
        if r1 and "课程" not in r1 and len(grid) > 2:
            r3 = " ".join(cell_str(grid[2][j]) for j in range(min(6, len(grid[2]))))
            if "学号" in r3 and "序号" not in cell_str(grid[2][0]):
                return "疑似选课/学籍导出（表头含学号但首列非序号）"
    return "未知"


def analyze_sheet(ws, sheet_name: str) -> dict:
    grid = sheet_to_grid(ws, max_rows=250)
    found = find_course_meta_and_header_row(grid)
    mode = None
    header_row = None
    meta = None
    if found:
        meta, header_row = found
        mode = "course_line"
    else:
        hr = find_data_header_row_only(grid)
        if hr is not None:
            header_row = hr
            mode = "序号学号表头"

    data_start = None
    if header_row is not None:
        data_start = header_row + 1

    sample_ids = 0
    total_rows = 0
    if data_start is not None and data_start < len(grid):
        for r in range(data_start, len(grid)):
            row = grid[r]
            sid = normalize_student_no(row[1] if len(row) > 1 else None)
            if sid:
                total_rows += 1
                if sample_ids < 3:
                    sample_ids += 1

    ok = mode is not None and total_rows > 0
    if mode == "course_line":
        tpl = "与后端一致：含「课程…课程学分」元信息行（同 A-2025春拆分常用模板）"
    elif mode == "序号学号表头":
        tpl = "与后端一致：「序号+学号」表头简表（2026 春总表单 Sheet 拆出多为该格式）"
    else:
        tpl = sniff_template_hint(grid)
    return {
        "sheet": sheet_name,
        "mode": mode or "无法解析",
        "header_row_1based": header_row + 1 if header_row is not None else None,
        "data_rows_with_student_id": total_rows,
        "import_ok": ok,
        "meta_hint": meta,
        "template_hint": tpl,
    }


def analyze_workbook(path: Path) -> list[dict]:
    wb = load_workbook(path, read_only=True, data_only=True)
    results = []
    try:
        for name in wb.sheetnames:
            if name in SKIP_SHEETS:
                continue
            ws = wb[name]
            results.append(analyze_sheet(ws, name))
    finally:
        wb.close()
    return results


def pick_best_sheet(results: list[dict]) -> dict | None:
    """与单文件导入类似：第一个 import_ok 的 sheet。"""
    for r in results:
        if r.get("import_ok"):
            return r
    return None


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--root",
        action="append",
        dest="roots",
        help="要扫描的目录（可多次指定）；默认扫描内置对比目录",
    )
    args = parser.parse_args()

    repo = Path(__file__).resolve().parents[1]
    default_roots = [
        repo / "数据" / "待导入" / "拆分结果" / "A--2026年春季学生--按课程分类",
        repo / "数据" / "待导入" / "拆分结果" / "A-2025年春季学生--按课程分类统计-已更新",
        repo / "数据" / "raw-data" / "2026春课程成绩-raw" / "（8）--2026年春季学期",
        repo / "数据" / "raw-data" / "2026春课程成绩-raw" / "20260331--学生信息26春",
    ]
    if args.roots:
        roots = [(repo / Path(p)).resolve() for p in args.roots]
    else:
        roots = default_roots

    # 单文件：2025 秋总表
    single_files = [
        repo / "数据" / "raw-data" / "2025秋" / "A--2025年秋季学生--按课程分类-20260313.xlsx",
        repo
        / "数据"
        / "raw-data"
        / "2026春课程成绩-raw"
        / "20260331--学生信息26春"
        / "A--2026年春季学生--按课程分类.xlsx",
    ]

    print("=== 与后端 importCourseGradebookSingle / importOneCourseSheet 对齐的校验 ===\n")

    for sf in single_files:
        if not sf.exists():
            print(f"[跳过] 不存在: {sf.relative_to(repo)}")
            continue
        print(f"--- 工作簿（多 Sheet）: {sf.relative_to(repo)} ---")
        try:
            rows = analyze_workbook(sf)
        except Exception as e:
            print(f"  读取失败: {e}")
            continue
        for r in rows:
            st = "OK" if r["import_ok"] else "FAIL"
            print(
                f"  [{st}] {r['sheet']}: mode={r['mode']}, "
                f"data_rows={r['data_rows_with_student_id']}, header_line={r['header_row_1based']}"
            )
        best = pick_best_sheet(rows)
        if best:
            print(f"  => 首可用 Sheet（与后端尝试顺序一致）: {best['sheet']}")
            print(f"     模板提示: {best.get('template_hint', '')}\n")
        else:
            print("  => 无可用 Sheet（整本无法按当前规则导入）\n")

    for root in roots:
        if not root.exists():
            print(f"[跳过] 目录不存在: {root.relative_to(repo) if root.is_relative_to(repo) else root}")
            continue
        files = sorted(root.glob("*.xlsx"))
        print(f"--- 目录: {root.relative_to(repo)} ({len(files)} 个 xlsx) ---")
        ok_n = 0
        fail = []
        for f in files:
            if f.name.startswith("~$"):
                continue
            try:
                reports = analyze_workbook(f)
            except Exception as e:
                fail.append((f.name, str(e)))
                continue
            best = pick_best_sheet(reports)
            if best:
                ok_n += 1
            else:
                fail.append((f.name, "no sheet OK: " + "; ".join(f"{x['sheet']}:{x['mode']}" for x in reports)))

        print(f"  可导入（至少一 Sheet 有学号数据）: {ok_n}/{len(files)}")
        if fail:
            print("  失败或无法解析:")
            for name, err in fail[:25]:
                msg = err
                # 尝试读取首个 sheet 的模板提示
                fp = root / name
                if fp.exists():
                    try:
                        reps = analyze_workbook(fp)
                        if reps:
                            msg = f"{reps[0].get('template_hint', '')} | {err}"
                    except Exception:
                        pass
                print(f"    - {name}: {msg}")
            if len(fail) > 25:
                print(f"    ... 另有 {len(fail)-25} 个")
        print()

    print("说明: FAIL 表示未找到「课程+学分」元信息行且未找到「序号/学号」表头，或表头下无有效学号行。")


if __name__ == "__main__":
    main()
