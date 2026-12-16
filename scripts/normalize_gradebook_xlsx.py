#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
批量规范化课程成绩 Excel 文件
将 拆分结果 下所有 xlsx 转为与 2025/2026 新格式一致的统一格式

标准化格式:
  行1: 北方工业大学\n课 程 成 绩 临 时 记 录 单  (合并单元格 A1:G1)
  行2: （YYYY 年  春/秋季学期）               (合并单元格 A2:G2)
  行3: 课程：... 合班标志：... 课程学分：...   (合并单元格 A3:G3)
  行4: 序号 | 学号 | 姓名 | 班级 | 平时 | 期末 | 总评
  行5+: 数据行（学号、姓名、班级、成绩）

处理逻辑:
  1. 解析源文件中的课程元信息（课号、课名、学分、合班标志等）和学期
  2. 提取所有有效学生数据行
  3. 删除合并单元格
  4. 重建标准格式：统一表头3行 + 数据行
  5. 删除多余空白列和尾部附加行
  6. 从目录名推导学期（YYYY年春季/秋季）

输出: 数据/待导入/已更新课程数据0513/ 下保持原始子目录结构
"""

from __future__ import annotations

import re
import sys
import warnings
from pathlib import Path
from copy import copy

warnings.filterwarnings("ignore", category=UserWarning, module="openpyxl")

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

try:
    from openpyxl import Workbook, load_workbook
    from openpyxl.styles import Alignment, Font, Border, Side, PatternFill
    from openpyxl.utils import get_column_letter
except ImportError:
    print("请先安装: pip install openpyxl", file=sys.stderr)
    sys.exit(1)

SKIP_SHEETS = {"合计", "删除重复", "删陳重复"}


# ═══════════════════════════════════════════════════════════════════════════
# 工具函数
# ═══════════════════════════════════════════════════════════════════════════

def cell_str(v) -> str:
    """单元格值转字符串"""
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
    """标准化学号：纯数字字符串"""
    s = cell_str(v).replace(".0", "").replace(" ", "")
    if not s or not re.fullmatch(r"\d+", s):
        return None
    return s


def extract_semester_from_path(path: Path) -> str:
    """从文件路径中的目录名推导学期，如 'A--2022年秋季学生-按课程分类' → '2022 年  秋季学期'"""
    for part in path.parts:
        m = re.search(r"(\d{4})\s*年\s*(春|秋)季", part)
        if m:
            year = m.group(1)
            term = m.group(2)
            return f"{year} 年  {term}季学期"
    return "未知学期"


def extract_semester_raw(path: Path) -> str:
    """从路径提取原始学期文本，如 '2022年秋季'"""
    for part in path.parts:
        m = re.search(r"(\d{4})\s*年\s*(春|秋)季", part)
        if m:
            return f"{m.group(1)}年{m.group(2)}季"
    return "未知学期"


# ═══════════════════════════════════════════════════════════════════════════
# 解析源文件
# ═══════════════════════════════════════════════════════════════════════════

def parse_course_header_line(line: str) -> dict | None:
    """解析课程元信息行，对齐后端 parseCourseHeaderLine"""
    if not line or "课程" not in line:
        return None
    m = re.search(
        r"课程[：:]\s*[（(]?(\d+)[）)]?\s*(.+?)\s+合班标志[：:](.+?)\s+课程学分[：:](\d+(?:\.\d+)?)",
        line,
    )
    if m:
        return {
            "course_code": m.group(1),
            "course_name": m.group(2).strip(),
            "合班标志": m.group(3).strip(),
            "credits": float(m.group(4)),
        }
    m2 = re.search(r"课程[：:]\s*[（(]?(\d+)[）)]?(.+?)\s+课程学分[：:](\d+(?:\.\d+)?)", line)
    if m2:
        return {
            "course_code": m2.group(1),
            "course_name": m2.group(2).strip(),
            "合班标志": "",
            "credits": float(m2.group(3)),
        }
    return None


def find_course_meta(grid: list[list], max_rows: int = 25, max_cols: int = 8) -> dict | None:
    """在前 N 行中搜索课程元信息行"""
    for i in range(min(max_rows, len(grid))):
        row = grid[i]
        for j in range(min(max_cols, len(row))):
            cell = row[j] if j < len(row) else None
            if not isinstance(cell, str):
                continue
            if "课程" not in cell or "学分" not in cell:
                continue
            meta = parse_course_header_line(cell)
            if meta:
                return meta
    return None


def find_header_row(grid: list[list], max_rows: int = 45) -> tuple[int | None, int | None]:
    """找到序号+学号表头行和列的起始索引（0-based），兼容空格变体和列偏移"""
    for i in range(min(max_rows, len(grid))):
        row = grid[i]
        # 尝试 A列起始 和 B列起始（某些旧文件序号在B列）
        for col_start in range(min(3, len(row))):
            c0 = cell_str(row[col_start] if len(row) > col_start else "").replace(" ", "")
            c1 = cell_str(row[col_start + 1] if len(row) > col_start + 1 else "").replace(" ", "")
            if "序号" in c0 and "学号" in c1:
                return i, col_start
    return None, None


def extract_data_rows(grid: list[list], header_row_idx: int, col_offset: int = 0) -> list[dict]:
    """从表头行之后提取所有有效学生数据行，保留平时/期末/总评"""
    rows = []
    for ri in range(header_row_idx + 1, len(grid)):
        row = grid[ri]
        # 根据列偏移量读取各列
        c = col_offset  # 列起始偏移
        sid = normalize_student_no(row[c + 1] if len(row) > c + 1 else None)
        if not sid:
            continue
        name = cell_str(row[c + 2] if len(row) > c + 2 else None)
        major_class = cell_str(row[c + 3] if len(row) > c + 3 else None)

        # 标准格式: +4平时, +5期末, +6总评
        usual = cell_str(row[c + 4] if len(row) > c + 4 else None)
        final = cell_str(row[c + 5] if len(row) > c + 5 else None)
        total = cell_str(row[c + 6] if len(row) > c + 6 else None)

        # 特殊处理：2022秋企业级大数据（成绩在H,J,L列，索引7,9,11）
        if total == "" and len(row) > 11:
            alt_score = cell_str(row[11])
            if alt_score and re.match(r"\d+", alt_score):
                total = alt_score

        rows.append({
            "学号": sid,
            "姓名": name,
            "班级": major_class,
            "平时": usual,
            "期末": final,
            "总评": total,
        })
    return rows


def extract_semester_from_grid(grid: list[list], max_rows: int = 10) -> str | None:
    """从前N行中提取学期信息，如 '（2022 年  秋季学期）'"""
    for i in range(min(max_rows, len(grid))):
        row = grid[i]
        for j in range(min(3, len(row))):
            v = cell_str(row[j])
            m = re.search(r"(\d{4})\s*年\s*(春|秋)季\s*学期", v)
            if m:
                return f"{m.group(1)} 年  {m.group(2)}季学期"
    return None


# ═══════════════════════════════════════════════════════════════════════════
# 构建标准化输出文件
# ═══════════════════════════════════════════════════════════════════════════

def build_standard_workbook(
    course_meta: dict | None,
    semester_text: str,
    data_rows: list[dict],
    sheet_name: str = "Sheet1",
) -> Workbook:
    """
    按标准格式构建新的 Workbook:
      行1: 北方工业大学\n课 程 成 绩 临 时 记 录 单 (合并 A1:G1)
      行2: （YYYY 年  春/秋季学期）(合并 A2:G2)
      行3: 课程：... 合班标志：... 课程学分：... (合并 A3:G3)
      行4: 序号 | 学号 | 姓名 | 班级 | 平时 | 期末 | 总评
      行5+: 数据
    """
    wb = Workbook()
    ws = wb.active
    ws.title = sheet_name[:31]

    # ── 行1: 学校名 + 标题 ──
    ws["A1"] = "北方工业大学\n课 程 成 绩 临 时 记 录 单"
    ws.merge_cells("A1:G1")

    # ── 行2: 学期 ──
    ws["A2"] = f"（{semester_text}）"
    ws.merge_cells("A2:G2")

    # ── 行3: 课程元信息 ──
    if course_meta:
        code = course_meta.get("course_code", "")
        name = course_meta.get("course_name", "")
        flag = course_meta.get("合班标志", "")
        credits = course_meta.get("credits", "")
        if code:
            line3 = f"课程：({code}){name}  合班标志：{flag}  课程学分：{credits}"
        else:
            line3 = f"课程：{name}  合班标志：{flag}  课程学分：{credits}"
    else:
        line3 = sheet_name  # 无元信息时用sheet名
    ws["A3"] = line3
    ws.merge_cells("A3:G3")

    # ── 行4: 列标题 ──
    headers = ["序号", "学 号", "姓 名", "班 级", "平 时", "期 末", "总 评"]
    for ci, h in enumerate(headers):
        ws.cell(row=4, column=ci + 1, value=h)

    # ── 行5+: 数据 ──
    for idx, dr in enumerate(data_rows):
        row_num = 5 + idx
        ws.cell(row=row_num, column=1, value=idx + 1)
        ws.cell(row=row_num, column=2, value=dr["学号"])
        ws.cell(row=row_num, column=3, value=dr["姓名"])
        ws.cell(row=row_num, column=4, value=dr["班级"])
        ws.cell(row=row_num, column=5, value=dr["平时"])
        ws.cell(row=row_num, column=6, value=dr["期末"])
        ws.cell(row=row_num, column=7, value=dr["总评"])

    # ── 列宽 ──
    ws.column_dimensions["A"].width = 6    # 序号
    ws.column_dimensions["B"].width = 14   # 学号
    ws.column_dimensions["C"].width = 10   # 姓名
    ws.column_dimensions["D"].width = 16   # 班级
    ws.column_dimensions["E"].width = 8    # 平时
    ws.column_dimensions["F"].width = 8    # 期末
    ws.column_dimensions["G"].width = 8    # 总评

    # ── 样式：标题行居中 ──
    center_align = Alignment(horizontal="center", vertical="center", wrap_text=True)
    for row_idx in [1, 2, 3]:
        for col_idx in range(1, 8):
            cell = ws.cell(row=row_idx, column=col_idx)
            cell.alignment = center_align

    # 表头行居中
    header_align = Alignment(horizontal="center", vertical="center")
    for col_idx in range(1, 8):
        cell = ws.cell(row=4, column=col_idx)
        cell.alignment = header_align

    return wb


# ═══════════════════════════════════════════════════════════════════════════
# 处理单个文件
# ═══════════════════════════════════════════════════════════════════════════

def process_file(src_path: Path, dst_path: Path) -> dict:
    """处理一个 xlsx 文件，返回处理结果摘要"""
    result = {
        "file": src_path.name,
        "status": "ok",
        "errors": [],
        "warnings": [],
        "data_rows": 0,
    }

    try:
        wb_src = load_workbook(src_path, data_only=True)
    except Exception as e:
        result["status"] = "error"
        result["errors"].append(f"读取失败: {e}")
        return result

    try:
        # 找第一个有效 Sheet
        target_ws = None
        target_name = None
        for name in wb_src.sheetnames:
            if name in SKIP_SHEETS:
                continue
            target_ws = wb_src[name]
            target_name = name
            break

        if target_ws is None:
            result["status"] = "error"
            result["errors"].append("无有效 Sheet")
            return result

        # 读取 grid
        grid = []
        for row in target_ws.iter_rows(max_row=target_ws.max_row, values_only=True):
            grid.append(list(row) if row else [])

        # 提取课程元信息
        course_meta = find_course_meta(grid)

        # 提取学期
        semester = extract_semester_from_grid(grid)
        if not semester:
            semester = extract_semester_from_path(src_path)
            result["warnings"].append(f"文件内未找到学期信息，从路径推导: {semester}")

        # 找表头行和列偏移
        header_row_idx, col_offset = find_header_row(grid)
        if header_row_idx is None:
            result["status"] = "error"
            result["errors"].append("未找到序号+学号表头行")
            return result

        # 提取数据行
        data_rows = extract_data_rows(grid, header_row_idx, col_offset or 0)
        result["data_rows"] = len(data_rows)

        if not data_rows:
            result["status"] = "warning"
            result["warnings"].append("表头下无有效学号数据行")
            return result

        # 如果没有课程元信息，用sheet名构造
        if not course_meta:
            result["warnings"].append("文件内未找到课程元信息行")
            # 尝试从文件名或sheet名获取课名
            raw_name = target_name or src_path.stem
            course_meta = {
                "course_code": "",
                "course_name": raw_name,
                "合班标志": "",
                "credits": 0,
            }

        # 构建标准化文件
        sheet_title = target_name or src_path.stem
        wb_out = build_standard_workbook(course_meta, semester, data_rows, sheet_title)

        # 保存
        dst_path.parent.mkdir(parents=True, exist_ok=True)
        wb_out.save(dst_path)
        wb_out.close()

    except Exception as e:
        result["status"] = "error"
        result["errors"].append(f"处理失败: {e}")
    finally:
        wb_src.close()

    return result


# ═══════════════════════════════════════════════════════════════════════════
# 主流程
# ═══════════════════════════════════════════════════════════════════════════

def main() -> None:
    repo = Path(__file__).resolve().parents[1]
    src_base = repo / "数据" / "待导入" / "拆分结果"
    dst_base = repo / "数据" / "待导入" / "已更新课程数据0513"

    if not src_base.exists():
        print("源目录不存在:", src_base)
        sys.exit(1)

    # 创建输出目录
    dst_base.mkdir(parents=True, exist_ok=True)

    # 统计
    total = 0
    ok = 0
    warnings_count = 0
    errors_count = 0
    details = []

    # 遍历所有子目录
    for folder in sorted(src_base.iterdir()):
        if not folder.is_dir():
            continue
        files = sorted(folder.glob("*.xlsx"))
        if not files:
            continue

        print(f"\n{'━'*70}")
        print(f"目录: {folder.name} ({len(files)} 个文件)")
        print(f"{'━'*70}")

        for f in files:
            if f.name.startswith("~$"):
                continue
            total += 1

            # 保持子目录结构
            rel_dir = f.parent.relative_to(src_base)
            dst_dir = dst_base / rel_dir
            dst_file = dst_dir / f.name

            r = process_file(f, dst_file)

            if r["status"] == "ok":
                ok += 1
                print(f"  ✓ {f.name}: {r['data_rows']} 条数据")
            elif r["status"] == "warning":
                ok += 1
                warnings_count += 1
                print(f"  ⚠ {f.name}: {r['data_rows']} 条数据, 警告: {'; '.join(r['warnings'])}")
            else:
                errors_count += 1
                print(f"  ✗ {f.name}: 错误 - {'; '.join(r['errors'])}")

            details.append(r)

    # 汇总
    print(f"\n{'═'*70}")
    print(f"处理完成!")
    print(f"  总计: {total} 个文件")
    print(f"  成功: {ok} 个")
    print(f"  警告: {warnings_count} 个")
    print(f"  失败: {errors_count} 个")
    print(f"  输出目录: {dst_base}")

    # 保存处理日志
    log_file = dst_base / "处理日志.txt"
    with open(log_file, "w", encoding="utf-8") as f:
        f.write("课程成绩 Excel 文件规范化处理日志\n")
        f.write(f"处理时间: 2026-05-13\n")
        f.write(f"源目录: {src_base}\n")
        f.write(f"输出目录: {dst_base}\n")
        f.write(f"总计: {total}, 成功: {ok}, 警告: {warnings_count}, 失败: {errors_count}\n\n")
        for r in details:
            status_mark = "✓" if r["status"] == "ok" else ("⚠" if r["status"] == "warning" else "✗")
            f.write(f"{status_mark} {r['file']}: {r['data_rows']}条")
            if r["warnings"]:
                f.write(f", 警告: {'; '.join(r['warnings'])}")
            if r["errors"]:
                f.write(f", 错误: {'; '.join(r['errors'])}")
            f.write("\n")

    print(f"  处理日志: {log_file}")


if __name__ == "__main__":
    main()
