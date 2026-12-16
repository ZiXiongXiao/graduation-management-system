import type { Db } from "mongodb";
import * as XLSX from "xlsx";
import { COL } from "../config/collections.js";
import type { StudentDoc } from "../types/domain.js";
import { cellStr, cleanSheetName, normalizeStudentNo } from "../lib/courseGradebookParse.js";

export const GraduationImportModes = {
  SINGLE_PROJECT: "SINGLE_PROJECT",
  MULTI_SHEET_PROJECTS: "MULTI_SHEET_PROJECTS",
} as const;

export type GraduationImportMode = (typeof GraduationImportModes)[keyof typeof GraduationImportModes];

type ImportGraduatedStudentsParams = {
  batch: string;
  projectYear: string;
  mode: GraduationImportMode;
  projectName?: string;
  sourceFile?: string;
};

export type GraduatedStudentsImportStats = {
  sheets: number;
  rows: number;
  studentsTouched: number;
  uniqueStudents: number;
  skippedSheets: string[];
  parseErrorRows: number;
  errors: string[];
};

function stableProjectName(raw: string): string {
  return cleanSheetName(raw).replace(/\s+/g, " ").trim();
}

function projectKey(projectYear: string, projectName: string): string {
  return `${projectYear}::${projectName}`;
}

function pickField(row: Record<string, unknown>, aliases: string[]): string {
  const keys = Object.keys(row);
  for (const k of keys) {
    const norm = k.replace(/\s/g, "");
    if (aliases.some((a) => norm.includes(a))) return cellStr(row[k]);
  }
  return "";
}

async function markGraduatedStudent(
  db: Db,
  params: {
    studentNo: string;
    name: string;
    majorClass: string;
    now: Date;
    projectName: string;
    projectYear: string;
  },
): Promise<void> {
  const key = projectKey(params.projectYear, params.projectName);
  const setFields: Record<string, unknown> = {
    updatedAt: params.now,
    graduated: true,
  };
  if (params.name) setFields.name = params.name;
  if (params.majorClass) setFields.majorClass = params.majorClass;

  await db.collection<StudentDoc>(COL.students).updateOne(
    { _id: params.studentNo },
    {
      $set: setFields,
      $setOnInsert: { createdAt: params.now },
      $addToSet: {
        graduationProjectNames: params.projectName,
        graduationProjectKeys: key,
        graduationProjects: {
          projectKey: key,
          projectName: params.projectName,
          projectYear: params.projectYear,
        },
      },
    },
    { upsert: true },
  );
}

export async function importGraduatedStudentsWorkbook(
  db: Db,
  fileBytes: Buffer,
  params: ImportGraduatedStudentsParams,
): Promise<GraduatedStudentsImportStats> {
  const wb = XLSX.read(fileBytes, { type: "buffer", cellDates: true });
  const stats: GraduatedStudentsImportStats = {
    sheets: 0,
    rows: 0,
    studentsTouched: 0,
    uniqueStudents: 0,
    skippedSheets: [],
    parseErrorRows: 0,
    errors: [],
  };
  const now = new Date();
  const touched = new Set<string>();

  const singleProjectName = stableProjectName(params.projectName ?? "");
  if (params.mode === GraduationImportModes.SINGLE_PROJECT && !singleProjectName) {
    throw new Error("单个项目导入模式必须提供 graduationProjectName");
  }

  const targets =
    params.mode === GraduationImportModes.MULTI_SHEET_PROJECTS
      ? wb.SheetNames
      : wb.SheetNames.length > 0
        ? [wb.SheetNames[0]!]
        : [];

  for (const sheetName of targets) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    const currentProjectName =
      params.mode === GraduationImportModes.MULTI_SHEET_PROJECTS
        ? stableProjectName(sheetName)
        : singleProjectName;
    if (!currentProjectName) {
      stats.skippedSheets.push(sheetName);
      continue;
    }

    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: null, raw: false });
    if (!rows.length) {
      stats.skippedSheets.push(sheetName);
      continue;
    }

    let validInSheet = 0;
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i] ?? {};
      try {
        const sid = normalizeStudentNo(pickField(row, ["学号"]));
        if (!sid) {
          stats.parseErrorRows += 1;
          continue;
        }
        const name = pickField(row, ["姓名"]);
        const majorClass = pickField(row, ["班级"]);
        await markGraduatedStudent(db, {
          studentNo: sid,
          name,
          majorClass,
          now,
          projectName: currentProjectName,
          projectYear: params.projectYear,
        });
        stats.rows += 1;
        stats.studentsTouched += 1;
        touched.add(sid);
        validInSheet += 1;
      } catch (e) {
        stats.errors.push(`${sheetName} 第${i + 2}行: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    if (validInSheet === 0) {
      stats.skippedSheets.push(sheetName);
      continue;
    }
    stats.sheets += 1;
  }

  stats.uniqueStudents = touched.size;
  return stats;
}
