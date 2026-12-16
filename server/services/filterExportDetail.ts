import type { Db } from "mongodb";
import { COL } from "../config/collections.js";
import type { StudentAward, StudentDoc } from "../types/domain.js";
import { isPassingWithMin, normalizeDisplayCourseName } from "../lib/courseGradebookParse.js";
import { parseCompetitionCutoffYmd, parsePassingScoreMin } from "../lib/competitionCutoff.js";
import { parseSemesterRank } from "../lib/semesterRank.js";

export type FilterExportCourseColumn =
  | { kind: "canonical"; name: string }
  | { kind: "code"; code: string };

export type ParsedFilterExportContext = {
  courseColumns: FilterExportCourseColumn[];
  requiredCompetitionNames: string[];
  competitionAnyRecord: boolean;
  competitionCutoffYmd: string | null;
  passingScoreMin: number;
  courseSemesterMaxRaw: string;
};

type XlsxRange = { s: { r: number; c: number }; e: { r: number; c: number } };

function dedupSelectedCompetitions(
  raw: unknown[],
): { competitionName: string; category: "required" | "elective" }[] {
  const parsed = raw
    .map((it: unknown) => {
      const row = (it ?? {}) as { competitionName?: unknown; category?: unknown };
      const competitionName = String(row.competitionName ?? "").trim();
      const categoryRaw = String(row.category ?? "required").trim().toLowerCase();
      const category: "required" | "elective" = categoryRaw === "elective" ? "elective" : "required";
      return competitionName ? { competitionName, category } : null;
    })
    .filter((x): x is { competitionName: string; category: "required" | "elective" } => Boolean(x));
  return [...new Map(parsed.map((x) => [x.competitionName, x])).values()];
}

export function parseFilterExportContext(body: Record<string, unknown> | null | undefined): ParsedFilterExportContext | null {
  if (!body || typeof body !== "object") return null;
  const ctx = (body.filterExportContext ?? body.exportFilterContext) as Record<string, unknown> | undefined;
  if (!ctx || typeof ctx !== "object") return null;

  const selectedCoursesRaw: unknown[] = Array.isArray(ctx.selectedCourses) ? (ctx.selectedCourses as unknown[]) : [];
  const selectedCourses = selectedCoursesRaw
    .map((it: unknown) => {
      const row = (it ?? {}) as { canonicalCourseName?: unknown; category?: unknown };
      const canonicalCourseName = normalizeDisplayCourseName(String(row.canonicalCourseName ?? ""));
      const categoryRaw = String(row.category ?? "required").trim().toLowerCase();
      const category: "required" | "elective" = categoryRaw === "elective" ? "elective" : "required";
      return canonicalCourseName ? { canonicalCourseName, category } : null;
    })
    .filter((x): x is { canonicalCourseName: string; category: "required" | "elective" } => Boolean(x));
  const dedupCourses = [...new Map(selectedCourses.map((x) => [x.canonicalCourseName, x])).values()];

  const canonRaw: unknown[] = Array.isArray(ctx.courseCanonicalNames) ? (ctx.courseCanonicalNames as unknown[]) : [];
  const normalizedCanon = [
    ...new Set(
      canonRaw
        .map((x) => normalizeDisplayCourseName(String(x ?? "")))
        .filter((s: string) => s.length > 0),
    ),
  ];

  const codesRaw: unknown[] = Array.isArray(ctx.courseCodes) ? (ctx.courseCodes as unknown[]) : [];
  const normalizedCodes = [...new Set(codesRaw.map((x) => String(x ?? "").trim()).filter((s): s is string => s.length > 0))];

  const courseColumns: FilterExportCourseColumn[] = [];
  if (dedupCourses.length > 0) {
    for (const x of dedupCourses) {
      courseColumns.push({ kind: "canonical", name: x.canonicalCourseName });
    }
  } else if (normalizedCanon.length > 0) {
    for (const n of normalizedCanon) {
      courseColumns.push({ kind: "canonical", name: n });
    }
  } else if (normalizedCodes.length > 0) {
    for (const code of normalizedCodes) {
      courseColumns.push({ kind: "code", code });
    }
  }

  const compNamesRaw: unknown[] = Array.isArray(ctx.competitionNames) ? (ctx.competitionNames as unknown[]) : [];
  const legacyComps = [...new Set(compNamesRaw.map((x) => String(x ?? "").trim()).filter((s): s is string => s.length > 0))];
  const selectedCompsRaw: unknown[] = Array.isArray(ctx.selectedCompetitions) ? (ctx.selectedCompetitions as unknown[]) : [];
  const dedupComps = dedupSelectedCompetitions(selectedCompsRaw);
  const dedupCompNames =
    dedupComps.length > 0
      ? dedupComps
      : legacyComps.map((competitionName) => ({ competitionName, category: "required" as const }));
  const requiredCompetitionNames = [
    ...new Set(dedupCompNames.filter((x) => x.category === "required").map((x) => x.competitionName)),
  ].sort((a, b) => a.localeCompare(b, "zh-CN"));

  const competitionAnyRecord = Boolean(ctx.competitionAnyRecord);
  const competitionCutoffYmd = parseCompetitionCutoffYmd(ctx.competitionCutoffDate);
  const passingScoreMin = parsePassingScoreMin(ctx.passingScoreMin);
  const courseSemesterMaxRaw = String(ctx.courseSemesterMax ?? "").trim();

  return {
    courseColumns,
    requiredCompetitionNames,
    competitionAnyRecord,
    competitionCutoffYmd,
    passingScoreMin,
    courseSemesterMaxRaw,
  };
}

