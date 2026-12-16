/** 业务集合名：导入 API 稳定后尽量不改名 */
export const COL = {
  users: "users",
  students: "students",
  courseOfferings: "course_offerings",
  importBatches: "import_batches",
  graduationRuleSets: "graduation_rule_sets",
  graduationEvalSnapshots: "graduation_eval_snapshots",
  auditLogs: "audit_logs",
  /** 结业筛选条件历史（同一条件 upsert，按最近使用排序） */
  studentFilterHistory: "student_filter_history",
} as const;
