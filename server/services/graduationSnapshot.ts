import type { Db } from "mongodb";
import { COL } from "../config/collections.js";
import type { GraduationEvalSnapshotDoc, GraduationRuleSetDoc } from "../types/graduation.js";
import type { StudentAward, StudentDoc } from "../types/domain.js";
import { normalizeDisplayCourseName } from "../lib/courseGradebookParse.js";

function norm(s: string): string {
  return String(s ?? "")
    .trim()
    .replace(/\s+/g, "");
}

function courseNameMatchesSubstring(courseName: string, sub: string): boolean {
  const stored = normalizeDisplayCourseName(courseName);
  const needle = normalizeDisplayCourseName(sub);
  return norm(stored).includes(norm(needle));
}

function awardMatchesCompetitionOr(a: StudentAward, orContains: string[]): boolean {
  const n = norm(a.competitionName);
  return orContains.some((frag) => n.includes(norm(frag)));
}

function awardTextBucket(a: StudentAward): string {
  return norm(
    [a.recognizedLevel, a.awardLevel, a.awardType, a.competitionName].filter(Boolean).join(" "),
  );
}

function awardMatchesTextGate(a: StudentAward, anySubs: string[] | undefined): boolean {
  if (!anySubs?.length) return true;
  const bucket = awardTextBucket(a);
  return anySubs.some((frag) => bucket.includes(norm(frag)));
}

export function evaluateStudentAgainstRule(
  student: StudentDoc,
  rule: GraduationRuleSetDoc,
): Omit<GraduationEvalSnapshotDoc, "computedAt"> {
  const courses = student.courses ?? [];
  const awards = student.awards ?? [];

  const subs = rule.requiredCourseNameSubstrings.map((s) => String(s).trim()).filter(Boolean);
  const courseMode = rule.courseMatchMode === "ANY" ? "ANY" : "ALL";
  const missingCourseSubstrings: string[] = [];

  if (courseMode === "ANY") {
    const anyOk = subs.some((sub) =>
      courses.some(
        (c) => c.passing && courseNameMatchesSubstring(String(c.courseName ?? ""), sub),
      ),
    );
    if (!anyOk) missingCourseSubstrings.push(...subs);
  } else {
    for (const sub of subs) {
      const ok = courses.some(
        (c) => c.passing && courseNameMatchesSubstring(String(c.courseName ?? ""), sub),
      );
      if (!ok) missingCourseSubstrings.push(sub);
    }
  }

  const orContains = rule.competitionNameOrContains.map((x) => String(x).trim()).filter(Boolean);
  const textGate = (rule.awardTextAnySubstrings ?? []).map((x) => String(x).trim()).filter(Boolean);

  let competitionSatisfied = false;
  let awardTextSatisfied = false;
  if (!orContains.length) {
    competitionSatisfied = true;
    awardTextSatisfied = true;
  } else {
    for (const a of awards) {
      if (!awardMatchesCompetitionOr(a, orContains)) continue;
      competitionSatisfied = true;
      if (awardMatchesTextGate(a, textGate)) {
        awardTextSatisfied = true;
        break;
      }
    }
    if (competitionSatisfied && !textGate.length) awardTextSatisfied = true;
  }

  const eligible =
    missingCourseSubstrings.length === 0 && competitionSatisfied && awardTextSatisfied;

  return {
    ruleSetId: rule._id,
    studentId: student._id,
    eligible,
    missingCourseSubstrings,
    competitionSatisfied,
    awardTextSatisfied,
  };
}

export type RecomputeStats = { ruleSetId: string; studentsScanned: number; snapshotsWritten: number };

export async function recomputeGraduationSnapshots(db: Db, ruleSetId: string): Promise<RecomputeStats> {
  const rule = await db.collection<GraduationRuleSetDoc>(COL.graduationRuleSets).findOne({ _id: ruleSetId });
  if (!rule) throw new Error(`未找到规则 ${ruleSetId}`);

  const now = new Date();
  const cursor = db.collection<StudentDoc>(COL.students).find({}, { projection: { courses: 1, awards: 1, _id: 1 } });

  await db.collection(COL.graduationEvalSnapshots).deleteMany({ ruleSetId });

  let studentsScanned = 0;
  const batch: GraduationEvalSnapshotDoc[] = [];
  const flush = async () => {
    if (!batch.length) return;
    await db.collection<GraduationEvalSnapshotDoc>(COL.graduationEvalSnapshots).insertMany(batch);
    batch.length = 0;
  };

  for await (const stu of cursor) {
    studentsScanned += 1;
    const partial = evaluateStudentAgainstRule(stu, rule);
    batch.push({ ...partial, computedAt: now });
    if (batch.length >= 500) await flush();
  }
  await flush();

  return { ruleSetId, studentsScanned, snapshotsWritten: studentsScanned };
}
