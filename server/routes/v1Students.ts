import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import type { Db } from "mongodb";
import { getDb } from "../config/db.js";
import { COL } from "../config/collections.js";
import type { StudentDoc } from "../types/domain.js";
import type { GraduationRuleSetDoc } from "../types/graduation.js";
import { writeAuditLog } from "../services/auditLog.js";
import {
  canonicalCourseNameRegexPattern,
  canonicalNumericStudentNo,
  isPassing,
  isPassingWithMin,
  normalizeDisplayCourseName,
} from "../lib/courseGradebookParse.js";
import { parseCompetitionCutoffYmd, parsePassingScoreMin } from "../lib/competitionCutoff.js";
import { parseSemesterRank } from "../lib/semesterRank.js";
import {
  awardAnyRecordCountExpr,
  awardNamedMatchCountExpr,
  coursePassingCountExprByCanonicalRegex,
  coursePassingCountExprByCode,
} from "../services/studentFilterQuery.js";
import { repairMisdecodedUtf8Filename } from "../lib/filenameUtf8.js";
import { ObjectId } from "mongodb";
import * as XLSX from "xlsx";
import { requireActiveUser, requireAdmin } from "../lib/auth.js";
import {
  buildDetailedFilterExportSheet,
  fetchStudentsForExport,
  loadAllowedSemesterSet,
  parseFilterExportContext,
} from "../services/filterExportDetail.js";

export const v1StudentsRouter = Router();

