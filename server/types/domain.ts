/** 与 POST /api/v1/import/xlsx 的 documentType 一致 — 稳定枚举，勿改语义 */
export const ImportDocumentTypes = {
  COURSE_WORKBOOK_MULTI: "COURSE_WORKBOOK_MULTI",
  COURSE_GRADEBOOK_SINGLE: "COURSE_GRADEBOOK_SINGLE",
  COMPETITION_AWARDS_SCHOOL_WIDE: "COMPETITION_AWARDS_SCHOOL_WIDE",
  GRADUATED_STUDENTS_PROJECT_LIST: "GRADUATED_STUDENTS_PROJECT_LIST",
  /** 数院微专业学籍导出：列 XH、BJBM、ZCNF、xm、bjmc、zymc */
  MICRO_MAJOR_ROSTER_EXPORT: "MICRO_MAJOR_ROSTER_EXPORT",
} as const;

export type ImportDocumentType =
  (typeof ImportDocumentTypes)[keyof typeof ImportDocumentTypes];

export type CourseEnrollment = {
  courseCode: string;
  courseName: string;
  semester: string;
  credits: number;
  /** Excel「合班标志」整段文案；可与 microClassTag 并存 */
  combinedClassFlag?: string;
  gradeRaw: string | null;
  gradeScore: number | null;
  passing: boolean;
  microClassTag: string;
  majorClass: string;
  importBatch: string;
  source:
    | typeof ImportDocumentTypes.COURSE_WORKBOOK_MULTI
    | typeof ImportDocumentTypes.COURSE_GRADEBOOK_SINGLE;
  sourceSheet?: string;
  sourceFile?: string;
  importedAt: Date;
};

export type StudentAward = {
  competitionName: string;
  recognizedLevel: string | null;
  competitionTime: string | null;
  awardLevel: string | null;
  awardType: string | null;
  organizer: string | null;
  college: string | null;
  mentor: string | null;
  rawParticipantText: string;
  importBatch: string;
  source: typeof ImportDocumentTypes.COMPETITION_AWARDS_SCHOOL_WIDE;
  importedAt: Date;
};

/** 微专业名单导入写入 students.microMajors，语义对齐 courses[] 的批次与来源字段 */
export type MicroMajorEnrollment = {
  /** ZCNF：注册/在籍年份等导出列 */
  zcYear: string;
  /** BJBM：学籍编码 */
  schoolRollCode: string;
  /** bjmc：班级名称 */
  microClassName: string;
  /** zymc：专业名称（已去掉前导括号及括号内文案，如「(微专业)」） */
  microMajorName: string;
  importBatch: string;
  source: typeof ImportDocumentTypes.MICRO_MAJOR_ROSTER_EXPORT;
  sourceFile?: string;
  importedAt: Date;
};

export type StudentDoc = {
  _id: string;
  name: string;
  majorClass?: string;
  college?: string;
  createdAt: Date;
  updatedAt: Date;
  courses: CourseEnrollment[];
  awards: StudentAward[];
  microMajors?: MicroMajorEnrollment[];
  graduated?: boolean;
  graduationProjectNames?: string[];
  graduationProjectKeys?: string[];
  graduationProjects?: Array<{
    projectKey: string;
    projectName: string;
    projectYear: string;
  }>;
};
