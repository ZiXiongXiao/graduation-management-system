import type { Document } from "mongodb";

export type OfferingKey = { semester: string; courseCode: string };

/**
 * 与导入时 isPassing 一致：成绩数值 ≥60，或原始成绩含 通过/合格/及格。
 * 聚合里用 $or 复刻 domain 上 `passing` 的语义（passing 字段亦来自同一逻辑）。
 */
export function buildStudentFilterExprParts(
  offerings: OfferingKey[],
  competitionNames: string[],
): Document[] {
  const parts: Document[] = [];
  for (const o of offerings) {
    parts.push({
      $gt: [
        {
          $size: {
            $filter: {
              input: { $ifNull: ["$courses", []] },
              as: "c",
              cond: {
                $and: [
                  { $eq: ["$$c.semester", o.semester] },
                  { $eq: ["$$c.courseCode", o.courseCode] },
                  {
                    $or: [
                      { $eq: ["$$c.passing", true] },
                      {
                        $and: [
                          { $ne: ["$$c.gradeScore", null] },
                          { $gte: ["$$c.gradeScore", 60] },
                        ],
                      },
                      {
                        $regexMatch: {
                          input: { $ifNull: ["$$c.gradeRaw", ""] },
                          regex: "通过|合格|及格",
                        },
                      },
                    ],
                  },
                ],
              },
            },
          },
        },
        0,
      ],
    });
  }
  for (const name of competitionNames) {
    parts.push({
      $gt: [
        {
          $size: {
            $filter: {
              input: { $ifNull: ["$awards", []] },
              as: "a",
              cond: { $eq: ["$$a.competitionName", name] },
            },
          },
        },
        0,
      ],
    });
  }
  return parts;
}
