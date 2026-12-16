import { createHash } from "node:crypto";
import type { Db } from "mongodb";
import type { StudentDoc } from "../types/domain.js";
import * as XLSX from "xlsx";
import { COL } from "../config/collections.js";
import type { ImportDocumentType } from "../types/domain.js";
import { ImportDocumentTypes as DT } from "../types/domain.js";
import {
  cellStr,
  cleanSheetName,
  findCourseMetaAndHeaderRow,
  findDataHeaderRowOnly,
  gradeToScore,
  isPassing,
  normalizeStudentNo,
  normalizeDisplayCourseName,
  type CourseHeaderMeta,
} from "../lib/courseGradebookParse.js";

export type CourseImportStats = {
  sheets: number;
  rows: number;
  skippedSheets: string[];
  errors: string[];
  importedSheet?: string | null;
};

function gridFromSheet(ws: XLSX.WorkSheet): (string | number | null | undefined)[][] {
  return XLSX.utils.sheet_to_json(ws, {
    header: 1,
    defval: null,
    raw: false,
  }) as (string | number | null | undefined)[][];
}

const SKIP_SHEETS = new Set(["合计", "删除重复", "删陳重复"]);

async function persistEnrollment(
  db: Db,
  params: {
    studentNo: string;
    name: string;
    majorClass: string;
    semester: string;
    batch: string;
    source: typeof DT.COURSE_WORKBOOK_MULTI | typeof DT.COURSE_GRADEBOOK_SINGLE;
    sourceSheet?: string;
    sourceFile?: string;
    courseCode: string;
    courseName: string;
    credits: number;
    microClassTag: string;
    combinedClassFlag: string;
    gradeRaw: string | null;
    gradeScore: number | null;
  },
): Promise<void> {
  const now = new Date();
  const passing = isPassing(params.gradeScore, params.gradeRaw);
  const enrollment = {
    courseCode: params.courseCode,
    courseName: params.courseName,
    semester: params.semester,
    credits: params.credits,
    combinedClassFlag: params.combinedClassFlag || undefined,
    gradeRaw: params.gradeRaw,
    gradeScore: params.gradeScore,
    passing,
    microClassTag: params.microClassTag,
    majorClass: params.majorClass,
    importBatch: params.batch,
    source: params.source,
    sourceSheet: params.sourceSheet,
    sourceFile: params.sourceFile,
    importedAt: now,
  };

  const baseSet: Record<string, unknown> = {
    name: params.name || params.studentNo,
    updatedAt: now,
  };
  if (params.majorClass) baseSet.majorClass = params.majorClass;

  await db.collection<StudentDoc>(COL.students).updateOne(
    { _id: params.studentNo },
    { $set: baseSet, $setOnInsert: { createdAt: now } },
    { upsert: true },
  );
  await db.collection<StudentDoc>(COL.students).updateOne(
    { _id: params.studentNo },
    { $push: { courses: enrollment } },
  );

  await db.collection(COL.courseOfferings).updateOne(
    { semester: params.semester, courseCode: params.courseCode },
    {
      $set: {
        courseName: params.courseName,
        credits: params.credits,
        microClassTag: params.microClassTag,
        combinedClassFlag: params.combinedClassFlag,
        importBatch: params.batch,
        updatedAt: now,
      },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  );
}

export async function importOneCourseSheet(
  db: Db,
  grid: (string | number | null | undefined)[][],
  sheetLabel: string,
  semester: string,
  batch: string,
  stats: CourseImportStats,
  source: typeof DT.COURSE_WORKBOOK_MULTI | typeof DT.COURSE_GRADEBOOK_SINGLE,
  sheetKey: string,
  sourceFile?: string,
): Promise<boolean> {
  const sheetCourseName = cleanSheetName(sheetLabel);
  const found = findCourseMetaAndHeaderRow(grid);
  let meta: CourseHeaderMeta;
  let headerRow: number;
  if (found && found.headerRow + 1 < grid.length) {
    ({ meta, headerRow } = found);
  } else {
    const hr = findDataHeaderRowOnly(grid);
    if (hr === null || hr + 1 >= grid.length) return false;
    headerRow = hr;
    const slug = createHash("sha256")
      .update(`${sheetKey}|${semester}|${sheetLabel}`)
      .digest("hex")
      .slice(0, 16)
      .toUpperCase();
    meta = {
      course_code: `SYN_${slug}`,
      course_name: sheetCourseName || cleanSheetName(sheetKey),
      合班标志: "",
      micro_class_tag: "",
      credits: 0,
    };
  }
  const courseName =
    normalizeDisplayCourseName(meta.course_name || sheetCourseName) ||
    normalizeDisplayCourseName(sheetKey) ||
    String(meta.course_code);
  const courseCode = meta.course_code;
  const sheetCredits = Number(meta.credits) || 0;
  const tag = meta.micro_class_tag || "";

  for (let r = headerRow + 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    try {
      const sid = normalizeStudentNo(row[1]);
      if (!sid) continue;
      const name = cellStr(row[2]);
      const majorClass = cellStr(row[3]);
      const gradeRawCell = row[6];
      const gradeRaw = gradeRawCell === null || gradeRawCell === undefined ? null : cellStr(gradeRawCell);
      const score = gradeToScore(gradeRawCell);
      await persistEnrollment(db, {
        studentNo: sid,
        name,
        majorClass,
        semester,
        batch,
        source,
        sourceSheet: sheetKey,
        sourceFile,
        courseCode,
        courseName,
        credits: sheetCredits,
        microClassTag: tag,
        combinedClassFlag: meta.合班标志 ?? "",
        gradeRaw,
        gradeScore: score,
      });
      stats.rows += 1;
    } catch (e) {
      stats.errors.push(`${sheetKey}:${e instanceof Error ? e.message : String(e)}`);
    }
  }
  stats.sheets += 1;
  return true;
}

export async function importCourseWorkbookMulti(
  db: Db,
  fileBytes: Buffer,
  semester: string,
  batch: string,
  sourceFile?: string,
): Promise<CourseImportStats> {
  const wb = XLSX.read(fileBytes, { type: "buffer", cellDates: true });
  const stats: CourseImportStats = { sheets: 0, rows: 0, skippedSheets: [], errors: [] };
  for (const sheet of wb.SheetNames) {
    if (SKIP_SHEETS.has(sheet)) {
      stats.skippedSheets.push(sheet);
      continue;
    }
    const ws = wb.Sheets[sheet];
    if (!ws) continue;
    const grid = gridFromSheet(ws);
    const ok = await importOneCourseSheet(
      db,
      grid,
      sheet,
      semester,
      batch,
      stats,
      DT.COURSE_WORKBOOK_MULTI,
      sheet,
      sourceFile,
    );
    if (!ok) stats.skippedSheets.push(sheet);
  }
  return stats;
}

export async function importCourseGradebookSingle(
  db: Db,
  fileBytes: Buffer,
  semester: string,
  batch: string,
  opts: { sheetName?: string; fileStem?: string },
  sourceFile?: string,
): Promise<CourseImportStats> {
  const wb = XLSX.read(fileBytes, { type: "buffer", cellDates: true });
  const stats: CourseImportStats = { sheets: 0, rows: 0, skippedSheets: [], errors: [], importedSheet: null };
  let candidates: string[];
  if (opts.sheetName) {
    if (!wb.SheetNames.includes(opts.sheetName)) {
      throw new Error(`未找到工作表 ${opts.sheetName}，当前为：${JSON.stringify(wb.SheetNames)}`);
    }
    candidates = [opts.sheetName];
  } else {
    candidates = wb.SheetNames.filter((s) => !SKIP_SHEETS.has(s));
    if (!candidates.length) throw new Error("没有可导入的工作表（已排除 合计/删除重复）");
  }
  const stem = opts.fileStem ? cleanSheetName(opts.fileStem) : "";
  for (const sheet of candidates) {
    const ws = wb.Sheets[sheet];
    if (!ws) continue;
    const grid = gridFromSheet(ws);
    const label = stem || sheet;
    const ok = await importOneCourseSheet(
      db,
      grid,
      label,
      semester,
      batch,
      stats,
      DT.COURSE_GRADEBOOK_SINGLE,
      sheet,
      sourceFile,
    );
    if (ok) {
      stats.importedSheet = sheet;
      return stats;
    }
    stats.skippedSheets.push(sheet);
  }
  throw new Error(
    "未能从文件中解析出课程表头（需含「课程：…」与「课程学分：」，与总表分 Sheet 结构一致）。",
  );
}

export async function logImportBatch(
  db: Db,
  doc: {
    batchId: string;
    documentType: ImportDocumentType;
    semester?: string;
    filename?: string;
    stats: Record<string, unknown>;
  },
): Promise<void> {
  await db.collection(COL.importBatches).insertOne({
    ...doc,
    createdAt: new Date(),
  });
}
