import { Router } from "express";
import { getDb } from "../config/db.js";
import { COL } from "../config/collections.js";
import type { GraduationEvalSnapshotDoc, GraduationRuleSetDoc } from "../types/graduation.js";
import { recomputeGraduationSnapshots } from "../services/graduationSnapshot.js";
import { writeAuditLog } from "../services/auditLog.js";
import type { CourseMatchMode } from "../types/graduation.js";

export const v1GraduationRouter = Router();

/** 内置示例：5G 产业教育项目（课名子串 + 大唐杯/光通信 OR） */
export const RULE_ID_5G_TECH = "proj_5g_tech_industry";

function default5GRuleBody(): Omit<GraduationRuleSetDoc, "createdAt" | "updatedAt"> {
  return {
    _id: RULE_ID_5G_TECH,
    name: "《5G技术应用》产业教育项目",
    description:
      "修读 4 门指定课程（任意学期成绩通过）；在大唐杯或光通信产品赛中至少一项有获奖记录。奖项级别可在规则中 tightening（awardTextAnySubstrings）。",
    requiredCourseNameSubstrings: [
      "5G工程标准及应用",
      "5G网络工程基础实践",
      "5G产业工程综合实训",
      "5G承载网工程实践",
    ],
    competitionNameOrContains: ["大唐杯", "光通信产品赛"],
    awardTextAnySubstrings: [],
    courseMatchMode: "ALL",
  };
}

