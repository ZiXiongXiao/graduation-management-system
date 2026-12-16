#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
生成软著鉴别材料：源程序/说明书 的 md、pdf、docx，输出至项目根与 copyright/
用法（在项目根目录）: python scripts/build_copyright_pdf.py
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "copyright"
SOFTWARE_NAME = "微专业结业审核管理系统"
VERSION = "V1.0"
HEADER = f"{SOFTWARE_NAME} {VERSION}"
LINES_PER_PAGE = 50
FRONT_PAGES = 30
BACK_PAGES = 30

SOURCE_ORDER = [
    "server/index.ts",
    "server/config/collections.ts",
    "server/config/db.ts",
    "server/lib/auth.ts",
    "server/lib/competitionCutoff.ts",
    "server/lib/courseGradebookParse.ts",
    "server/lib/filenameUtf8.ts",
    "server/lib/semesterRank.ts",
    "server/services/auditLog.ts",
    "server/services/competitionImport.ts",
    "server/services/courseGradebookImport.ts",
    "server/services/ensureIndexes.ts",
    "server/services/filterExportDetail.ts",
    "server/services/graduatedStudentsImport.ts",
    "server/services/graduationSnapshot.ts",
    "server/services/microMajorRosterImport.ts",
    "server/services/studentFilterMatch.ts",
    "server/services/studentFilterQuery.ts",
    "server/routes/v1Admin.ts",
    "server/routes/v1Audit.ts",
    "server/routes/v1Graduation.ts",
    "server/routes/v1Import.ts",
    "server/routes/v1Students.ts",
    "server/types/auth.ts",
    "server/types/domain.ts",
    "server/types/graduation.ts",
    "web/src/main.tsx",
    "web/src/App.tsx",
    "web/src/api/client.ts",
    "web/src/session.ts",
    "web/src/layout/AppLayout.tsx",
    "web/src/pages/LoginPage.tsx",
    "web/src/pages/HomePage.tsx",
    "web/src/pages/ImportPage.tsx",
    "web/src/pages/StudentsPage.tsx",
    "web/src/pages/StudentDetailPage.tsx",
    "web/src/pages/CoursesPage.tsx",
    "web/src/pages/FilterPage.tsx",
    "web/src/pages/GraduationPage.tsx",
    "web/src/pages/AuditLogPage.tsx",
    "web/src/pages/StatsPage.tsx",
    "web/src/pages/AdminPage.tsx",
    "scripts/import-test-data.ts",
]


def collect_source_lines() -> list[str]:
    lines: list[str] = []
    for rel in SOURCE_ORDER:
        path = ROOT / rel
        if not path.is_file():
            raise FileNotFoundError(f"缺少源文件: {rel}")
        lines.append(f"/* ===== FILE: {rel} ===== */")
        text = path.read_text(encoding="utf-8", errors="replace")
        for raw in text.splitlines():
            lines.append(raw.rstrip("\r\n"))
        lines.append("")
    return lines


def slice_front_back(all_lines: list[str]) -> tuple[list[str], list[str], list[str]]:
    need = FRONT_PAGES * LINES_PER_PAGE
    back_need = BACK_PAGES * LINES_PER_PAGE
    if len(all_lines) <= need + back_need:
        return all_lines, [], all_lines
    front = all_lines[:need]
    back = all_lines[-back_need:]
    return front, back, all_lines


def write_source_md(front: list[str], back: list[str], total: int) -> None:
    md_path = ROOT / "源程序.md"
    parts = [
        f"# {HEADER} 源程序鉴别材料",
        "",
        "> 本文件由 `python scripts/build_copyright_pdf.py` 自动生成，供核对与转 PDF。",
        "> 上传版权中心请使用 `copyright/源程序.pdf` 或 `copyright/源程序.docx`（前30页+后30页，每页50行）。",
        "",
        f"- 源程序总行数（登记口径）：**{total}** 行",
        f"- 前 {FRONT_PAGES} 页 × {LINES_PER_PAGE} 行 = {FRONT_PAGES * LINES_PER_PAGE} 行",
        f"- 后 {BACK_PAGES} 页 × {LINES_PER_PAGE} 行 = {BACK_PAGES * LINES_PER_PAGE} 行",
        "",
        "---",
        "",
        "## 源程序前连续30页",
        "",
        "```typescript",
        *front,
        "```",
        "",
        "---",
        "",
        "## 源程序后连续30页",
        "",
        "```typescript",
        *back,
        "```",
        "",
    ]
    md_path.write_text("\n".join(parts), encoding="utf-8")
    print(f"已写入 {md_path}")


def ensure_reportlab():
    try:
        import reportlab  # noqa: F401
    except ImportError:
        subprocess.check_call([sys.executable, "-m", "pip", "install", "reportlab", "-q"])


