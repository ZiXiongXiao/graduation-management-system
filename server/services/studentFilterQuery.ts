import type { Document } from "mongodb";

/** 与导入 isPassing 一致的文字及格；数值分与阈值比较 */
export function mongoCourseNumericPassCond(passingScoreMin: number): Document {
  return {
    $or: [
      {
        $regexMatch: {
          input: { $ifNull: ["$$c.gradeRaw", ""] },
          regex: "通过|合格|及格",
        },
      },
      {
        $and: [{ $ne: ["$$c.gradeScore", null] }, { $gte: ["$$c.gradeScore", passingScoreMin] }],
      },
    ],
  };
}

function mongoSemesterInAllowed(allowedSemesters: string[]): Document {
  return { $in: ["$$c.semester", allowedSemesters] };
}

export function coursePassingCountExprByCanonicalRegex(
  regexPattern: string,
  passingScoreMin: number,
  allowedSemesters: string[] | null,
): Document {
  const parts: Document[] = [
    {
      $regexMatch: {
        input: { $ifNull: ["$$c.courseName", ""] },
        regex: regexPattern,
      },
    },
    mongoCourseNumericPassCond(passingScoreMin),
  ];
  if (allowedSemesters && allowedSemesters.length > 0) {
    parts.push(mongoSemesterInAllowed(allowedSemesters));
  }
  return {
    $size: {
      $filter: {
        input: { $ifNull: ["$courses", []] },
        as: "c",
        cond: { $and: parts },
      },
    },
  };
}

export function coursePassingCountExprByCode(
  courseCode: string,
  passingScoreMin: number,
  allowedSemesters: string[] | null,
): Document {
  const parts: Document[] = [{ $eq: ["$$c.courseCode", courseCode] }, mongoCourseNumericPassCond(passingScoreMin)];
  if (allowedSemesters && allowedSemesters.length > 0) {
    parts.push(mongoSemesterInAllowed(allowedSemesters));
  }
  return {
    $size: {
      $filter: {
        input: { $ifNull: ["$courses", []] },
        as: "c",
        cond: { $and: parts },
      },
    },
  };
}

/** 竞赛时间在截止日期及之前（含）：非 YYYY-MM-DD 前缀的文本视为无法比较，不因此剔除 */
export function mongoAwardOnOrBeforeCutoff(cutoffYmd: string): Document {
  return {
    $or: [
      {
        $not: [
          {
            $regexMatch: {
              input: { $ifNull: ["$$a.competitionTime", ""] },
              regex: "^\\d{4}-\\d{2}-\\d{2}",
            },
          },
        ],
      },
      {
        $lte: [{ $substrCP: [{ $ifNull: ["$$a.competitionTime", ""] }, 0, 10] }, cutoffYmd],
      },
    ],
  };
}

export function awardNamedMatchCountExpr(competitionName: string, cutoffYmd: string | null): Document {
  const parts: Document[] = [{ $eq: ["$$a.competitionName", competitionName] }];
  if (cutoffYmd) parts.push(mongoAwardOnOrBeforeCutoff(cutoffYmd));
  return {
    $size: {
      $filter: {
        input: { $ifNull: ["$awards", []] },
        as: "a",
        cond: { $and: parts },
      },
    },
  };
}

export function awardAnyRecordCountExpr(cutoffYmd: string | null): Document {
  const cond: Document = cutoffYmd
    ? mongoAwardOnOrBeforeCutoff(cutoffYmd)
    : { $eq: [1, 1] };
  return {
    $size: {
      $filter: {
        input: { $ifNull: ["$awards", []] },
        as: "a",
        cond,
      },
    },
  };
}
