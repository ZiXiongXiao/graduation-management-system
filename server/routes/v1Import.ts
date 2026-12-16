import { randomBytes } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { getDb } from "../config/db.js";
import { COL } from "../config/collections.js";
import type { ImportDocumentType } from "../types/domain.js";
import { ImportDocumentTypes } from "../types/domain.js";
import {
  importCompetitionWorkbook,
} from "../services/competitionImport.js";
import {
  importCourseGradebookSingle,
  importCourseWorkbookMulti,
  logImportBatch,
} from "../services/courseGradebookImport.js";
import {
  GraduationImportModes,
  importGraduatedStudentsWorkbook,
} from "../services/graduatedStudentsImport.js";
import { importMicroMajorRosterWorkbook } from "../services/microMajorRosterImport.js";
import { writeAuditLog } from "../services/auditLog.js";
import { repairMisdecodedUtf8Filename } from "../lib/filenameUtf8.js";
import { requireActiveUser } from "../lib/auth.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 80 * 1024 * 1024 },
});

const maxFilesPerRequest = 40;

export const v1ImportRouter = Router();

v1ImportRouter.get("/import/document-types", (_req, res) => {
  res.json({
    documentTypes: [
      {
        value: ImportDocumentTypes.COURSE_GRADEBOOK_SINGLE,
        label: "单门课程成绩表（拆分后的单 xlsx）",
        requiresSemester: true,
      },
      {
        value: ImportDocumentTypes.COURSE_WORKBOOK_MULTI,
        label: "按课程分类成绩总册（多 Sheet）",
        requiresSemester: true,
      },
      {
        value: ImportDocumentTypes.COMPETITION_AWARDS_SCHOOL_WIDE,
        label: "全校竞赛获奖大表",
        requiresSemester: false,
      },
      {
        value: ImportDocumentTypes.GRADUATED_STUDENTS_PROJECT_LIST,
        label: "往届已结业学生名单",
        requiresSemester: false,
      },
      {
        value: ImportDocumentTypes.MICRO_MAJOR_ROSTER_EXPORT,
        label: "数院微专业名单（学籍导出 xlsx）",
        requiresSemester: false,
      },
    ],
  });
});

/**
 * POST /api/v1/import/xlsx
 * multipart: file, documentType, semester?, importBatch?, sheetName?
 * 稳定契约：字段名与 documentType 枚举值保持不变。
 */