def write_source_pdf(front: list[str], back: list[str]) -> None:
    ensure_reportlab()
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.units import cm
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.cidfonts import UnicodeCIDFont
    from reportlab.pdfgen import canvas

    OUT.mkdir(parents=True, exist_ok=True)
    pdf_path = OUT / "源程序.pdf"

    pdfmetrics.registerFont(UnicodeCIDFont("STSong-Light"))
    font_name = "STSong-Light"
    font_size = 9
    line_height = font_size * 1.15

    page_w, page_h = A4
    margin_l = 1.5 * cm
    margin_r = 1.5 * cm
    margin_t = 2.0 * cm
    margin_b = 1.5 * cm
    usable_h = page_h - margin_t - margin_b
    lines_fit = int(usable_h / (line_height * 0.352778))  # pt to mm approx
    if lines_fit < LINES_PER_PAGE:
        font_size = 8
        line_height = font_size * 1.12
    max_lines = LINES_PER_PAGE

    def draw_pages(c: canvas.Canvas, chunk: list[str], start_page_no: int) -> int:
        page_no = start_page_no
        i = 0
        while i < len(chunk):
            c.setFont(font_name, font_size)
            c.drawCentredString(page_w / 2, page_h - 1.0 * cm, HEADER)
            y = page_h - margin_t
            for _ in range(max_lines):
                if i >= len(chunk):
                    break
                line = chunk[i]
                if len(line) > 95:
                    line = line[:92] + "..."
                c.drawString(margin_l, y, line)
                y -= line_height
                i += 1
            c.setFont(font_name, 8)
            c.drawRightString(page_w - margin_r, margin_b * 0.6, str(page_no))
            c.showPage()
            page_no += 1
        return page_no

    c = canvas.Canvas(str(pdf_path), pagesize=A4)
    page_no = 1
    page_no = draw_pages(c, front, page_no)
    draw_pages(c, back, page_no)
    c.save()
    print(f"已写入 {pdf_path}（共 {FRONT_PAGES + BACK_PAGES} 页）")


def _run_pandoc(args: list[str], cwd: Path | None = None) -> None:
    cmd = ["pandoc", *args]
    subprocess.run(cmd, cwd=str(cwd or ROOT), check=True)


def write_source_docx() -> None:
    """由 源程序.md 生成 Word（鉴别材料存档/打印用）。"""
    md_path = ROOT / "源程序.md"
    if not md_path.is_file():
        raise FileNotFoundError("缺少 源程序.md，请先完成 write_source_md")
    OUT.mkdir(parents=True, exist_ok=True)
    docx_path = OUT / "源程序.docx"
    _run_pandoc(
        [
            str(md_path),
            "-o",
            str(docx_path),
            "-f",
            "markdown",
            "-t",
            "docx",
            "--metadata",
            f"title={HEADER} 源程序",
        ],
    )
    print(f"已写入 {docx_path}")


def write_manual_pdf() -> None:
    manual_md = ROOT / "软件说明书.md"
    if not manual_md.is_file():
        raise FileNotFoundError("缺少 软件说明书.md")
    OUT.mkdir(parents=True, exist_ok=True)
    pdf_path = OUT / "软件说明书.pdf"
    try:
        _run_pandoc(
            [
                str(manual_md),
                "-o",
                str(pdf_path),
                "--pdf-engine=xelatex",
                "-V",
                "CJKmainfont=SimSun",
                "-V",
                "geometry:margin=2.2cm",
                "-V",
                "fontsize=11pt",
                "-V",
                f"title={HEADER} 软件说明书",
                "--toc",
                "--toc-depth=2",
                "-N",
            ],
        )
        print(f"已写入 {pdf_path}")
    except (subprocess.CalledProcessError, FileNotFoundError) as e:
        print("pandoc 生成 PDF 失败，请安装 TeX（xelatex）后重试:", e)
        print("可手动：pandoc 软件说明书.md -o copyright/软件说明书.pdf --pdf-engine=xelatex -V CJKmainfont=SimSun")


def write_manual_docx() -> None:
    manual_md = ROOT / "软件说明书.md"
    if not manual_md.is_file():
        raise FileNotFoundError("缺少 软件说明书.md")
    OUT.mkdir(parents=True, exist_ok=True)
    docx_path = OUT / "软件说明书.docx"
    _run_pandoc(
        [
            str(manual_md),
            "-o",
            str(docx_path),
            "-f",
            "markdown",
            "-t",
            "docx",
            "--metadata",
            f"title={HEADER} 软件说明书",
            "--toc",
            "--toc-depth=2",
        ],
    )
    print(f"已写入 {docx_path}")


def sync_md_to_copyright() -> None:
    """将根目录 md 副本同步到 copyright/，便于打包提交。"""
    import shutil

    OUT.mkdir(parents=True, exist_ok=True)
    for name in ("源程序.md", "软件说明书.md"):
        src = ROOT / name
        if not src.is_file():
            continue
        dst = OUT / name
        shutil.copy2(src, dst)
        print(f"已同步 {dst}")


def main() -> None:
    all_lines = collect_source_lines()
    total = len(all_lines)
    front, back, _ = slice_front_back(all_lines)
    if not back:
        back = front[-BACK_PAGES * LINES_PER_PAGE :]
    write_source_md(front, back, total)
    write_source_pdf(front, back)
    write_source_docx()
    write_manual_pdf()
    write_manual_docx()
    sync_md_to_copyright()
    print(f"源程序总行数: {total}")


if __name__ == "__main__":
    main()
