# d:\sy-v5\scripts 脚本说明

本文档介绍 `scripts` 文件夹下的所有脚本，用于处理成绩数据的导入、拆分和验证。

---

## 1. dedupe_pending_import_excel.py

**功能：去重待导入的 Excel 文件**

- 比较 `数据/待导入`（规范目录）与 `数据/raw-data/往届-24-25/待导入文件`（原始副本目录）中的 Excel 文件
- 对比相同相对路径的文件 SHA256 哈希值：
  - **哈希相同** → 删除原始副本（重复文件）
  - **哈希不同** → 保留原始副本并报告
  - **仅存在于原始目录** → 保留并报告
- 支持 `--dry-run` 参数只报告不删除

---

## 2. fill_empty_grades_2026_spring.py

**功能：填充 2026 春季空成绩为 60 分**

- 读取「2026 春拆分」目录下的单课成绩表
- 将 **平时/期末/总评**（F/G/H 列）为空的位置填为 **60**
- 仅处理学号（B 列纯数字）的数据行，跳过表头和无效行
- 依赖：`openpyxl`

---

## 3. import-test-data.ts

**功能：批量导入往年课程成绩到数据库**

- 从 `数据/待导入/拆分结果` 目录批量导入单课 xlsx 文件
- 自动根据路径识别学期（如「2025年秋季」「2026年春季」）
- 支持 `--clear` 参数先清空 students 和 courseOfferings 集合再导入
- 调用后端 `importCourseGradebookSingle` 服务

---

## 4. split_2025_autumn_workbook.py

**功能：拆分 2025 秋季课程总表为单课文件**

- 从 `数据/raw-data/2025秋/A--2025年秋季学生--按课程分类-20260313.xlsx` 读取按课程分类的总表
- 按 Sheet 拆分成单课 xlsx 文件
- 输出到 `数据/待导入/拆分结果/A--2025年秋季学生--按课程分类-20260313/`
- 跳过 `合计`、`删除重复` 等 Sheet
- 依赖：`openpyxl`

---

## 5. split_2026_spring_workbook.py

**功能：拆分 2026 春季课程总表为单课文件**

- 从 `数据/raw-data/2026春课程成绩-raw/20260331--学生信息26春/A--2026年春季学生--按课程分类.xlsx` 读取
- 按 Sheet 拆分成单课 xlsx 文件
- 输出到 `数据/待导入/拆分结果/A--2026年春季学生--按课程分类/`
- 跳过 `合计`、`删除重复` 等 Sheet
- 依赖：`openpyxl`

---

## 6. validate_gradebook_xlsx.py

**功能：校验单课成绩 xlsx 是否符合导入规范**

- 校验单课成绩表是否与后端 `courseGradebookParse.ts` 期望的格式一致
- 支持两种表头识别方式：
  - **方式 A**：前 25 行含「课程」「学分」关键词
  - **方式 B**：前 45 行内找到「序号」+「学号」表头（春季简表）
- 检查数据行格式：学号（B列）、姓名（C列）、班级（D列）、成绩（G列）
- 可指定 `--roots` 参数验证特定目录
- 依赖：`openpyxl`

---

## 依赖关系图

```
数据/raw-data (原始数据)
       │
       ├── split_2025_autumn_workbook.py ──→ 拆分 ──→ 数据/待导入/拆分结果
       ├── split_2026_spring_workbook.py ──→ 拆分 ──→ 数据/待导入/拆分结果
       │                                         │
       └── dedupe_pending_import_excel.py ←─────┘ (去重)
                                                   │
       fill_empty_grades_2026_spring.py ←─────────┘ (填充分数)
       
       import-test-data.ts ──→ 导入到 MongoDB 数据库
       
       validate_gradebook_xlsx.py (校验格式是否符合导入要求)
```

总体来看，这些脚本构成了一个 **成绩数据处理流水线**：从原始 Excel 总表 → 拆分、去重、填充 → 校验 → 导入数据库。