v1StudentsRouter.post("/students/filter/export", async (req, res) => {
  try {
    const actor = await requireActiveUser(getDb(), req);
    if (!actor) {
      res.status(401).json({ ok: false, error: "请先登录并通过审批" });
      return;
    }
    const rowsRaw: unknown[] = Array.isArray(req.body?.rows) ? (req.body.rows as unknown[]) : [];
    if (rowsRaw.length === 0) {
      res.status(400).json({ ok: false, error: "rows 不能为空" });
      return;
    }
    const filterNote = String(req.body?.filterNote ?? "").trim().slice(0, 8000);
    const wb = XLSX.utils.book_new();
    const db = getDb();
    const wantDetail = Boolean((req.body as Record<string, unknown> | undefined)?.exportDetail);
    const parsedExport = wantDetail ? parseFilterExportContext(req.body as Record<string, unknown>) : null;

    let ws: ReturnType<typeof XLSX.utils.json_to_sheet>;
    let dataRowCount: number;

    if (parsedExport) {
      const studentNos: string[] = [];
      const seenNo = new Set<string>();
      for (const r of rowsRaw) {
        const id = String((r as Record<string, unknown> | null)?._id ?? "").trim();
        if (!id || seenNo.has(id)) continue;
        seenNo.add(id);
        studentNos.push(id);
      }
      const allowedSemesterSet = await loadAllowedSemesterSet(db, parsedExport.courseSemesterMaxRaw);
      const docsById = await fetchStudentsForExport(db, studentNos);
      const { aoa, merges } = buildDetailedFilterExportSheet(studentNos, docsById, parsedExport, allowedSemesterSet);
      ws = XLSX.utils.aoa_to_sheet(aoa);
      ws["!merges"] = merges;
      dataRowCount = Math.max(0, aoa.length - 2);
    } else {
      const rows = rowsRaw.map((r) => {
        const row = (r ?? {}) as Record<string, unknown>;
        return {
          学号: String(row._id ?? ""),
          姓名: String(row.name ?? ""),
          班级: String(row.majorClass ?? ""),
          课程记录数: Number(row.courseCount ?? 0) || 0,
          竞赛记录数: Number(row.awardCount ?? 0) || 0,
          必修门数: Number(row.requiredPassedCourseCount ?? 0) || 0,
          选修门数: Number(row.electivePassedCourseCount ?? 0) || 0,
          必修学分: Number(row.requiredPassedCredits ?? 0) || 0,
          选修学分: Number(row.electivePassedCredits ?? 0) || 0,
          总学分: Number(row.totalPassedCredits ?? 0) || 0,
        };
      });
      ws = XLSX.utils.json_to_sheet(rows);
      dataRowCount = rows.length;
      if (filterNote && rows.length > 0) {
        const headers = Object.keys(rows[0]!);
        const footerRow = headers.map((_, i) => {
          if (i === 0) return "筛选条件";
          if (i === 1) return filterNote;
          return "";
        });
        const ref = ws["!ref"];
        if (ref) {
          const range = XLSX.utils.decode_range(ref);
          const nextR = range.e.r + 1;
          XLSX.utils.sheet_add_aoa(ws, [footerRow], { origin: { r: nextR, c: 0 } });
        }
      }
    }

    if (filterNote && dataRowCount > 0 && parsedExport) {
      const ref = ws["!ref"];
      if (ref) {
        const range = XLSX.utils.decode_range(ref);
        const nextR = range.e.r + 1;
        const nCols = range.e.c + 1;
        const footerRow = Array.from({ length: nCols }, (_, i) => {
          if (i === 0) return "筛选条件";
          if (i === 1) return filterNote;
          return "";
        });
        XLSX.utils.sheet_add_aoa(ws, [footerRow], { origin: { r: nextR, c: 0 } });
      }
    }

    XLSX.utils.book_append_sheet(wb, ws, "筛选结果");
    const savePathRaw = String(req.body?.savePath ?? "").trim();
    const fileName = String(req.body?.fileName ?? "").trim() || `filter_result_${Date.now()}.xlsx`;
    let outputPath = savePathRaw;
    if (!outputPath) {
      const outDir = path.join(process.cwd(), "exports");
      fs.mkdirSync(outDir, { recursive: true });
      outputPath = path.join(outDir, fileName);
    } else {
      const ext = path.extname(outputPath).toLowerCase();
      if (ext !== ".xlsx") outputPath = `${outputPath}.xlsx`;
      const dir = path.dirname(outputPath);
      fs.mkdirSync(dir, { recursive: true });
    }
    XLSX.writeFile(wb, outputPath, { bookType: "xlsx" });
    res.json({ ok: true, outputPath, rows: parsedExport ? dataRowCount : rowsRaw.length });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

function studentFilterHistorySignature(
  courseCanonicalNames: string[],
  competitionNames: string[],
  courseCodes: string[],
  graduationProjectKeys: string[],
  filterTitle: string,
  filterYear: string,
  programKind: string,
  extended?: Record<string, unknown>,
): string {
  const c = [...courseCanonicalNames].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const p = [...competitionNames].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const k = [...courseCodes].sort();
  const g = [...graduationProjectKeys].sort((a, b) => a.localeCompare(b, "zh-CN"));
  /** 与上线前签名兼容：仅「产业教育项目」写入 pk，微专业/旧客户端不传则与历史哈希一致 */
  const payload: Record<string, unknown> = {
    c,
    p,
    k,
    g,
    t: filterTitle,
    y: filterYear,
    ext: extended ?? {},
  };
  if (programKind === "industry_education") payload.pk = "industry_education";
  return crypto.createHash("sha256").update(JSON.stringify(payload), "utf8").digest("hex");
}

async function recordStudentFilterHistory(
  db: Db,
  input: {
    courseCanonicalNames: string[];
    competitionNames: string[];
    courseCodes: string[];
    graduationProjectKeys: string[];
    filterTitle: string;
    filterYear: string;
    programKind: string;
    extended?: Record<string, unknown>;
  },
): Promise<void> {
  const signature = studentFilterHistorySignature(
    input.courseCanonicalNames,
    input.competitionNames,
    input.courseCodes,
    input.graduationProjectKeys,
    input.filterTitle,
    input.filterYear,
    input.programKind,
    input.extended,
  );
  const now = new Date();
  await db.collection(COL.studentFilterHistory).updateOne(
    { signature },
    {
      $set: {
        courseCanonicalNames: input.courseCanonicalNames,
        competitionNames: input.competitionNames,
        courseCodes: input.courseCodes,
        graduationProjectKeys: input.graduationProjectKeys,
        filterTitle: input.filterTitle,
        filterYear: input.filterYear,
        programKind: input.programKind,
        extended: input.extended ?? {},
        lastUsedAt: now,
      },
      $setOnInsert: { signature, createdAt: now },
      $inc: { useCount: 1 },
    },
    { upsert: true },
  );
}

/** GET /api/v1/students?q=&limit=50&skip=0 */
v1StudentsRouter.get("/students", async (req, res) => {
  try {
    const db = getDb();
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const skip = Math.max(0, Number(req.query.skip) || 0);
    const q = String(req.query.q ?? "")
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const filter =
      q.length > 0
        ? {
            $or: [
              { _id: { $regex: q, $options: "i" } },
              { name: { $regex: q, $options: "i" } },
              { majorClass: { $regex: q, $options: "i" } },
            ],
          }
        : {};

    const col = db.collection<StudentDoc>(COL.students);
    const [rows, total] = await Promise.all([
      col
        .aggregate([
          { $match: filter },
          { $sort: { _id: 1 } },
          { $skip: skip },
          { $limit: limit },
          {
            $project: {
              _id: 1,
              name: 1,
              majorClass: 1,
              college: 1,
              updatedAt: 1,
              courseCount: { $size: { $ifNull: ["$courses", []] } },
              awardCount: { $size: { $ifNull: ["$awards", []] } },
            },
          },
        ])
        .toArray(),
      col.countDocuments(filter),
    ]);

    res.json({ ok: true, total, skip, limit, students: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** GET /api/v1/students/filter-history */
v1StudentsRouter.get("/students/filter-history", async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
    const rawRows = await getDb()
      .collection(COL.studentFilterHistory)
      .find({})
      .sort({ lastUsedAt: -1 })
      .limit(limit)
      .project({
        _id: 1,
        lastUsedAt: 1,
        createdAt: 1,
        useCount: 1,
        courseCanonicalNames: 1,
        courseCodes: 1,
        competitionNames: 1,
        graduationProjectKeys: 1,
        filterTitle: 1,
        filterYear: 1,
        programKind: 1,
        extended: 1,
      })
      .toArray();
    const rows = rawRows.map((r) => {
      const ext = (r as { extended?: Record<string, unknown> }).extended ?? {};
      return {
        ...r,
        selectedCourses: Array.isArray(ext.selectedCourses) ? ext.selectedCourses : [],
        courseThresholdLogic: ext.courseThresholdLogic === "OR" ? "OR" : "AND",
        requiredCourseCountMin:
          typeof ext.requiredCourseCountMin === "number" ? ext.requiredCourseCountMin : 0,
        electiveCourseCountMin:
          typeof ext.electiveCourseCountMin === "number" ? ext.electiveCourseCountMin : 0,
        requiredCreditsMin: typeof ext.requiredCreditsMin === "number" ? ext.requiredCreditsMin : 0,
        electiveCreditsMin: typeof ext.electiveCreditsMin === "number" ? ext.electiveCreditsMin : 0,
        electiveSpecificCreditsMin:
          typeof ext.electiveSpecificCreditsMin === "number" ? ext.electiveSpecificCreditsMin : 0,
        totalCreditsMin: typeof ext.totalCreditsMin === "number" ? ext.totalCreditsMin : 0,
        competitionAnyRecord: ext.competitionAnyRecord === true,
        selectedCompetitions: Array.isArray(ext.selectedCompetitions) ? ext.selectedCompetitions : [],
        competitionAnyRecordBonusCredits:
          typeof ext.competitionAnyRecordBonusCredits === "number" ? ext.competitionAnyRecordBonusCredits : 0,
        competitionElectiveCreditsEach:
          typeof ext.competitionElectiveCreditsEach === "number" ? ext.competitionElectiveCreditsEach : 0,
        competitionCutoffYmd: typeof ext.competitionCutoffYmd === "string" ? ext.competitionCutoffYmd : "",
        courseSemesterMax: typeof ext.courseSemesterMax === "string" ? ext.courseSemesterMax : "",
        passingScoreMin: typeof ext.passingScoreMin === "number" ? ext.passingScoreMin : 60,
      };
    });
    res.json({ ok: true, items: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/**
 * GET /api/v1/students/student-no-name-conflicts
 * 检测「同一数字学号」是否对应多条 Mongo 学生文档（常见原因：前导零不一致或多次导入），并列出各条学号串与姓名。
 */
v1StudentsRouter.get("/students/student-no-name-conflicts", async (_req, res) => {
  try {
    const col = getDb().collection<StudentDoc>(COL.students);
    const rows = await col
      .find({ _id: { $regex: /^\d+$/ } })
      .project({ _id: 1, name: 1 })
      .toArray();

    const byCanon = new Map<string, { studentNo: string; name: string }[]>();
    for (const r of rows) {
      const studentNo = String(r._id ?? "");
      const key = canonicalNumericStudentNo(studentNo);
      if (!key) continue;
      const name = String(r.name ?? "").trim() || studentNo;
      const list = byCanon.get(key) ?? [];
      list.push({ studentNo, name });
      byCanon.set(key, list);
    }

    const groups = [...byCanon.entries()]
      .filter(([, entries]) => entries.length > 1)
      .map(([canonicalStudentNo, entries]) => ({
        canonicalStudentNo,
        entries,
      }))
      .sort((a, b) => a.canonicalStudentNo.localeCompare(b.canonicalStudentNo, undefined, { numeric: true }));

    const hasConflict = groups.length > 0;
    res.json({
      ok: true,
      hasConflict,
      message: hasConflict ? null : "无冲突",
      groups,
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** DELETE /api/v1/students/filter-history/:id */
v1StudentsRouter.delete("/students/filter-history/:id", async (req, res) => {
  try {
    const id = String(req.params.id ?? "").trim();
    if (!ObjectId.isValid(id)) {
      res.status(400).json({ ok: false, error: "无效的 history id" });
      return;
    }
    const r = await getDb()
      .collection(COL.studentFilterHistory)
      .deleteOne({ _id: new ObjectId(id) });
    if (r.deletedCount === 0) {
      res.status(404).json({ ok: false, error: "未找到该历史记录" });
      return;
    }
    res.json({ ok: true, deleted: 1 });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** GET /api/v1/students/:id */
v1StudentsRouter.get("/students/:id", async (req, res) => {
  try {
    const id = String(req.params.id ?? "").trim();
    if (!id) {
      res.status(400).json({ ok: false, error: "缺少学号" });
      return;
    }
    const doc = await getDb().collection<StudentDoc>(COL.students).findOne({ _id: id });
    if (!doc) {
      res.status(404).json({ ok: false, error: "未找到该学生" });
      return;
    }
    res.json({ ok: true, student: doc });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** GET /api/v1/import/batches?limit=30 */
v1StudentsRouter.get("/import/batches", async (req, res) => {
  try {
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
    const rows = await getDb()
      .collection(COL.importBatches)
      .find({})
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
    const batches = rows.map((b) => {
      const filename = typeof b.filename === "string" ? repairMisdecodedUtf8Filename(b.filename) : b.filename;
      return { ...b, filename };
    });
    res.json({ ok: true, batches });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** GET /api/v1/catalog/course-offerings */
v1StudentsRouter.get("/catalog/course-offerings", async (_req, res) => {
  try {
    const rows = await getDb()
      .collection(COL.courseOfferings)
      .find({})
      .sort({ semester: 1, courseCode: 1 })
      .toArray();
    res.json({ ok: true, offerings: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** GET /api/v1/catalog/competitions */
v1StudentsRouter.get("/catalog/competitions", async (_req, res) => {
  try {
    const rows = await getDb()
      .collection<StudentDoc>(COL.students)
      .aggregate<{ _id: string }>([
        { $unwind: { path: "$awards", preserveNullAndEmptyArrays: false } },
        { $match: { "awards.competitionName": { $type: "string", $ne: "" } } },
        { $group: { _id: "$awards.competitionName" } },
        { $sort: { _id: 1 } },
      ])
      .toArray();
    res.json({ ok: true, competitions: rows.map((r) => r._id) });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/**
 * 从规则名 / 导入的结业项目名中提取简短筛选标题（如 《5G技术应用》产业教育项目 → 5G技术应用）
 */
function industryProgramShortTitle(full: string): string {
  const s = full.trim();
  if (!s) return "";
  const m = s.match(/^《([^》]+)》/u);
  if (m?.[1]) return m[1].trim();
  return s.replace(/(?:产业教育项目|微专业)\s*$/u, "").trim() || s;
}

/** GET /api/v1/catalog/industry-program-presets — 结业筛选页：微专业 / 产业教育项目预设（填充筛选标题） */
v1StudentsRouter.get("/catalog/industry-program-presets", async (_req, res) => {
  try {
    const db = getDb();
    const byTitle = new Map<string, { label: string; filterTitle: string }>();

    const rules = await db
      .collection<GraduationRuleSetDoc>(COL.graduationRuleSets)
      .find({})
      .project({ name: 1 })
      .sort({ updatedAt: -1 })
      .toArray();
    for (const r of rules) {
      const name = String(r.name ?? "").trim();
      if (!name) continue;
      const filterTitle = industryProgramShortTitle(name);
      if (!filterTitle) continue;
      if (!byTitle.has(filterTitle)) {
        byTitle.set(filterTitle, { filterTitle, label: name });
      }
    }

    const projAgg = await db
      .collection<StudentDoc>(COL.students)
      .aggregate<{ projectName: string; projectYear: string }>([
        { $unwind: { path: "$graduationProjects", preserveNullAndEmptyArrays: false } },
        {
          $match: {
            "graduationProjects.projectName": { $type: "string", $ne: "" },
          },
        },
        {
          $group: {
            _id: "$graduationProjects.projectKey",
            projectName: { $first: "$graduationProjects.projectName" },
            projectYear: { $first: "$graduationProjects.projectYear" },
          },
        },
      ])
      .toArray();

    for (const r of projAgg) {
      const pn = String(r.projectName ?? "").trim();
      if (!pn) continue;
      const filterTitle = industryProgramShortTitle(pn);
      if (!filterTitle) continue;
      const year = String(r.projectYear ?? "").trim();
      const label = year ? `${year} · ${pn}` : pn;
      if (!byTitle.has(filterTitle)) {
        byTitle.set(filterTitle, { filterTitle, label });
      }
    }

    const presets = [...byTitle.values()].sort((a, b) =>
      a.filterTitle.localeCompare(b.filterTitle, "zh-CN"),
    );

    res.json({ ok: true, presets });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** GET /api/v1/catalog/graduation-projects */
v1StudentsRouter.get("/catalog/graduation-projects", async (_req, res) => {
  try {
    const rows = await getDb()
      .collection<StudentDoc>(COL.students)
      .aggregate<{ _id: string; projectName: string; projectYear: string }>([
        { $unwind: { path: "$graduationProjects", preserveNullAndEmptyArrays: false } },
        {
          $match: {
            "graduationProjects.projectKey": { $type: "string", $ne: "" },
            "graduationProjects.projectName": { $type: "string", $ne: "" },
            "graduationProjects.projectYear": { $type: "string", $ne: "" },
          },
        },
        {
          $group: {
            _id: "$graduationProjects.projectKey",
            projectName: { $first: "$graduationProjects.projectName" },
            projectYear: { $first: "$graduationProjects.projectYear" },
          },
        },
        { $sort: { projectYear: -1, projectName: 1 } },
      ])
      .toArray();
    res.json({
      ok: true,
      projects: rows.map((r) => ({
        projectKey: r._id,
        projectName: r.projectName,
        projectYear: r.projectYear,
      })),
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** GET /api/v1/catalog/micro-major-options?zcYear=2026 — 与导入 microMajors.zcYear / microMajorName 对齐 */
v1StudentsRouter.get("/catalog/micro-major-options", async (req, res) => {
  try {
    const zcYear = String(req.query.zcYear ?? "").trim();
    if (!/^\d{4}$/.test(zcYear)) {
      res.status(400).json({ ok: false, error: "请提供四位数字 zcYear（与导入名单 ZCNF 一致，如 2026）" });
      return;
    }
    const rows = await getDb()
      .collection<StudentDoc>(COL.students)
      .aggregate<{ _id: string }>([
        { $match: { microMajors: { $elemMatch: { zcYear } } } },
        { $unwind: "$microMajors" },
        {
          $match: {
            "microMajors.zcYear": zcYear,
            "microMajors.microMajorName": { $type: "string", $ne: "" },
          },
        },
        { $group: { _id: "$microMajors.microMajorName" } },
        { $sort: { _id: 1 } },
      ])
      .toArray();
    const names = rows.map((r) => String(r._id ?? "").trim()).filter((s) => s.length > 0);
    res.json({ ok: true, zcYear, names });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** GET /api/v1/courses/list?q=&semester= */
v1StudentsRouter.get("/courses/list", async (req, res) => {
  try {
    const q = String(req.query.q ?? "").trim();
    const semester = String(req.query.semester ?? "").trim();
    const qRegex = q ? new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null;
    const rows = await getDb()
      .collection(COL.courseOfferings)
      .aggregate([
        ...(semester ? [{ $match: { semester } }] : []),
        {
          $lookup: {
            from: COL.students,
            let: { code: "$courseCode", sem: "$semester" },
            pipeline: [
              { $unwind: { path: "$courses", preserveNullAndEmptyArrays: false } },
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ["$courses.courseCode", "$$code"] },
                      { $eq: ["$courses.semester", "$$sem"] },
                    ],
                  },
                },
              },
              {
                $group: {
                  _id: null,
                  studentCount: { $sum: 1 },
                  passCount: {
                    $sum: { $cond: [{ $eq: ["$courses.passing", true] }, 1, 0] },
                  },
                },
              },
            ],
            as: "courseStats",
          },
        },
        {
          $project: {
            _id: 0,
            semester: 1,
            courseCode: 1,
            courseName: 1,
            credits: 1,
            microClassTag: 1,
            combinedClassFlag: 1,
            studentCount: { $ifNull: [{ $arrayElemAt: ["$courseStats.studentCount", 0] }, 0] },
            passCount: { $ifNull: [{ $arrayElemAt: ["$courseStats.passCount", 0] }, 0] },
          },
        },
        ...(qRegex
          ? [{ $match: { $or: [{ courseCode: qRegex }, { courseName: qRegex }, { semester: qRegex }] } }]
          : []),
        { $sort: { semester: -1, courseCode: 1 } },
      ])
      .toArray();
    const courses = rows.map((r) => ({
      ...r,
      canonicalCourseName: normalizeDisplayCourseName(String((r as { courseName?: string }).courseName ?? "")),
    }));
    res.json({ ok: true, courses });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** GET /api/v1/courses/enrollments?courseCode=&semester= */
v1StudentsRouter.get("/courses/enrollments", async (req, res) => {
  try {
    const courseCode = String(req.query.courseCode ?? "").trim();
    const semester = String(req.query.semester ?? "").trim();
    if (!courseCode || !semester) {
      res.status(400).json({ ok: false, error: "courseCode 与 semester 必填" });
      return;
    }
    const rows = await getDb()
      .collection<StudentDoc>(COL.students)
      .aggregate([
        { $unwind: { path: "$courses", preserveNullAndEmptyArrays: false } },
        { $match: { "courses.courseCode": courseCode, "courses.semester": semester } },
        {
          $project: {
            _id: 1,
            name: 1,
            majorClass: { $ifNull: ["$courses.majorClass", "$majorClass"] },
            credits: "$courses.credits",
            gradeRaw: "$courses.gradeRaw",
            gradeScore: "$courses.gradeScore",
            passing: "$courses.passing",
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray();
    res.json({ ok: true, students: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** POST /api/v1/courses/offering/patch — 更新开课目录并同步该课所有选课记录中的课名/学分/合班字段 */
v1StudentsRouter.post("/courses/offering/patch", async (req, res) => {
  try {
    const actor = await requireActiveUser(getDb(), req);
    if (!actor) {
      res.status(401).json({ ok: false, error: "请先登录并通过审批" });
      return;
    }
    const db = getDb();
    const semester = String(req.body?.semester ?? "").trim();
    const courseCode = String(req.body?.courseCode ?? "").trim();
    if (!semester || !courseCode) {
      res.status(400).json({ ok: false, error: "semester 与 courseCode 必填" });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const has = (k: string) => body[k] !== undefined && body[k] !== null;
    const rawNext = body["courseCodeNext"];
    const courseCodeNext =
      rawNext !== undefined && rawNext !== null && String(rawNext).trim() !== ""
        ? String(rawNext).trim()
        : null;
    const rekey = courseCodeNext !== null && courseCodeNext !== courseCode;
    if (!has("courseName") && !has("credits") && !has("microClassTag") && !has("combinedClassFlag") && !rekey) {
      res.status(400).json({ ok: false, error: "至少提供一项要修改的字段（含课程编号变更）" });
      return;
    }
    const ex = await db.collection(COL.courseOfferings).findOne({ semester, courseCode });
    if (!ex) {
      res.status(404).json({ ok: false, error: "未找到该开课记录" });
      return;
    }
    if (rekey) {
      const clash = await db.collection(COL.courseOfferings).findOne({ semester, courseCode: courseCodeNext });
      if (clash) {
        res.status(400).json({ ok: false, error: "该学期下目标课程编号已存在" });
        return;
      }
    }
    const now = new Date();
    const offeringSet: Record<string, unknown> = { updatedAt: now };
    if (has("courseName")) {
      const cn = String(body.courseName).trim();
      if (!cn) {
        res.status(400).json({ ok: false, error: "课程名称不能为空" });
        return;
      }
      offeringSet.courseName = cn;
    }
    if (has("credits")) {
      const c = Number(body.credits);
      if (!Number.isFinite(c) || c < 0) {
        res.status(400).json({ ok: false, error: "课程学分须为非负数字" });
        return;
      }
      offeringSet.credits = c;
    }
    if (has("microClassTag")) offeringSet.microClassTag = String(body.microClassTag).trim();
    if (has("combinedClassFlag")) offeringSet.combinedClassFlag = String(body.combinedClassFlag).trim();
    if (rekey) offeringSet.courseCode = courseCodeNext;

    const sync: Record<string, unknown> = {};
    if (has("courseName")) sync["courses.$[e].courseName"] = offeringSet.courseName;
    if (has("credits")) sync["courses.$[e].credits"] = offeringSet.credits;
    if (has("microClassTag")) sync["courses.$[e].microClassTag"] = offeringSet.microClassTag;
    if (has("combinedClassFlag")) sync["courses.$[e].combinedClassFlag"] = offeringSet.combinedClassFlag;
    if (rekey) sync["courses.$[e].courseCode"] = courseCodeNext;
    if (Object.keys(sync).length > 0) {
      await db.collection<StudentDoc>(COL.students).updateMany(
        { "courses.courseCode": courseCode, "courses.semester": semester },
        { $set: sync },
        { arrayFilters: [{ "e.courseCode": courseCode, "e.semester": semester }] },
      );
    }
    await db.collection(COL.courseOfferings).updateOne({ semester, courseCode }, { $set: offeringSet });
    await writeAuditLog(db, req, {
      action: "course_offering.patch",
      resource: "course_offerings",
      resourceId: `${semester}/${courseCode}`,
      summary: rekey ? "更新开课信息（含课程编号变更）" : "更新开课信息与选课同步字段",
      detail: {
        semester,
        courseCode,
        courseCodeNext: rekey ? courseCodeNext : undefined,
        fields: Object.keys(offeringSet),
      },
    });
    res.json({ ok: true, semester, nextCourseCode: rekey ? courseCodeNext : undefined });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** POST /api/v1/courses/offering/delete — 删除开课目录及所有学生该课选课（仅管理员） */
v1StudentsRouter.post("/courses/offering/delete", async (req, res) => {
  try {
    const db = getDb();
    const admin = await requireAdmin(db, req);
    if (!admin) {
      res.status(403).json({ ok: false, error: "仅管理员可删除整门课程" });
      return;
    }
    const semester = String(req.body?.semester ?? "").trim();
    const courseCode = String(req.body?.courseCode ?? "").trim();
    if (!semester || !courseCode) {
      res.status(400).json({ ok: false, error: "semester 与 courseCode 必填" });
      return;
    }
    if (req.body?.confirm !== "DELETE_COURSE_AND_ENROLLMENTS") {
      res.status(400).json({
        ok: false,
        error: '请在 JSON body 中设置 confirm 为字面量 "DELETE_COURSE_AND_ENROLLMENTS"',
      });
      return;
    }
    const now = new Date();
    const delOff = await db.collection(COL.courseOfferings).deleteOne({ semester, courseCode });
    const pullStu = await db.collection<StudentDoc>(COL.students).updateMany(
      { "courses.courseCode": courseCode, "courses.semester": semester },
      { $pull: { courses: { courseCode, semester } }, $set: { updatedAt: now } },
    );
    await writeAuditLog(db, req, {
      action: "course_offering.delete",
      resource: "course_offerings",
      resourceId: `${semester}/${courseCode}`,
      summary: "删除整门课程及全体选课记录",
      detail: {
        semester,
        courseCode,
        deletedOfferings: delOff.deletedCount,
        studentsMatched: pullStu.matchedCount,
        studentsModified: pullStu.modifiedCount,
      },
    });
    res.json({
      ok: true,
      deletedOfferings: delOff.deletedCount,
      studentsMatched: pullStu.matchedCount,
      studentsModified: pullStu.modifiedCount,
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** POST /api/v1/courses/enrollments/bulk-update */
v1StudentsRouter.post("/courses/enrollments/bulk-update", async (req, res) => {
  try {
    const actor = await requireActiveUser(getDb(), req);
    if (!actor) {
      res.status(401).json({ ok: false, error: "请先登录并通过审批" });
      return;
    }
    const db = getDb();
    const semester = String(req.body?.semester ?? "").trim();
    const courseCode = String(req.body?.courseCode ?? "").trim();
    const rowsRaw: unknown[] = Array.isArray(req.body?.rows) ? (req.body.rows as unknown[]) : [];
    if (!semester || !courseCode || rowsRaw.length === 0) {
      res.status(400).json({ ok: false, error: "semester、courseCode、rows 必填" });
      return;
    }
    let updated = 0;
    for (const raw of rowsRaw) {
      const row = (raw ?? {}) as Record<string, unknown>;
      const studentNo = String(row.studentNo ?? row._id ?? "").trim();
      if (!studentNo) continue;
      const stu = await db.collection<StudentDoc>(COL.students).findOne({ _id: studentNo });
      if (!stu) continue;
      const cur = stu.courses?.find((c) => c.courseCode === courseCode && c.semester === semester);
      if (!cur) continue;

      const rootSet: Record<string, unknown> = { updatedAt: new Date() };
      if (row.name !== undefined) rootSet.name = String(row.name).trim() || studentNo;

      const courseSet: Record<string, unknown> = {};
      if (row.majorClass !== undefined) courseSet["courses.$[e].majorClass"] = String(row.majorClass).trim();

      let gradeRaw: string | null | undefined;
      if (row.gradeRaw !== undefined) {
        const g = row.gradeRaw;
        gradeRaw = g === null || g === "" ? null : String(g);
        courseSet["courses.$[e].gradeRaw"] = gradeRaw;
      }
      let gradeScore: number | null | undefined;
      if (row.gradeScore !== undefined) {
        if (row.gradeScore === null || row.gradeScore === "") gradeScore = null;
        else {
          const n = Number(row.gradeScore);
          gradeScore = Number.isFinite(n) ? n : null;
        }
        courseSet["courses.$[e].gradeScore"] = gradeScore;
      }

      if (row.gradeRaw !== undefined || row.gradeScore !== undefined) {
        const effRaw = row.gradeRaw !== undefined ? (gradeRaw as string | null) : cur.gradeRaw;
        const effScore = row.gradeScore !== undefined ? (gradeScore as number | null) : cur.gradeScore;
        courseSet["courses.$[e].passing"] = isPassing(effScore ?? null, effRaw ?? null);
      }

      const hasCourseFields = Object.keys(courseSet).length > 0;
      if (hasCourseFields) {
        const r = await db.collection<StudentDoc>(COL.students).updateOne(
          { _id: studentNo, "courses.courseCode": courseCode, "courses.semester": semester },
          { $set: { ...courseSet, ...rootSet } },
          { arrayFilters: [{ "e.courseCode": courseCode, "e.semester": semester }] },
        );
        if (r.matchedCount) updated += 1;
      } else if (row.name !== undefined) {
        const r = await db.collection<StudentDoc>(COL.students).updateOne({ _id: studentNo }, { $set: rootSet });
        if (r.matchedCount) updated += 1;
      }
    }
    await writeAuditLog(db, req, {
      action: "course_enrollments.bulk_update",
      resource: "students.courses",
      resourceId: `${semester}/${courseCode}`,
      summary: `批量更新选课成绩（${rowsRaw.length} 行）`,
      detail: { semester, courseCode, rowCount: rowsRaw.length },
    });
    res.json({ ok: true, updated });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** POST /api/v1/courses/enrollments/bulk-delete */
v1StudentsRouter.post("/courses/enrollments/bulk-delete", async (req, res) => {
  try {
    const actor = await requireActiveUser(getDb(), req);
    if (!actor) {
      res.status(401).json({ ok: false, error: "请先登录并通过审批" });
      return;
    }
    const db = getDb();
    const semester = String(req.body?.semester ?? "").trim();
    const courseCode = String(req.body?.courseCode ?? "").trim();
    const nosRaw: unknown[] = Array.isArray(req.body?.studentNos) ? (req.body.studentNos as unknown[]) : [];
    const studentNos = [...new Set(nosRaw.map((x) => String(x ?? "").trim()).filter(Boolean))];
    if (!semester || !courseCode || studentNos.length === 0) {
      res.status(400).json({ ok: false, error: "semester、courseCode、studentNos 必填" });
      return;
    }
    let pulled = 0;
    const now = new Date();
    for (const sid of studentNos) {
      const r = await db.collection<StudentDoc>(COL.students).updateOne(
        { _id: sid },
        { $pull: { courses: { courseCode, semester } }, $set: { updatedAt: now } },
      );
      if (r.modifiedCount) pulled += 1;
    }
    await writeAuditLog(db, req, {
      action: "course_enrollments.bulk_delete",
      resource: "students.courses",
      resourceId: `${semester}/${courseCode}`,
      summary: `删除选课记录（${studentNos.length} 人）`,
      detail: { semester, courseCode, studentNos },
    });
    res.json({ ok: true, modifiedStudents: pulled });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** POST /api/v1/students/filter */
v1StudentsRouter.post("/students/filter", async (req, res) => {
  try {
    const db = getDb();
    const courseCanonicalRaw: unknown[] = Array.isArray(req.body?.courseCanonicalNames)
      ? (req.body.courseCanonicalNames as unknown[])
      : [];
    const courseCodesRaw: unknown[] = Array.isArray(req.body?.courseCodes)
      ? (req.body.courseCodes as unknown[])
      : [];
    const courseRequirements: unknown[] = Array.isArray(req.body?.courseRequirements)
      ? (req.body.courseRequirements as unknown[])
      : [];
    const competitionNames: unknown[] = Array.isArray(req.body?.competitionNames)
      ? (req.body.competitionNames as unknown[])
      : [];
    const selectedCompetitionsRaw: unknown[] = Array.isArray(req.body?.selectedCompetitions)
      ? (req.body.selectedCompetitions as unknown[])
      : [];
    /** 为 true 时：不要求勾选具体竞赛名，只要有任意一条竞赛（获奖）记录即满足赛块 */
    const competitionAnyRecord = Boolean(req.body?.competitionAnyRecord);
    const competitionAnyRecordBonusCredits = Number(req.body?.competitionAnyRecordBonusCredits);
    const competitionElectiveCreditsEach = Number(req.body?.competitionElectiveCreditsEach);
    const graduationProjectKeysRaw: unknown[] = Array.isArray(req.body?.graduationProjectKeys)
      ? (req.body.graduationProjectKeys as unknown[])
      : [];
    const filterTitle = String(req.body?.filterTitle ?? "").trim().slice(0, 200);
    const filterYearRaw = String(req.body?.filterYear ?? "").trim();
    /** 结业筛选展示用年份：自由文本（不再限定 24/25 下拉），最长 64 */
    const filterYear = filterYearRaw.length > 64 ? filterYearRaw.slice(0, 64) : filterYearRaw;
    const programKindRaw = String(req.body?.programKind ?? "")
      .trim()
      .toLowerCase()
      .replace(/-/g, "_");
    const programKind =
      programKindRaw === "industry_education"
        ? "industry_education"
        : programKindRaw === "micro_major"
          ? "micro_major"
          : "";

    let microMajorZcYearForMatch: string | null = null;
    let microMajorNameForMatch: string | null = null;
    if (programKind === "micro_major") {
      const microMajorZcYear = String(req.body?.microMajorZcYear ?? "").trim();
      const microMajorName = String(req.body?.microMajorName ?? "").trim().slice(0, 200);
      if (!/^\d{4}$/.test(microMajorZcYear)) {
        res.status(400).json({
          ok: false,
          error: "微专业模式请填写四位数字 microMajorZcYear（与导入名单 ZCNF 一致，如 2026）",
        });
        return;
      }
      if (!microMajorName) {
        res.status(400).json({ ok: false, error: "微专业模式请选择 microMajorName（导入名单中的专业名称）" });
        return;
      }
      microMajorZcYearForMatch = microMajorZcYear;
      microMajorNameForMatch = microMajorName;
    }
    const selectedCoursesRaw: unknown[] = Array.isArray(req.body?.selectedCourses) ? (req.body.selectedCourses as unknown[]) : [];
    const graduationCreditModeRaw = String(req.body?.graduationCreditMode ?? "mode1").trim().toLowerCase();
    const graduationCreditMode: "mode1" | "mode2" = graduationCreditModeRaw === "mode2" ? "mode2" : "mode1";
    const courseThresholdLogicRaw = String(req.body?.courseThresholdLogic ?? "OR").trim().toUpperCase();
    /** 模式1：与文档一致，「必修门数」与「总学分合计」固定为 OR */
    const courseThresholdLogic: "AND" | "OR" =
      graduationCreditMode === "mode1" ? "OR" : courseThresholdLogicRaw === "OR" ? "OR" : "AND";
    const requiredCourseCountMin = Number(req.body?.requiredCourseCountMin);
    const electiveCourseCountMin = Number(req.body?.electiveCourseCountMin);
    const requiredCreditsMin = Number(req.body?.requiredCreditsMin);
    const electiveCreditsMin = Number(req.body?.electiveCreditsMin);
    const electiveSpecificCreditsMin = Number(req.body?.electiveSpecificCreditsMin);

    const normalizedCanonicalNames: string[] = [
      ...new Set(
        courseCanonicalRaw
          .map((x) => normalizeDisplayCourseName(String(x ?? "")))
          .filter((s: string) => s.length > 0),
      ),
    ];

    const fromExplicitCodes = courseCodesRaw
      .map((x: unknown) => String(x ?? "").trim())
      .filter((s): s is string => s.length > 0);
    const fromLegacyReqs = courseRequirements
      .map((c: unknown) => {
        const item = (c ?? {}) as { courseCode?: unknown };
        return String(item.courseCode ?? "").trim();
      })
      .filter((s): s is string => s.length > 0);

    const normalizedCourseCodes = [...new Set([...fromExplicitCodes, ...fromLegacyReqs])];
    const normalizedCompetitionNamesLegacy = competitionNames
      .map((x: unknown) => String(x ?? "").trim())
      .filter((s): s is string => s.length > 0);

    const selectedCompetitionsParsed = selectedCompetitionsRaw
      .map((it: unknown) => {
        const row = (it ?? {}) as { competitionName?: unknown; category?: unknown };
        const competitionName = String(row.competitionName ?? "").trim();
        const categoryRaw = String(row.category ?? "required").trim().toLowerCase();
        const category: "required" | "elective" = categoryRaw === "elective" ? "elective" : "required";
        return competitionName ? { competitionName, category } : null;
      })
      .filter((x): x is { competitionName: string; category: "required" | "elective" } => Boolean(x));

    const dedupSelectedCompetitions = [...new Map(selectedCompetitionsParsed.map((x) => [x.competitionName, x])).values()];

    const dedupCompetitions: { competitionName: string; category: "required" | "elective" }[] =
      dedupSelectedCompetitions.length > 0
        ? dedupSelectedCompetitions
        : normalizedCompetitionNamesLegacy.map((competitionName) => ({ competitionName, category: "required" as const }));

    const requiredCompetitionNames = [
      ...new Set(dedupCompetitions.filter((x) => x.category === "required").map((x) => x.competitionName)),
    ].sort((a, b) => a.localeCompare(b, "zh-CN"));
    const electiveCompetitionNames = [
      ...new Set(dedupCompetitions.filter((x) => x.category === "elective").map((x) => x.competitionName)),
    ].sort((a, b) => a.localeCompare(b, "zh-CN"));
    /** 与历史/审计「竞赛列表」对齐：含必修+选修全部勾选赛名 */
    const normalizedCompetitions = dedupCompetitions.map((x) => x.competitionName);
    const normalizedGraduationProjectKeys = [
      ...new Set(
        graduationProjectKeysRaw
          .map((x: unknown) => String(x ?? "").trim())
          .filter((s): s is string => s.length > 0),
      ),
    ];

    const selectedCourses = selectedCoursesRaw
      .map((it: unknown) => {
        const row = (it ?? {}) as { canonicalCourseName?: unknown; category?: unknown };
        const canonicalCourseName = normalizeDisplayCourseName(String(row.canonicalCourseName ?? ""));
        const categoryRaw = String(row.category ?? "required").trim().toLowerCase();
        const category: "required" | "elective" = categoryRaw === "elective" ? "elective" : "required";
        return canonicalCourseName ? { canonicalCourseName, category } : null;
      })
      .filter((x): x is { canonicalCourseName: string; category: "required" | "elective" } => Boolean(x));

    const dedupSelectedCourses = [...new Map(selectedCourses.map((x) => [x.canonicalCourseName, x])).values()];
    const selectedRequiredCanon = dedupSelectedCourses
      .filter((x) => x.category === "required")
      .map((x) => x.canonicalCourseName);
    const selectedElectiveCanon = dedupSelectedCourses
      .filter((x) => x.category === "elective")
      .map((x) => x.canonicalCourseName);

    const requiredCountMinSafe = Number.isFinite(requiredCourseCountMin) && requiredCourseCountMin > 0 ? Math.floor(requiredCourseCountMin) : 0;
    const electiveCountMinSafe = Number.isFinite(electiveCourseCountMin) && electiveCourseCountMin > 0 ? Math.floor(electiveCourseCountMin) : 0;
    const reqCreditsSafe = Number.isFinite(requiredCreditsMin) && requiredCreditsMin > 0 ? requiredCreditsMin : 0;
    const eleCreditsSafe = Number.isFinite(electiveCreditsMin) && electiveCreditsMin > 0 ? electiveCreditsMin : 0;
    const electiveSpecificCreditsSafe =
      Number.isFinite(electiveSpecificCreditsMin) && electiveSpecificCreditsMin > 0 ? electiveSpecificCreditsMin : 0;
    const anyRecordBonusCreditsSafe =
      Number.isFinite(competitionAnyRecordBonusCredits) && competitionAnyRecordBonusCredits > 0
        ? competitionAnyRecordBonusCredits
        : 0;
    const electiveCompCreditsEachSafe =
      Number.isFinite(competitionElectiveCreditsEach) && competitionElectiveCreditsEach > 0
        ? competitionElectiveCreditsEach
        : 0;
    const totalCreditsMin = reqCreditsSafe + eleCreditsSafe;
    const mode2CombinedCreditsMin =
      graduationCreditMode === "mode2" && Number.isFinite(requiredCreditsMin) && requiredCreditsMin > 0
        ? requiredCreditsMin
        : 0;

    if (graduationCreditMode === "mode2") {
      if (dedupSelectedCourses.length === 0) {
        res.status(400).json({
          ok: false,
          error: "模式2 需先按课名勾选课程，并在左侧将课程分别标为「必修」与「选修」",
        });
        return;
      }
      const nReq = selectedRequiredCanon.length;
      const nEle = selectedElectiveCanon.length;
      if (nReq === 0 || nEle === 0) {
        const parts: string[] = [];
        if (nReq === 0) parts.push("标为「必修」的课程门数为 0");
        if (nEle === 0) parts.push("标为「选修」的课程门数为 0");
        res.status(400).json({
          ok: false,
          error: `模式2 要求勾选课程中同时包含必修与选修：${parts.join("；")}`,
        });
        return;
      }
      if (mode2CombinedCreditsMin <= 0) {
        res.status(400).json({ ok: false, error: "模式2 请填写总学分门槛（正数）" });
        return;
      }
    }

    const hasCourseCompetitionInput =
      normalizedCanonicalNames.length > 0 ||
      normalizedCourseCodes.length > 0 ||
      requiredCompetitionNames.length > 0 ||
      electiveCompetitionNames.length > 0 ||
      dedupSelectedCourses.length > 0 ||
      competitionAnyRecord;

    if (programKind === "micro_major") {
      if (!hasCourseCompetitionInput && graduationCreditMode === "mode2") {
        res.status(400).json({
          ok: false,
          error: "微专业模式下，模式2 必须勾选课程；若仅按导入名单筛选全员，请切换到模式1 且不勾选课程/竞赛",
        });
        return;
      }
    } else if (!hasCourseCompetitionInput) {
      res.status(400).json({ ok: false, error: "至少勾选一门课程条件或一项竞赛（或勾选「任意竞赛记录」）" });
      return;
    }

    const competitionCutoffYmd = parseCompetitionCutoffYmd(req.body?.competitionCutoffDate);
    const courseSemesterMaxRaw = String(req.body?.courseSemesterMax ?? "").trim();
    const passingScoreMin = parsePassingScoreMin(req.body?.passingScoreMin);

    let allowedSemesters: string[] | null = null;
    if (courseSemesterMaxRaw) {
      const maxRank = parseSemesterRank(courseSemesterMaxRaw);
      if (maxRank !== null) {
        const allSem = (await db.collection(COL.courseOfferings).distinct("semester")) as string[];
        allowedSemesters = allSem.filter((sem) => {
          const r = parseSemesterRank(sem);
          return r !== null && r <= maxRank;
        });
      }
    }
    const allowedSemesterSet =
      allowedSemesters && allowedSemesters.length > 0 ? new Set(allowedSemesters) : null;

    const countByCanon = (canon: string) =>
      coursePassingCountExprByCanonicalRegex(
        canonicalCourseNameRegexPattern(canon),
        passingScoreMin,
        allowedSemesters,
      );
    const countByCode = (courseCode: string) =>
      coursePassingCountExprByCode(courseCode, passingScoreMin, allowedSemesters);

    const exprCountGt0 = (countExpr: Record<string, unknown>) => ({
      $expr: { $gt: [countExpr, 0] },
    });

    const effectiveCanonForLegacy =
      dedupSelectedCourses.length > 0 ? dedupSelectedCourses.map((x) => x.canonicalCourseName) : normalizedCanonicalNames;

    /**
     * 勾选 `selectedCourses` 且「选修门数下限」>0 时：必修仍在库里按每门 AND；
     * 选修池改为「池中至少 N 门有任意学期及格记录」，避免误用「池内每一门都 AND」导致无法表达「四门任选二」。
     */
    const useElectiveNOfMInQuery =
      graduationCreditMode !== "mode2" &&
      dedupSelectedCourses.length > 0 &&
      selectedElectiveCanon.length > 0 &&
      electiveCountMinSafe > 0;

    const electivePassedCountExpr = (canon: string) => ({
      $cond: [{ $gt: [countByCanon(canon), 0] }, 1, 0],
    });

    let courseBlockByName: Record<string, unknown> | null;
    if (graduationCreditMode === "mode2") {
      const requiredExprParts = selectedRequiredCanon.map((n) => ({ $gt: [countByCanon(n), 0] }));
      courseBlockByName =
        requiredExprParts.length === 1
          ? exprCountGt0(countByCanon(selectedRequiredCanon[0]!))
          : { $expr: { $and: requiredExprParts } };
    } else if (useElectiveNOfMInQuery) {
      const requiredExprParts = selectedRequiredCanon.map((n) => ({ $gt: [countByCanon(n), 0] }));
      const poolSumExpr =
        selectedElectiveCanon.length === 1
          ? electivePassedCountExpr(selectedElectiveCanon[0]!)
          : { $add: selectedElectiveCanon.map((canon) => electivePassedCountExpr(canon)) };
      courseBlockByName = {
        $expr: {
          $and: [...requiredExprParts, { $gte: [poolSumExpr, electiveCountMinSafe] }],
        },
      };
    } else if (effectiveCanonForLegacy.length === 0) {
      courseBlockByName = null;
    } else if (effectiveCanonForLegacy.length === 1) {
      courseBlockByName = exprCountGt0(countByCanon(effectiveCanonForLegacy[0]!));
    } else {
      courseBlockByName = {
        $expr: {
          $and: effectiveCanonForLegacy.map((n: string) => ({ $gt: [countByCanon(n), 0] })),
        },
      };
    }

    const courseBlockByCode: Record<string, unknown> | null =
      normalizedCourseCodes.length === 0
        ? null
        : normalizedCourseCodes.length === 1
          ? exprCountGt0(countByCode(normalizedCourseCodes[0]!))
          : {
              $expr: {
                $and: normalizedCourseCodes.map((code: string) => ({ $gt: [countByCode(code), 0] })),
              },
            };

    /** 有中文课名条件时仅用课名（与课号解耦）；否则退回课号条件（旧客户端） */
    const courseBlock: Record<string, unknown> | null =
      effectiveCanonForLegacy.length > 0 ? courseBlockByName : courseBlockByCode;

    const awardBlockAnyRecord: Record<string, unknown> = {
      $expr: { $gt: [awardAnyRecordCountExpr(competitionCutoffYmd), 0] },
    };
    const awardBlockByRequiredNames: Record<string, unknown> | null =
      requiredCompetitionNames.length === 0
        ? null
        : requiredCompetitionNames.length === 1
          ? exprCountGt0(awardNamedMatchCountExpr(requiredCompetitionNames[0]!, competitionCutoffYmd))
          : {
              $expr: {
                $or: requiredCompetitionNames.map((name: string) => ({
                  $gt: [awardNamedMatchCountExpr(name, competitionCutoffYmd), 0],
                })),
              },
            };
    /** 「任意竞赛记录」与具体赛名二选一：勾选前者时不按赛名过滤；仅「必修」赛名参与 $match */
    const awardBlock: Record<string, unknown> | null = competitionAnyRecord
      ? awardBlockAnyRecord
      : awardBlockByRequiredNames;

    const innerCourseAward: Record<string, unknown> | null =
      courseBlock && awardBlock ? { $and: [courseBlock, awardBlock] } : courseBlock ?? awardBlock ?? null;

    let baseMatch: Record<string, unknown>;
    if (programKind === "micro_major" && microMajorZcYearForMatch && microMajorNameForMatch) {
      const rosterMatch: Record<string, unknown> = {
        $expr: {
          $gt: [
            {
              $size: {
                $filter: {
                  input: { $ifNull: ["$microMajors", []] },
                  as: "mm",
                  cond: {
                    $and: [
                      { $eq: ["$$mm.zcYear", microMajorZcYearForMatch] },
                      { $eq: ["$$mm.microMajorName", microMajorNameForMatch] },
                    ],
                  },
                },
              },
            },
            0,
          ],
        },
      };
      baseMatch = innerCourseAward ? { $and: [rosterMatch, innerCourseAward] } : rosterMatch;
    } else {
      baseMatch = innerCourseAward ?? {};
    }

    const projectedPipeline = [
      { $match: baseMatch },
      { $sort: { _id: 1 as const } },
      {
        $project: {
          _id: 1,
          name: 1,
          majorClass: 1,
          college: 1,
          graduationProjectKeys: { $ifNull: ["$graduationProjectKeys", []] },
          courses: { $ifNull: ["$courses", []] },
          awards: { $ifNull: ["$awards", []] },
        },
      },
    ];

    type FilterResRow = {
      _id: string;
      name?: string;
      majorClass?: string;
      college?: string;
      courseCount?: number;
      awardCount?: number;
      requiredPassedCourseCount?: number;
      electivePassedCourseCount?: number;
      requiredPassedCredits?: number;
      electivePassedCredits?: number;
      totalPassedCredits?: number;
    };
    type FilterResRowWithGrad = FilterResRow & {
      graduationProjectKeys?: string[];
      courses?: StudentDoc["courses"];
      awards?: StudentDoc["awards"];
    };

    const filterCoursesForSnapshot = (courses: StudentDoc["courses"] | undefined): StudentDoc["courses"] => {
      const arr = Array.isArray(courses) ? courses : [];
      if (!allowedSemesterSet) return arr;
      return arr.filter((c) => allowedSemesterSet.has(String(c.semester ?? "")));
    };

    const filterAwardsForSnapshot = (awards: StudentDoc["awards"] | undefined): StudentDoc["awards"] => {
      const arr = Array.isArray(awards) ? awards : [];
      if (!competitionCutoffYmd) return arr;
      return arr.filter((a) => {
        const t = String(a?.competitionTime ?? "").trim();
        if (!/^\d{4}-\d{2}-\d{2}/.test(t)) return true;
        return t.slice(0, 10) <= competitionCutoffYmd;
      });
    };

    const evalAwardCreditsMode2 = (awardsFiltered: StudentDoc["awards"] | undefined): number => {
      if (graduationCreditMode !== "mode2") return 0;
      const arr = Array.isArray(awardsFiltered) ? awardsFiltered : [];
      let sum = 0;
      if (electiveCompCreditsEachSafe > 0 && electiveCompetitionNames.length > 0) {
        for (const n of electiveCompetitionNames) {
          if (arr.some((a) => String(a?.competitionName ?? "") === n)) {
            sum += electiveCompCreditsEachSafe;
          }
        }
      }
      if (competitionAnyRecord && anyRecordBonusCreditsSafe > 0 && arr.length > 0) {
        sum += anyRecordBonusCreditsSafe;
      }
      return sum;
    };

    const passCourseName = (n: string) => normalizeDisplayCourseName(n);
    const evalCourseStats = (courses: StudentDoc["courses"] | undefined) => {
      const rows = Array.isArray(courses) ? courses : [];
      const bestCreditByCanonical = new Map<string, number>();
      for (const c of rows) {
        if (!isPassingWithMin(c.gradeScore ?? null, c.gradeRaw ?? undefined, passingScoreMin)) continue;
        const canon = passCourseName(String(c.courseName ?? ""));
        if (!canon) continue;
        const credit = Number(c.credits);
        const v = Number.isFinite(credit) ? credit : 0;
        const prev = bestCreditByCanonical.get(canon) ?? -1;
        if (v > prev) bestCreditByCanonical.set(canon, v);
      }
      const sumCredits = (canons: string[]) => canons.reduce((acc, c) => acc + (bestCreditByCanonical.get(c) ?? 0), 0);
      const sumCount = (canons: string[]) => canons.reduce((acc, c) => acc + (bestCreditByCanonical.has(c) ? 1 : 0), 0);
      const requiredPassedCourseCount = sumCount(selectedRequiredCanon);
      const electivePassedCourseCount = sumCount(selectedElectiveCanon);
      const requiredPassedCredits = sumCredits(selectedRequiredCanon);
      const electivePassedCredits = sumCredits(selectedElectiveCanon);
      const totalPassedCredits = requiredPassedCredits + electivePassedCredits;
      return {
        requiredPassedCourseCount,
        electivePassedCourseCount,
        requiredPassedCredits,
        electivePassedCredits,
        totalPassedCredits,
      };
    };
    const passesThresholds = (stats: {
      requiredPassedCourseCount?: number;
      electivePassedCourseCount?: number;
      totalPassedCredits?: number;
      requiredPassedCredits?: number;
      electivePassedCredits?: number;
    }) => {
      if (graduationCreditMode === "mode2") {
        const tpc = stats.totalPassedCredits ?? 0;
        return mode2CombinedCreditsMin > 0 && tpc >= mode2CombinedCreditsMin;
      }
      const rpc = stats.requiredPassedCourseCount ?? 0;
      const epc = stats.electivePassedCourseCount ?? 0;
      const tpc = stats.totalPassedCredits ?? 0;
      const requiredCountOk = requiredCountMinSafe > 0 ? rpc >= requiredCountMinSafe : true;
      const totalCreditsOk = totalCreditsMin > 0 ? tpc >= totalCreditsMin : true;
      const baseOk =
        requiredCountMinSafe > 0 && totalCreditsMin > 0
          ? courseThresholdLogic === "OR"
            ? requiredCountOk || totalCreditsOk
            : requiredCountOk && totalCreditsOk
          : requiredCountOk && totalCreditsOk;
      const electiveCountOk = electiveCountMinSafe > 0 ? epc >= electiveCountMinSafe : true;
      const electiveCreditsOk =
        electiveSpecificCreditsSafe > 0 ? (stats.electivePassedCredits ?? 0) >= electiveSpecificCreditsSafe : true;
      const hasAnySelectedCoursePass =
        dedupSelectedCourses.length > 0 ? rpc + epc > 0 : true;
      return baseOk && electiveCountOk && electiveCreditsOk && hasAnySelectedCoursePass;
    };
    const stripGrad = (r: FilterResRowWithGrad): FilterResRow => ({
      _id: r._id,
      name: r.name,
      majorClass: r.majorClass,
      college: r.college,
      courseCount: r.courseCount,
      awardCount: r.awardCount,
      requiredPassedCourseCount: r.requiredPassedCourseCount ?? 0,
      electivePassedCourseCount: r.electivePassedCourseCount ?? 0,
      requiredPassedCredits: r.requiredPassedCredits ?? 0,
      electivePassedCredits: r.electivePassedCredits ?? 0,
      totalPassedCredits: r.totalPassedCredits ?? 0,
    });
    const withFilteredStats = (r: FilterResRowWithGrad): FilterResRowWithGrad => {
      const fc = filterCoursesForSnapshot(r.courses);
      const fa = filterAwardsForSnapshot(r.awards);
      const cs = evalCourseStats(fc);
      const awardCreditsMode2 = evalAwardCreditsMode2(fa);
      const totalPassedCredits =
        graduationCreditMode === "mode2" ? cs.totalPassedCredits + awardCreditsMode2 : cs.totalPassedCredits;
      return {
        ...r,
        courses: fc,
        courseCount: fc.length,
        awardCount: fa.length,
        ...cs,
        totalPassedCredits,
      };
    };

    let rows: FilterResRow[] = [];
    let filteredOutRows: FilterResRow[] = [];

    if (normalizedGraduationProjectKeys.length > 0) {
      const graduatedMatch = { graduationProjectKeys: { $in: normalizedGraduationProjectKeys } };
      const faceted = await db
        .collection<StudentDoc>(COL.students)
        .aggregate<{
          kept: FilterResRowWithGrad[];
          excluded: FilterResRowWithGrad[];
        }>([
          ...projectedPipeline,
          {
            $facet: {
              kept: [{ $match: { graduationProjectKeys: { $not: { $in: normalizedGraduationProjectKeys } } } }],
              excluded: [{ $match: graduatedMatch }],
            },
          },
        ])
        .toArray();
      const one = faceted[0];
      rows = (one?.kept ?? [])
        .map(withFilteredStats)
        .filter((r) => passesThresholds(r))
        .map(stripGrad);
      filteredOutRows = (one?.excluded ?? [])
        .map(withFilteredStats)
        .filter((r) => passesThresholds(r))
        .map(stripGrad);
    } else {
      const rawRows = await db
        .collection<StudentDoc>(COL.students)
        .aggregate<FilterResRowWithGrad>(projectedPipeline)
        .toArray();
      rows = rawRows.map(withFilteredStats).filter((r) => passesThresholds(r)).map(stripGrad);
    }

    const coursesMatchByLabel =
      graduationCreditMode === "mode2"
        ? "mode2_required_each_pass_elective_credits_in_total_only"
        : useElectiveNOfMInQuery
          ? "required_each_and_elective_pool_at_least_n_of_m_any_semester"
          : effectiveCanonForLegacy.length
            ? "canonical_course_name_pass_any_semester"
            : "courseCode_pass_any_semester";

    const coursesModeAudit =
      graduationCreditMode === "mode2"
        ? "MODE2_REQUIRED_ALL_PASS_COMBINED_CREDITS"
        : useElectiveNOfMInQuery
          ? "REQUIRED_AND_AT_LEAST_N_OF_ELECTIVE_POOL"
          : "AND";

    await writeAuditLog(db, req, {
      action: "students.filter.run",
      resource: COL.students,
      summary: `结业条件快捷筛选，命中 ${rows.length} 人`,
      detail: {
        graduationCreditMode,
        mode2CombinedCreditsMin: graduationCreditMode === "mode2" ? mode2CombinedCreditsMin : null,
        coursesMode: coursesModeAudit,
        coursesMatchBy: coursesMatchByLabel,
        competitionsMode: competitionAnyRecord
          ? "any_award_record"
          : requiredCompetitionNames.length > 0
            ? "OR_required_competition_names"
            : "no_required_competition_match",
        courseAndCompetitionCombine: courseBlock && awardBlock ? "AND" : "N/A",
        graduationExclusionMode: normalizedGraduationProjectKeys.length
          ? "exclude_students_in_selected_graduation_projects"
          : "disabled",
        courseCanonicalNames: normalizedCanonicalNames,
        selectedCourses: dedupSelectedCourses,
        courseThresholdLogic,
        requiredCourseCountMin: requiredCountMinSafe,
        electiveCourseCountMin: electiveCountMinSafe,
        requiredCreditsMin: reqCreditsSafe,
        electiveCreditsMin: eleCreditsSafe,
        electiveSpecificCreditsMin: electiveSpecificCreditsSafe,
        totalCreditsMin,
        courseCodes: normalizedCourseCodes,
        competitionOptions: competitionAnyRecord ? normalizedCompetitions : requiredCompetitionNames,
        competitionRequiredNames: requiredCompetitionNames,
        competitionElectiveNames: electiveCompetitionNames,
        selectedCompetitions: dedupCompetitions,
        competitionAnyRecordBonusCredits: anyRecordBonusCreditsSafe,
        competitionElectiveCreditsEach: electiveCompCreditsEachSafe,
        competitionAnyRecord,
        graduationProjectKeys: normalizedGraduationProjectKeys,
        filterTitle,
        filterYear,
        programKind,
        competitionCutoffYmd: competitionCutoffYmd ?? null,
        courseSemesterMax: courseSemesterMaxRaw || null,
        passingScoreMin,
        allowedSemesterCount: allowedSemesters?.length ?? 0,
        resultCount: rows.length,
        excludedByGraduationCount: filteredOutRows.length,
        microMajorZcYear: microMajorZcYearForMatch,
        microMajorName: microMajorNameForMatch,
      },
    });

    try {
      await recordStudentFilterHistory(db, {
        courseCanonicalNames: normalizedCanonicalNames,
        competitionNames: normalizedCompetitions,
        courseCodes: normalizedCourseCodes,
        graduationProjectKeys: normalizedGraduationProjectKeys,
        filterTitle,
        filterYear,
        programKind,
        extended: {
          graduationCreditMode,
          selectedCourses: dedupSelectedCourses,
          selectedCompetitions: dedupCompetitions,
          courseThresholdLogic,
          requiredCourseCountMin: requiredCountMinSafe,
          electiveCourseCountMin: electiveCountMinSafe,
          requiredCreditsMin: reqCreditsSafe,
          electiveCreditsMin: eleCreditsSafe,
          electiveSpecificCreditsMin: electiveSpecificCreditsSafe,
          totalCreditsMin,
          mode2CombinedCreditsMin: graduationCreditMode === "mode2" ? mode2CombinedCreditsMin : undefined,
          competitionAnyRecordBonusCredits: anyRecordBonusCreditsSafe,
          competitionElectiveCreditsEach: electiveCompCreditsEachSafe,
          competitionAnyRecord,
          competitionCutoffYmd: competitionCutoffYmd ?? "",
          courseSemesterMax: courseSemesterMaxRaw,
          passingScoreMin,
          microMajorZcYear: microMajorZcYearForMatch ?? "",
          microMajorName: microMajorNameForMatch ?? "",
        },
      });
    } catch (histErr) {
      console.error(
        "[students/filter] filter history upsert failed:",
        histErr instanceof Error ? histErr.message : histErr,
      );
    }

    res.json({
      ok: true,
      total: rows.length,
      matchLogic: {
        graduationCreditMode,
        coursesMode: coursesModeAudit,
        coursesMatchBy: coursesMatchByLabel.replace("_pass_any_semester", "_regex_any_semester"),
        competitionsMode: competitionAnyRecord
          ? "any_award_record"
          : requiredCompetitionNames.length > 0
            ? "OR_required_competition_names"
            : "no_required_competition_match",
        courseAndCompetitionCombine: courseBlock && awardBlock ? "AND" : "single_dimension_only",
        graduationExclusionMode: normalizedGraduationProjectKeys.length
          ? "exclude_students_in_selected_graduation_projects"
          : "disabled",
        ...(graduationCreditMode === "mode2"
          ? { mode2CombinedCreditsMin }
          : useElectiveNOfMInQuery
            ? {
                electiveAmongPool: {
                  atLeast: electiveCountMinSafe,
                  poolSize: selectedElectiveCanon.length,
                },
              }
            : {}),
      },
      applied: {
        graduationCreditMode,
        courseCanonicalNames: normalizedCanonicalNames,
        courseCodes: normalizedCourseCodes,
        selectedCourses: dedupSelectedCourses,
        selectedCompetitions: dedupCompetitions,
        competitionNames: normalizedCompetitions,
        competitionAnyRecordBonusCredits: anyRecordBonusCreditsSafe,
        competitionElectiveCreditsEach: electiveCompCreditsEachSafe,
        graduationProjectKeys: normalizedGraduationProjectKeys,
        filterTitle,
        filterYear,
        programKind,
        microMajorZcYear: microMajorZcYearForMatch,
        microMajorName: microMajorNameForMatch,
        courseThresholdLogic,
        requiredCourseCountMin: requiredCountMinSafe,
        electiveCourseCountMin: electiveCountMinSafe,
        requiredCreditsMin: reqCreditsSafe,
        electiveCreditsMin: eleCreditsSafe,
        electiveSpecificCreditsMin: electiveSpecificCreditsSafe,
        totalCreditsMin,
        competitionAnyRecord,
        competitionCutoffYmd: competitionCutoffYmd ?? null,
        courseSemesterMax: courseSemesterMaxRaw || null,
        passingScoreMin,
      },
      filteredOutByGraduation: filteredOutRows,
      filteredOutCount: filteredOutRows.length,
      students: rows,
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});
