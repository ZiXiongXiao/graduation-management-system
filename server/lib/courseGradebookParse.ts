/**
 * 与 Python app/importers.py 对齐：按课程分类成绩册（单 Sheet）解析。
 */

export type CourseHeaderMeta = {
  course_code: string;
  course_name: string;
  合班标志: string;
  micro_class_tag: string;
  credits: number;
};

/**
 * 去掉课名/工作表名中的「序号-」前缀（如 `1-5G工程...`、`13-低碳...`）及文件名常见的 `12--` 枚举，便于按中文课名归一。
 */
export function normalizeDisplayCourseName(raw: unknown): string {
  let s =
    typeof raw === "number" && Number.isFinite(raw)
      ? Number.isInteger(raw)
        ? String(raw)
        : String(raw)
      : raw === null || raw === undefined
        ? ""
        : String(raw).trim();
  s = s.replace(/\s+/g, " ").trim();
  s = s.replace(/^(?:\d+\s*[-－—–:：]\s*)+/u, "").trim();
  s = s.replace(/^\d+--\s*/u, "").trim();
  s = s.replace(/^[-－—–]\s*/u, "").trim();
  return s;
}

/** 用于 Mongo $regex：库内课名可能仍带 `1-` 前缀（旧数据），与 normalize 后的中文名对齐 */
export function canonicalCourseNameRegexPattern(canon: string): string {
  const esc = String(canon).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return `^\\s*(?:\\d+\\s*[-－—–:：]\\s*)?${esc}\\s*$`;
}

export function cleanSheetName(name: string): string {
  return normalizeDisplayCourseName(String(name).trim().replace(/^\d+--/, ""));
}

export function parseCourseHeaderLine(line: string): CourseHeaderMeta | null {
  if (!line || !line.includes("课程")) return null;
  let m = line.match(
    /课程[：:]\s*[（(]?(\d+)[）)]?\s*(.+?)\s+合班标志[：:](.+?)\s+课程学分[：:](\d+(?:\.\d+)?)/,
  );
  if (m) {
    const code = m[1];
    const rawTitle = m[2].trim();
    const title = normalizeDisplayCourseName(rawTitle) || rawTitle;
    const flag = m[3].trim();
    const cred = parseFloat(m[4]);
    const parts = flag.split(/[;；]/);
    const tag = (parts[parts.length - 1] ?? flag).trim();
    return {
      course_code: code,
      course_name: title,
      合班标志: flag,
      micro_class_tag: tag,
      credits: cred,
    };
  }
  const m2 = line.match(/课程[：:]\s*[（(]?(\d+)[）)]?(.+?)\s+课程学分[：:](\d+(?:\.\d+)?)/);
  if (!m2) return null;
  const code = m2[1];
  const rawT2 = m2[2].trim();
  const title = normalizeDisplayCourseName(rawT2) || rawT2;
  const cred = parseFloat(m2[3]);
  return {
    course_code: code,
    course_name: title,
    合班标志: "",
    micro_class_tag: "",
    credits: cred,
  };
}

/** 仅有「序号 / 学 号」表头、无「课程：…学分」行的导出（如部分春季表） */
export function findDataHeaderRowOnly(
  grid: (string | number | null | undefined)[][],
): number | null {
  if (!grid?.length) return null;
  const maxR = Math.min(45, grid.length);
  for (let i = 0; i < maxR; i++) {
    const row = grid[i] ?? [];
    const c0 = cellStr(row[0]).replace(/\s/g, "");
    const c1 = cellStr(row[1]).replace(/\s/g, "");
    if (c0.includes("序号") && c1.includes("学号")) return i;
  }
  return null;
}

export function findCourseMetaAndHeaderRow(
  grid: (string | number | null | undefined)[][],
): { meta: CourseHeaderMeta; headerRow: number } | null {
  if (!grid?.length) return null;
  const maxR = Math.min(25, grid.length);
  const maxC = Math.min(8, grid[0]?.length ?? 0);
  for (let i = 0; i < maxR; i++) {
    for (let j = 0; j < maxC; j++) {
      const cell = grid[i]?.[j];
      if (typeof cell !== "string") continue;
      if (!cell.includes("课程") || !cell.includes("学分")) continue;
      const meta = parseCourseHeaderLine(cell);
      if (meta) {
        const headerRow = i + 1;
        if (headerRow + 1 >= grid.length) return null;
        return { meta, headerRow };
      }
    }
  }
  return null;
}

export function gradeToScore(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "number" && !Number.isNaN(val)) return val;
  const s = String(val).trim();
  if (s === "" || s === "缺" || s === "缓" || s === "作弊" || s === "取消") return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

export function isPassingWithMin(
  score: number | null,
  raw: string | null | undefined,
  minNumericScore: number,
): boolean {
  if (raw && /通过|合格|及格/.test(String(raw))) return true;
  if (score === null) return false;
  return score >= minNumericScore;
}

export function isPassing(score: number | null, raw: string | null | undefined): boolean {
  return isPassingWithMin(score, raw, 60);
}

export function cellStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number" && Number.isFinite(v)) {
    if (Number.isInteger(v)) return String(v);
    return String(v);
  }
  return String(v).trim();
}

export function normalizeStudentNo(v: unknown): string | null {
  const s = cellStr(v).replace(/\.0$/, "").replace(/\s/g, "");
  if (!s || !/^\d+$/.test(s)) return null;
  return s;
}

/** 纯数字学号去掉前导零后的键，用于检测「0241001」与「241001」实为同一学号的多条学生记录 */
export function canonicalNumericStudentNo(id: string): string | null {
  const s = String(id ?? "").trim().replace(/\s/g, "");
  if (!s || !/^\d+$/.test(s)) return null;
  const t = s.replace(/^0+/, "");
  return t === "" ? "0" : t;
}