v1ImportRouter.post(
  "/import/xlsx",
  upload.single("file"),
  async (req, res) => {
    try {
      const db = getDb();
      const actor = await requireActiveUser(db, req);
      if (!actor) {
        res.status(401).json({ ok: false, error: "请先登录并通过审批" });
        return;
      }
      if (!req.file?.buffer) {
        res.status(400).json({ ok: false, error: "缺少 file 字段（multipart 上传 xlsx）" });
        return;
      }
      const documentType = String(req.body.documentType ?? "").trim();
      const allowed = Object.values(ImportDocumentTypes) as string[];
      if (!allowed.includes(documentType)) {
        res.status(400).json({
          ok: false,
          error: `documentType 无效，应为之一：${allowed.join(", ")}`,
        });
        return;
      }
      const semester = String(req.body.semester ?? "").trim();
      if (
        documentType !== ImportDocumentTypes.COMPETITION_AWARDS_SCHOOL_WIDE &&
        documentType !== ImportDocumentTypes.GRADUATED_STUDENTS_PROJECT_LIST &&
        documentType !== ImportDocumentTypes.MICRO_MAJOR_ROSTER_EXPORT &&
        !semester
      ) {
        res.status(400).json({ ok: false, error: "课程类导入必须提供 semester（如 2024秋季）" });
        return;
      }
      const importBatch =
        String(req.body.importBatch ?? "").trim() ||
        `imp_${randomBytes(6).toString("hex")}`;
      const filename = repairMisdecodedUtf8Filename(req.file.originalname);

      if (documentType === ImportDocumentTypes.COURSE_WORKBOOK_MULTI) {
        const stats = await importCourseWorkbookMulti(
          db,
          req.file.buffer,
          semester,
          importBatch,
          filename,
        );
        await logImportBatch(db, {
          batchId: importBatch,
          documentType: documentType as ImportDocumentType,
          semester,
          filename,
          stats: { ...stats },
        });
        await writeAuditLog(db, req, {
          action: "import.xlsx.success",
          resource: COL.importBatches,
          resourceId: importBatch,
          summary: `导入成绩总册 ${filename}`,
          detail: { documentType, semester, filename, rows: stats.rows, sheets: stats.sheets },
        });
        res.json({ ok: true, importBatch, documentType, semester, stats });
        return;
      }

      if (documentType === ImportDocumentTypes.COURSE_GRADEBOOK_SINGLE) {
        const sheetName = req.body.sheetName
          ? String(req.body.sheetName).trim()
          : undefined;
        const fileStem = req.body.fileStem
          ? String(req.body.fileStem).trim()
          : filename.replace(/\.xlsx$/i, "");
        const stats = await importCourseGradebookSingle(
          db,
          req.file.buffer,
          semester,
          importBatch,
          { sheetName, fileStem },
          filename,
        );
        await logImportBatch(db, {
          batchId: importBatch,
          documentType: documentType as ImportDocumentType,
          semester,
          filename,
          stats: { ...stats },
        });
        await writeAuditLog(db, req, {
          action: "import.xlsx.success",
          resource: COL.importBatches,
          resourceId: importBatch,
          summary: `导入单门课程表 ${filename}`,
          detail: { documentType, semester, filename, rows: stats.rows },
        });
        res.json({ ok: true, importBatch, documentType, semester, stats });
        return;
      }

      if (documentType === ImportDocumentTypes.COMPETITION_AWARDS_SCHOOL_WIDE) {
        const stats = await importCompetitionWorkbook(db, req.file.buffer, importBatch);
        await logImportBatch(db, {
          batchId: importBatch,
          documentType: documentType as ImportDocumentType,
          filename,
          stats: { ...stats },
        });
        await writeAuditLog(db, req, {
          action: "import.xlsx.success",
          resource: COL.importBatches,
          resourceId: importBatch,
          summary: `导入竞赛大表 ${filename}`,
          detail: {
            documentType,
            filename,
            rows: stats.rows,
            awardsWritten: stats.awardsWritten,
            parseErrorRows: stats.parseErrorRows,
          },
        });
        res.json({ ok: true, importBatch, documentType, stats });
        return;
      }

      if (documentType === ImportDocumentTypes.GRADUATED_STUDENTS_PROJECT_LIST) {
        const graduationYear = String(req.body.graduationYear ?? "").trim();
        if (!graduationYear) {
          res.status(400).json({ ok: false, error: "请提供 graduationYear（如 2023-24）" });
          return;
        }
        if (graduationYear.length > 32) {
          res.status(400).json({ ok: false, error: "graduationYear 过长" });
          return;
        }
        if (!/^(\d{4}-\d{2}|\d{4}-\d{4})$/.test(graduationYear)) {
          res.status(400).json({
            ok: false,
            error: "结业届别格式应为 2023-24 或 2023-2024（四位-两位或四位-四位数字）",
          });
          return;
        }
        const modeRaw = String(req.body.graduationImportMode ?? GraduationImportModes.SINGLE_PROJECT).trim();
        const mode =
          modeRaw === GraduationImportModes.MULTI_SHEET_PROJECTS
            ? GraduationImportModes.MULTI_SHEET_PROJECTS
            : GraduationImportModes.SINGLE_PROJECT;
        const graduationProjectName = String(req.body.graduationProjectName ?? "").trim();
        if (mode === GraduationImportModes.SINGLE_PROJECT && !graduationProjectName) {
          res.status(400).json({ ok: false, error: "单项目导入时 graduationProjectName 必填" });
          return;
        }
        const stats = await importGraduatedStudentsWorkbook(db, req.file.buffer, {
          batch: importBatch,
          projectYear: graduationYear,
          mode,
          projectName: graduationProjectName,
          sourceFile: filename,
        });
        await logImportBatch(db, {
          batchId: importBatch,
          documentType: documentType as ImportDocumentType,
          filename,
          stats: { ...stats, graduationYear, graduationImportMode: mode, graduationProjectName },
        });
        await writeAuditLog(db, req, {
          action: "import.xlsx.success",
          resource: COL.importBatches,
          resourceId: importBatch,
          summary: `导入往届结业名单 ${filename}`,
          detail: {
            documentType,
            filename,
            graduationYear,
            graduationImportMode: mode,
            graduationProjectName: graduationProjectName || null,
            rows: stats.rows,
            sheets: stats.sheets,
            uniqueStudents: stats.uniqueStudents,
          },
        });
        res.json({
          ok: true,
          importBatch,
          documentType,
          graduationYear,
          graduationImportMode: mode,
          graduationProjectName: graduationProjectName || null,
          stats,
        });
        return;
      }

      if (documentType === ImportDocumentTypes.MICRO_MAJOR_ROSTER_EXPORT) {
        const stats = await importMicroMajorRosterWorkbook(db, req.file.buffer, {
          batch: importBatch,
          sourceFile: filename,
        });
        await logImportBatch(db, {
          batchId: importBatch,
          documentType: documentType as ImportDocumentType,
          filename,
          stats: { ...stats },
        });
        await writeAuditLog(db, req, {
          action: "import.xlsx.success",
          resource: COL.importBatches,
          resourceId: importBatch,
          summary: `导入微专业名单 ${filename}`,
          detail: {
            documentType,
            filename,
            rows: stats.rows,
            sheets: stats.sheets,
            uniqueStudents: stats.uniqueStudents,
          },
        });
        res.json({ ok: true, importBatch, documentType, stats });
        return;
      }

      res.status(400).json({ ok: false, error: "未处理的 documentType" });
    } catch (e) {
      res.status(500).json({
        ok: false,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  },
);

v1ImportRouter.get("/stats/summary", async (_req, res) => {
  try {
    const db = getDb();
    const [
      studentCount,
      offeringCount,
      batchCount,
      bySemester,
      microMajorStudentCount,
      microMajorBreakdown,
    ] = await Promise.all([
      db.collection(COL.students).estimatedDocumentCount(),
      db.collection(COL.courseOfferings).estimatedDocumentCount(),
      db.collection(COL.importBatches).estimatedDocumentCount(),
      db
        .collection(COL.students)
        .aggregate<{ _id: string; students: number }>([
          { $unwind: "$courses" },
          { $group: { _id: "$courses.semester", students: { $addToSet: "$_id" } } },
          { $project: { _id: 1, students: { $size: "$students" } } },
          { $sort: { _id: 1 } },
        ])
        .toArray(),
      db.collection(COL.students).countDocuments({ microMajors: { $exists: true, $ne: [] } }),
      db
        .collection(COL.students)
        .aggregate<{
          microMajorName: string;
          microClassName: string;
          zcYear: string;
          schoolRollCode: string;
          studentCount: number;
        }>([
          { $match: { microMajors: { $exists: true, $ne: [] } } },
          { $unwind: "$microMajors" },
          {
            $group: {
              _id: {
                microMajorName: "$microMajors.microMajorName",
                microClassName: "$microMajors.microClassName",
                zcYear: "$microMajors.zcYear",
                schoolRollCode: "$microMajors.schoolRollCode",
              },
              students: { $addToSet: "$_id" },
            },
          },
          {
            $project: {
              _id: 0,
              microMajorName: "$_id.microMajorName",
              microClassName: "$_id.microClassName",
              zcYear: "$_id.zcYear",
              schoolRollCode: "$_id.schoolRollCode",
              studentCount: { $size: "$students" },
            },
          },
          { $sort: { zcYear: -1, microMajorName: 1, microClassName: 1, schoolRollCode: 1 } },
        ])
        .toArray(),
    ]);
    res.json({
      ok: true,
      studentCount,
      courseOfferingCount: offeringCount,
      importBatchCount: batchCount,
      studentsWithEnrollmentBySemester: bySemester,
      microMajorStudentCount,
      microMajorBreakdown,
    });
  } catch (e) {
    res.status(500).json({
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    });
  }
});
