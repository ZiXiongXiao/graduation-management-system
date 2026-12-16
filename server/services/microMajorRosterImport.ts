import type { Db } from "mongodb";
import * as XLSX from "xlsx";
import { COL } from "../config/collections.js";
import type { MicroMajorEnrollment, StudentDoc } from "../types/domain.js";
import { ImportDocumentTypes } from "../types/domain.js";
import { cellStr, normalizeStudentNo } from "../lib/courseGradebookParse.js";

type ImportMicroMajorParams = {
  batch: string;
  sourceFile?: string;
};

export type MicroMajorRosterImportStats = {
  sheets: number;
  rows: number;
  studentsTouched: number;
  uniqueStudents: number;
  parseErrorRows: number;
  errors: string[];
};

function pickField(row: Record<string, unknown>, aliases: string[]): string {
  const keys = Object.keys(row);
  for (const k of keys) {
    if (k.startsWith("__")) continue;
    const norm = k.replace(/\s/g, "");
    if (aliases.some((a) => norm.includes(a))) return cellStr(row[k]);
  }
  return "";
}

/** 去掉 zymc 前连续「(…)」前缀，如「(微专业)5G技术及应用」→「5G技术及应用」 */
export function stripLeadingParentheticalPrefixes(raw: string): string {
  let t = raw.replace(/\s+/g, " ").trim();
  while (/^\([^)]*\)/.test(t)) {
    t = t.replace(/^\([^)]*\)\s*/, "").trim();
  }
  return t;
}

async function persistMicroMajorRow(
  db: Db,
  params: {
    studentNo: string;
    name: string;
    majorClass: string;
    zcYear: string;
    schoolRollCode: string;
    microClassName: string;
    microMajorName: string;
    batch: string;
    sourceFile?: string;
  },
): Promise<void> {
  const now = new Date();
  const entry: MicroMajorEnrollment = {
    zcYear: params.zcYear,
    schoolRollCode: params.schoolRollCode,
    microClassName: params.microClassName,
    microMajorName: params.microMajorName,
    importBatch: params.batch,
    source: ImportDocumentTypes.MICRO_MAJOR_ROSTER_EXPORT,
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
    { $push: { microMajors: entry } },
  );
}

export async function importMicroMajorRosterWorkbook(
  db: Db,
  fileBytes: Buffer,
  params: ImportMicroMajorParams,
): Promise<MicroMajorRosterImportStats> {
  const wb = XLSX.read(fileBytes, { type: "buffer", cellDates: true });
  const stats: MicroMajorRosterImportStats = {
    sheets: 0,
    rows: 0,
    studentsTouched: 0,
    uniqueStudents: 0,
    parseErrorRows: 0,
    errors: [],
  };
  const touched = new Set<string>();

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: null, raw: false });
    if (!rows.length) continue;

    let validInSheet = 0;
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i] ?? {};
      try {
        const sid = normalizeStudentNo(pickField(row, ["XH", "学号"]));
        if (!sid) {
          stats.parseErrorRows += 1;
          continue;
        }
        const name = pickField(row, ["xm", "姓名"]);
        const schoolRollCode = pickField(row, ["BJBM", "学籍编码"]);
        const zcYear = pickField(row, ["ZCNF", "ZC年份", "注册年份"]);
        const microClassName = pickField(row, ["bjmc", "班级名称", "班级"]);
        const zymcRaw = pickField(row, ["zymc", "专业名称", "专业"]);
        const microMajorName = stripLeadingParentheticalPrefixes(zymcRaw);
        if (!microMajorName) {
          stats.parseErrorRows += 1;
          continue;
        }

        await persistMicroMajorRow(db, {
          studentNo: sid,
          name,
          majorClass: microClassName,
          zcYear,
          schoolRollCode,
          microClassName,
          microMajorName,
          batch: params.batch,
          sourceFile: params.sourceFile,
        });
        stats.rows += 1;
        stats.studentsTouched += 1;
        touched.add(sid);
        validInSheet += 1;
      } catch (e) {
        stats.errors.push(`${sheetName} 第${i + 2}行: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    if (validInSheet > 0) stats.sheets += 1;
  }

  stats.uniqueStudents = touched.size;
  return stats;
}
