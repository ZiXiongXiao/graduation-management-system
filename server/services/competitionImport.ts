import type { Db } from "mongodb";
import type { StudentDoc } from "../types/domain.js";
import * as XLSX from "xlsx";
import { COL } from "../config/collections.js";
import { ImportDocumentTypes as DT } from "../types/domain.js";
import { cellStr } from "../lib/courseGradebookParse.js";

const MAX_ERROR_SAMPLES = 120;

/**
 * 竞赛大表「参赛学生」列中的学号常见后缀：半角/全角问号、星号（Excel 存疑标记），导入前剥离。
 */
export function sanitizeCompetitionStudentNo(raw: unknown): string | null {
  let s = cellStr(raw).replace(/\s/g, "");
  s = s.replace(/^[`'"＇‘’""]+/, "").replace(/[`'"＇‘’""]+$/, "");
  s = s.replace(/[?？*＊]+$/g, "");
  if (!/^\d+$/.test(s)) return null;
  if (s.length < 6 || s.length > 20) return null;
  return s;
}

/** 解析「参赛学生」：如 张兴兴,25453080115,交通(二)25; 佟皓佳,24101020318?,计24-3; 可多段 */
export function parseParticipantField(text: unknown): Array<{ name: string; studentNo: string; className: string }> {
  const raw = cellStr(text);
  if (!raw) return [];
  const chunks = raw
    .split(/;/)
    .map((s) => s.trim())
    .filter(Boolean);
  const out: Array<{ name: string; studentNo: string; className: string }> = [];
  for (const p of chunks) {
    const m = p.match(/^(.+?),([^,]+),(.+)$/);
    if (m) {
      const sid = sanitizeCompetitionStudentNo(m[2]);
      if (sid) {
        out.push({ name: m[1].trim(), studentNo: sid, className: m[3].trim() });
        continue;
      }
    }
    const parts = p.split(",").map((s) => s.trim());
    if (parts.length >= 3) {
      const sid = sanitizeCompetitionStudentNo(parts[1]);
      if (sid) {
        out.push({ name: parts[0], studentNo: sid, className: parts.slice(2).join(",") });
      }
    }
  }
  return out;
}

function formatDate(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = cellStr(v);
  return s || null;
}

export type CompetitionImportStats = {
  rows: number;
  awardsWritten: number;
  errors: string[];
  /** 无法解析「参赛学生」的行数（可能多于 errors 样本数） */
  parseErrorRows?: number;
  /** errors 数组最多保留的条数上限 */
  errorsSampleCap?: number;
};

export async function importCompetitionWorkbook(
  db: Db,
  fileBytes: Buffer,
  batch: string,
): Promise<CompetitionImportStats> {
  const wb = XLSX.read(fileBytes, { type: "buffer", cellDates: true });
  const sheet = wb.SheetNames[0];
  const ws = wb.Sheets[sheet];
  if (!ws) throw new Error("竞赛表无工作表");
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: null, raw: false });
  const stats: CompetitionImportStats = {
    rows: 0,
    awardsWritten: 0,
    errors: [],
    parseErrorRows: 0,
    errorsSampleCap: MAX_ERROR_SAMPLES,
  };
  const now = new Date();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    try {
      const competitionName = cellStr(row["竞赛名称"]);
      if (!competitionName) continue;
      const participants = parseParticipantField(row["参赛学生"]);
      if (!participants.length) {
        stats.parseErrorRows = (stats.parseErrorRows ?? 0) + 1;
        if (stats.errors.length < MAX_ERROR_SAMPLES) {
          stats.errors.push(`第${i + 2}行：参赛学生为空或无法解析`);
        }
        continue;
      }
      stats.rows += 1;
      const baseAward = {
        competitionName,
        recognizedLevel: cellStr(row["认定级别"]) || null,
        competitionTime: formatDate(row["竞赛时间"]),
        awardLevel: cellStr(row["奖项"]) || null,
        awardType: cellStr(row["获奖类型"]) || null,
        organizer: cellStr(row["主办单位"]) || null,
        college: cellStr(row["所在学院"]) || null,
        mentor: cellStr(row["指导教师"]) || null,
        rawParticipantText: cellStr(row["参赛学生"]),
        importBatch: batch,
        source: DT.COMPETITION_AWARDS_SCHOOL_WIDE,
        importedAt: now,
      };

      for (const p of participants) {
        const award = { ...baseAward };
        const stuSet: Record<string, unknown> = {
          name: p.name || p.studentNo,
          updatedAt: now,
        };
        if (p.className) stuSet.majorClass = p.className;
        await db.collection<StudentDoc>(COL.students).updateOne(
          { _id: p.studentNo },
          { $set: stuSet, $setOnInsert: { createdAt: now } },
          { upsert: true },
        );
        await db.collection<StudentDoc>(COL.students).updateOne(
          { _id: p.studentNo },
          { $push: { awards: award } },
        );
        stats.awardsWritten += 1;
      }
    } catch (e) {
      stats.errors.push(`第${i + 2}行:${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return stats;
}
