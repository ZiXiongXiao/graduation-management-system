import type { Db } from "mongodb";
import { COL } from "../config/collections.js";

export async function ensureIndexes(db: Db): Promise<void> {
  await db.collection(COL.users).createIndex({ role: 1, status: 1 });
  await db.collection(COL.students).createIndex({ updatedAt: -1 });
  await db.collection(COL.students).createIndex({ "courses.semester": 1, "courses.courseCode": 1 });
  await db.collection(COL.students).createIndex({ "awards.competitionName": 1 });
  await db.collection(COL.students).createIndex({ graduated: 1, "graduationProjectKeys": 1 });
  await db.collection(COL.courseOfferings).createIndex({ semester: 1, courseCode: 1 }, { unique: true });
  await db.collection(COL.importBatches).createIndex({ createdAt: -1 });
  await db.collection(COL.graduationRuleSets).createIndex({ updatedAt: -1 });
  await db
    .collection(COL.graduationEvalSnapshots)
    .createIndex({ ruleSetId: 1, studentId: 1 }, { unique: true });
  await db.collection(COL.graduationEvalSnapshots).createIndex({ ruleSetId: 1, eligible: 1 });
  await db.collection(COL.auditLogs).createIndex({ createdAt: -1 });
  await db.collection(COL.auditLogs).createIndex({ action: 1, createdAt: -1 });
  await db.collection(COL.studentFilterHistory).createIndex({ signature: 1 }, { unique: true });
  await db.collection(COL.studentFilterHistory).createIndex({ lastUsedAt: -1 });
}