export async function loadAllowedSemesterSet(db: Db, courseSemesterMaxRaw: string): Promise<Set<string> | null> {
  if (!courseSemesterMaxRaw) return null;
  const maxRank = parseSemesterRank(courseSemesterMaxRaw);
  if (maxRank === null) return null;
  const allSem = (await db.collection(COL.courseOfferings).distinct("semester")) as string[];
  const allowed = allSem.filter((sem) => {
    const r = parseSemesterRank(sem);
    return r !== null && r <= maxRank;
  });
  return allowed.length > 0 ? new Set(allowed) : null;
}

function semesterRank(sem: string): number {
  return parseSemesterRank(sem) ?? -1;
}

function filterCoursesBySemester(courses: StudentDoc["courses"], allowed: Set<string> | null): StudentDoc["courses"] {
  const arr = Array.isArray(courses) ? courses : [];
  if (!allowed) return arr;
  return arr.filter((c) => allowed.has(String(c.semester ?? "")));
}

function filterAwardsByCutoff(awards: StudentDoc["awards"], cutoffYmd: string | null): StudentAward[] {
  const arr = Array.isArray(awards) ? awards : [];
  if (!cutoffYmd) return arr;
  return arr.filter((a) => {
    const t = String(a?.competitionTime ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}/.test(t)) return true;
    return t.slice(0, 10) <= cutoffYmd;
  });
}

function pickBestPassingOffering(
  courses: StudentDoc["courses"],
  col: FilterExportCourseColumn,
  passingScoreMin: number,
  allowedSemesterSet: Set<string> | null,
): { semester: string; grade: string } {
  const rows = filterCoursesBySemester(courses, allowedSemesterSet);
  const matching: typeof courses = [];
  for (const c of rows) {
    if (!isPassingWithMin(c.gradeScore ?? null, c.gradeRaw ?? undefined, passingScoreMin)) continue;
    if (col.kind === "canonical") {
      if (normalizeDisplayCourseName(String(c.courseName ?? "")) !== col.name) continue;
    } else {
      if (String(c.courseCode ?? "").trim() !== col.code) continue;
    }
    matching.push(c);
  }
  if (matching.length === 0) return { semester: "", grade: "" };
  const best = matching.reduce((a, b) => {
    const ca = Number(a.credits);
    const cb = Number(b.credits);
    const va = Number.isFinite(ca) ? ca : 0;
    const vb = Number.isFinite(cb) ? cb : 0;
    if (vb !== va) return vb > va ? b : a;
    const sa = Number(a.gradeScore);
    const sb = Number(b.gradeScore);
    if (Number.isFinite(sb) && Number.isFinite(sa) && sb !== sa) return sb > sa ? b : a;
    if (Number.isFinite(sb) && !Number.isFinite(sa)) return b;
    const ra = semesterRank(String(a.semester));
    const rb = semesterRank(String(b.semester));
    return rb > ra ? b : a;
  });
  const grade = String(best.gradeRaw ?? best.gradeScore ?? "");
  return { semester: String(best.semester ?? ""), grade };
}