/** GET /api/v1/graduation/rules */
v1GraduationRouter.get("/graduation/rules", async (_req, res) => {
  try {
    const rows = await getDb()
      .collection<GraduationRuleSetDoc>(COL.graduationRuleSets)
      .find({})
      .sort({ updatedAt: -1 })
      .toArray();
    res.json({ ok: true, rules: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** POST /api/v1/graduation/rules — 创建或覆盖规则 */
v1GraduationRouter.post("/graduation/rules", async (req, res) => {
  try {
    const db = getDb();
    const id = String(req.body?._id ?? req.body?.id ?? "").trim();
    if (!id) {
      res.status(400).json({ ok: false, error: "body._id 或 body.id 必填" });
      return;
    }
    const name = String(req.body?.name ?? "").trim();
    if (!name) {
      res.status(400).json({ ok: false, error: "name 必填" });
      return;
    }
    const requiredCourseNameSubstrings = Array.isArray(req.body?.requiredCourseNameSubstrings)
      ? req.body.requiredCourseNameSubstrings.map((x: unknown) => String(x).trim()).filter(Boolean)
      : [];
    const competitionNameOrContains = Array.isArray(req.body?.competitionNameOrContains)
      ? req.body.competitionNameOrContains.map((x: unknown) => String(x).trim()).filter(Boolean)
      : [];
    const awardTextAnySubstrings = Array.isArray(req.body?.awardTextAnySubstrings)
      ? req.body.awardTextAnySubstrings.map((x: unknown) => String(x).trim()).filter(Boolean)
      : [];
    if (!requiredCourseNameSubstrings.length) {
      res.status(400).json({ ok: false, error: "requiredCourseNameSubstrings 至少一项" });
      return;
    }
    if (!competitionNameOrContains.length) {
      res.status(400).json({ ok: false, error: "competitionNameOrContains 至少一项" });
      return;
    }
    const now = new Date();
    const prev = await db.collection<GraduationRuleSetDoc>(COL.graduationRuleSets).findOne({ _id: id });
    const courseMatchMode: CourseMatchMode =
      req.body?.courseMatchMode === "ANY" || req.body?.courseMatchMode === "ALL"
        ? req.body.courseMatchMode
        : prev?.courseMatchMode === "ANY" || prev?.courseMatchMode === "ALL"
          ? prev.courseMatchMode
          : "ALL";
    const doc: GraduationRuleSetDoc = {
      _id: id,
      name,
      description: req.body?.description ? String(req.body.description) : undefined,
      courseMatchMode,
      requiredCourseNameSubstrings,
      competitionNameOrContains,
      awardTextAnySubstrings,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
    };
    await db.collection<GraduationRuleSetDoc>(COL.graduationRuleSets).replaceOne({ _id: id }, doc, { upsert: true });
    await writeAuditLog(db, req, {
      action: "graduation.rule.upsert",
      resource: COL.graduationRuleSets,
      resourceId: id,
      summary: `${prev ? "更新" : "创建"}结业规则 ${id}`,
      detail: {
        name: doc.name,
        courseMatchMode: doc.courseMatchMode,
        requiredCourseNameSubstrings: doc.requiredCourseNameSubstrings,
        competitionNameOrContains: doc.competitionNameOrContains,
        awardTextAnySubstrings: doc.awardTextAnySubstrings,
        previousExists: Boolean(prev),
      },
    });
    res.json({ ok: true, rule: doc });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** POST /api/v1/graduation/rules/seed-5g — 写入内置 5G 规则（幂等 upsert） */
v1GraduationRouter.post("/graduation/rules/seed-5g", async (req, res) => {
  try {
    const db = getDb();
    const now = new Date();
    const prev = await db.collection<GraduationRuleSetDoc>(COL.graduationRuleSets).findOne({ _id: RULE_ID_5G_TECH });
    const doc: GraduationRuleSetDoc = { ...default5GRuleBody(), createdAt: prev?.createdAt ?? now, updatedAt: now };
    await db.collection<GraduationRuleSetDoc>(COL.graduationRuleSets).replaceOne({ _id: doc._id }, doc, { upsert: true });
    await writeAuditLog(db, req, {
      action: "graduation.rule.seed_5g",
      resource: COL.graduationRuleSets,
      resourceId: doc._id,
      summary: "幂等写入内置 5G 产业结业规则",
      detail: { ruleId: doc._id, previousExists: Boolean(prev) },
    });
    res.json({ ok: true, rule: doc });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** POST /api/v1/graduation/recompute body: { ruleSetId } */
v1GraduationRouter.post("/graduation/recompute", async (req, res) => {
  try {
    const db = getDb();
    const ruleSetId = String(req.body?.ruleSetId ?? "").trim();
    if (!ruleSetId) {
      res.status(400).json({ ok: false, error: "ruleSetId 必填" });
      return;
    }
    const stats = await recomputeGraduationSnapshots(db, ruleSetId);
    await writeAuditLog(db, req, {
      action: "graduation.snapshot.recompute",
      resource: COL.graduationEvalSnapshots,
      resourceId: ruleSetId,
      summary: `结业快照全量重算 ruleSetId=${ruleSetId}`,
      detail: { ...stats },
    });
    res.json({ ok: true, stats });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/** GET /api/v1/graduation/snapshots?ruleSetId=&eligibleOnly=1&limit= */
v1GraduationRouter.get("/graduation/snapshots", async (req, res) => {
  try {
    const ruleSetId = String(req.query.ruleSetId ?? "").trim();
    if (!ruleSetId) {
      res.status(400).json({ ok: false, error: "ruleSetId 必填" });
      return;
    }
    const eligibleOnly = String(req.query.eligibleOnly ?? "") === "1" || String(req.query.eligibleOnly) === "true";
    const limit = Math.min(5000, Math.max(1, Number(req.query.limit) || 500));
    const filter: Record<string, unknown> = { ruleSetId };
    if (eligibleOnly) filter.eligible = true;
    const rows = await getDb()
      .collection<GraduationEvalSnapshotDoc & { studentId: string }>(COL.graduationEvalSnapshots)
      .aggregate([
        { $match: filter },
        { $sort: { studentId: 1 } },
        { $limit: limit },
        {
          $lookup: {
            from: COL.students,
            localField: "studentId",
            foreignField: "_id",
            as: "stu",
          },
        },
        {
          $project: {
            ruleSetId: 1,
            studentId: 1,
            eligible: 1,
            missingCourseSubstrings: 1,
            competitionSatisfied: 1,
            awardTextSatisfied: 1,
            computedAt: 1,
            name: { $arrayElemAt: ["$stu.name", 0] },
            majorClass: { $arrayElemAt: ["$stu.majorClass", 0] },
          },
        },
      ])
      .toArray();
    const total = await getDb()
      .collection(COL.graduationEvalSnapshots)
      .countDocuments({ ruleSetId });
    const eligibleTotal = await getDb()
      .collection(COL.graduationEvalSnapshots)
      .countDocuments({ ruleSetId, eligible: true });
    res.json({ ok: true, total, eligibleTotal, snapshots: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});
