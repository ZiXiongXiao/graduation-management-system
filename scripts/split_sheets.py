import openpyxl
from pathlib import Path
import re, os

src = Path('数据/待导入/往届毕业生名单/结业生最终名单-25年6月份.xlsx')
out_dir = Path('数据/待导入/往届毕业生名单/2024-25-new')
for f in out_dir.glob('*.xlsx'):
    os.remove(f)

wb = openpyxl.load_workbook(str(src))

for name in wb.sheetnames:
    short_name = re.sub(r'^\d+-', '', name)
    src_ws = wb[name]

    row2_vals = [src_ws.cell(row=2, column=c).value for c in range(1, src_ws.max_column + 1)]
    row3_vals = [src_ws.cell(row=3, column=c).value for c in range(1, src_ws.max_column + 1)]

    # 找课程信息起始列
    course_start = None
    for c in range(5, src_ws.max_column + 1):
        v2 = row2_vals[c - 1]
        if v2 and '课程' in str(v2):
            course_start = c
            break
    if course_start is None:
        course_start = 5

    # 找课程区域结束列
    course_end = src_ws.max_column + 1
    for c in range(course_start, src_ws.max_column + 1):
        v2 = str(row2_vals[c - 1] or '')
        if any(k in v2 for k in ['竞赛', '是否结业', '是否参加', '获得华为']):
            course_end = c
            break

    # 在课程区域中，row3有课程名的列
    course_cols = []
    for c in range(course_start, course_end):
        v3 = row3_vals[c - 1]
        if v3 and str(v3).strip():
            course_cols.append((c, str(v3).strip()))

    # 找竞赛列
    competition_cols = []
    for c in range(course_end, src_ws.max_column + 1):
        v2 = str(row2_vals[c - 1] or '')
        v3 = str(row3_vals[c - 1] or '')
        if '竞赛' in v2 or '竞赛' in v3:
            competition_cols.append(c)

    # 找数据起始行
    data_start = 4
    for r in range(4, src_ws.max_row + 1):
        name_val = src_ws.cell(row=r, column=2).value
        if name_val and str(name_val).strip() and '结业条件' not in str(name_val):
            data_start = r
            break

    # 创建新workbook
    new_wb = openpyxl.Workbook()
    new_ws = new_wb.active
    new_ws.title = name

    # Row 1
    new_ws.cell(row=1, column=1, value='姓名')
    new_ws.cell(row=1, column=2, value='班级')
    new_ws.cell(row=1, column=3, value='学号')
    new_ws.cell(row=1, column=4, value='课程信息')

    # Row 2: 课程名 + 竞赛子项
    col = 4
    for _, cname in course_cols:
        new_ws.cell(row=2, column=col, value=cname)
        col += 2

    if competition_cols:
        new_ws.cell(row=1, column=col, value='竞赛')
        for cc in competition_cols:
            v2 = row2_vals[cc - 1]
            v3 = row3_vals[cc - 1]
            comp_name = v3 if v3 and str(v3).strip() and '竞赛' not in str(v3) else (v2 if v2 and '竞赛' not in str(v2) else v3 if v3 else '')
            new_ws.cell(row=2, column=col, value=comp_name)
            col += 1

    # 填充数据
    out_row = 3
    for r in range(data_start, src_ws.max_row + 1):
        person_name = src_ws.cell(row=r, column=2).value
        if not person_name or not str(person_name).strip():
            continue

        out_col = 1
        new_ws.cell(row=out_row, column=out_col, value=person_name)
        out_col += 1
        new_ws.cell(row=out_row, column=out_col, value=src_ws.cell(row=r, column=3).value)
        out_col += 1
        new_ws.cell(row=out_row, column=out_col, value=src_ws.cell(row=r, column=4).value)
        out_col += 1

        for cidx, _ in course_cols:
            semester = src_ws.cell(row=r, column=cidx).value
            score = src_ws.cell(row=r, column=cidx + 1).value
            new_ws.cell(row=out_row, column=out_col, value=semester)
            out_col += 1
            new_ws.cell(row=out_row, column=out_col, value=score)
            out_col += 1

        for cc in competition_cols:
            val = src_ws.cell(row=r, column=cc).value
            new_ws.cell(row=out_row, column=out_col, value=val)
            out_col += 1

        out_row += 1

    out_file = out_dir / f'{short_name}-24-25.xlsx'
    new_wb.save(str(out_file))
    print(f'Saved: {out_file} ({out_row - 3} records)')

wb.close()
print('Done!')
