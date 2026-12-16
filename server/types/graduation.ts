/**
 * 课程子串匹配模式：ALL=所列课名子串均需有通过记录；ANY=至少命中其中一门即可。
 * 竞赛侧始终为 competitionNameOrContains 的 OR（任一竞赛名包含即进入奖项门槛判定）。
 */
export type CourseMatchMode = "ALL" | "ANY";

/**
 * 结业规则版本（写模型）：按课名子串 + 竞赛名称子串（OR）判定，课程任意学期通过即可。
 */
export type GraduationRuleSetDoc = {
  _id: string;
  name: string;
  description?: string;
  /** 默认 ALL（如 5G 四课全修）；ANY 表示勾选的多门课在规则中等价于「修过其中一门即可」 */
  courseMatchMode?: CourseMatchMode;
  /** 每门课：courseName 含该子串即视为同一门课（跨学期） */
  requiredCourseNameSubstrings: string[];
  /** 满足任一竞赛名称子串即可（OR） */
  competitionNameOrContains: string[];
  /**
   * 若非空：在命中竞赛的前提下，认定级别/奖项/类型合并文本中须至少命中其一子串（如 省、部、国）。
   * 空数组表示不额外限制奖项文字。
   */
  awardTextAnySubstrings?: string[];
  createdAt: Date;
  updatedAt: Date;
};

export type GraduationEvalSnapshotDoc = {
  ruleSetId: string;
  studentId: string;
  eligible: boolean;
  missingCourseSubstrings: string[];
  competitionSatisfied: boolean;
  awardTextSatisfied: boolean;
  computedAt: Date;
};