/** 记录之间用全角分号；单条内字段顺序与详情页表头一致：竞赛名称、奖项、认定级别、时间、类型，以制表符分隔 */
const AWARD_RECORD_SEP = "；";

function escapeAwardField(v: unknown): string {
  return String(v ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\t/g, " ")
    .trim();
}

function formatOneAwardRecord(a: StudentAward): string {
  const line = [
    escapeAwardField(a.competitionName),
    escapeAwardField(a.awardLevel),
    escapeAwardField(a.recognizedLevel),
    escapeAwardField(a.competitionTime),
    escapeAwardField(a.awardType),
  ].join("\t");
  return line;
}

/** 导出单元格内：每条竞赛一行信息（五列制表），多条之间用分号分隔；时间新→旧 */
function formatAllAwardsExportCell(awards: StudentAward[]): string {
  if (!awards.length) return "";
  const sorted = [...awards].sort((a, b) => String(b.competitionTime ?? "").localeCompare(String(a.competitionTime ?? "")));
  return sorted.map(formatOneAwardRecord).join(AWARD_RECORD_SEP);
}

function courseHeaderLabel(col: FilterExportCourseColumn): string {
  return col.kind === "canonical" ? col.name : `课号 ${col.code}`;
}

export function buildDetailedFilterExportSheet(
  studentNos: string[],
  docsById: Map<string, StudentDoc>,
  parsed: ParsedFilterExportContext,
  allowedSemesterSet: Set<string> | null,
): { aoa: (string | number)[][]; merges: XlsxRange[] } {
  const n = parsed.courseColumns.length;
  const compCol0 = 4 + 2 * n;
  const lastCol = compCol0;

  const merges: XlsxRange[] = [];
  for (let c = 0; c < 4; c++) {
    merges.push({ s: { r: 0, c }, e: { r: 1, c } });
  }
  for (let k = 0; k < n; k++) {
    const c0 = 4 + 2 * k;
    merges.push({ s: { r: 0, c: c0 }, e: { r: 0, c: c0 + 1 } });
  }
  merges.push({ s: { r: 0, c: compCol0 }, e: { r: 1, c: compCol0 } });

  const row0: (string | number)[] = [];
  const row1: (string | number)[] = [];
  for (let c = 0; c <= lastCol; c++) {
    row0[c] = "";
    row1[c] = "";
  }
  row0[0] = "序号";
  row0[1] = "姓名";
  row0[2] = "班级";
  row0[3] = "学号";
  for (let k = 0; k < n; k++) {
    row0[4 + 2 * k] = courseHeaderLabel(parsed.courseColumns[k]!);
    row1[4 + 2 * k] = "学期";
    row1[4 + 2 * k + 1] = "成绩";
  }
  row0[compCol0] = "竞赛获奖";

  const aoa: (string | number)[][] = [row0, row1];
  let idx = 1;
  for (const id of studentNos) {
    const doc = docsById.get(id);
    const fc = filterCoursesBySemester(doc?.courses ?? [], allowedSemesterSet);
    const fa = filterAwardsByCutoff(doc?.awards ?? [], parsed.competitionCutoffYmd);
    const cells: (string | number)[] = [];
    cells[0] = idx;
    cells[1] = doc?.name ?? "";
    cells[2] = doc?.majorClass ?? "";
    cells[3] = id;
    for (let k = 0; k < n; k++) {
      const p = pickBestPassingOffering(fc, parsed.courseColumns[k]!, parsed.passingScoreMin, null);
      cells[4 + 2 * k] = p.semester;
      cells[4 + 2 * k + 1] = p.grade;
    }
    cells[compCol0] = formatAllAwardsExportCell(fa);
    aoa.push(cells);
    idx += 1;
  }

  return { aoa, merges };
}

export async function fetchStudentsForExport(db: Db, studentNos: string[]): Promise<Map<string, StudentDoc>> {
  const unique = [...new Set(studentNos.map((s) => String(s ?? "").trim()).filter(Boolean))];
  if (unique.length === 0) return new Map();
  const docs = await db
    .collection<StudentDoc>(COL.students)
    .find({ _id: { $in: unique } })
    .project({
      _id: 1,
      name: 1,
      majorClass: 1,
      courses: 1,
      awards: 1,
    })
    .toArray();
  const m = new Map<string, StudentDoc>();
  for (const d of docs) m.set(d._id, d as StudentDoc);
  return m;
}
