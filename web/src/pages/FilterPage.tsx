import { useEffect, useMemo, useState } from "react";
import { apiDelete, apiGet, apiPostJson } from "../api/client";
import { Link } from "react-router-dom";

type Course = { semester: string; courseCode: string; courseName: string; canonicalCourseName?: string; credits?: number };
type CourseAgg = {
  canonicalCourseName: string;
  semesters: string[];
  courseCodes: string[];
  creditsMax: number;
};
type FilterResRow = {
  _id: string;
  name?: string;
  majorClass?: string;
  courseCount?: number;
  awardCount?: number;
  requiredPassedCourseCount?: number;
  electivePassedCourseCount?: number;
  requiredPassedCredits?: number;
  electivePassedCredits?: number;
  totalPassedCredits?: number;
};
type GraduationProjectOption = { projectKey: string; projectName: string; projectYear: string };

/** 与后端 POST /students/filter 的 programKind 一致 */
type ProgramKind = "micro_major" | "industry_education";

function normalizeProgramKind(v: unknown): ProgramKind {
  const s = String(v ?? "")
    .trim()
    .toLowerCase()
    .replace(/-/g, "_");
  return s === "industry_education" ? "industry_education" : "micro_major";
}

function programKindLabel(k?: string): string {
  if (k === "industry_education") return "产业教育项目";
  if (k === "micro_major") return "微专业";
  return "";
}

type FilterHistoryItem = {
  _id: string;
  lastUsedAt?: string;
  createdAt?: string;
  useCount?: number;
  courseCanonicalNames?: string[];
  courseCodes?: string[];
  competitionNames?: string[];
  graduationProjectKeys?: string[];
  filterTitle?: string;
  filterYear?: string;
  /** 微专业 micro_major | 产业教育项目 industry_education */
  programKind?: string;
  extended?: {
    /** 模式1：原门数/学分规则（必修门数 OR 总学分固定为 OR）；模式2：必修全及格 + 勾选课已及格学分合计 */
    graduationCreditMode?: "mode1" | "mode2";
    selectedCourses?: Array<{ canonicalCourseName: string; category: "required" | "elective" }>;
    courseThresholdLogic?: "AND" | "OR";
    requiredCourseCountMin?: number;
    electiveCourseCountMin?: number;
    requiredCreditsMin?: number;
    electiveCreditsMin?: number;
    electiveSpecificCreditsMin?: number;
    totalCreditsMin?: number;
    /** 与后端 POST /students/filter 的 competitionAnyRecord 一致 */
    competitionAnyRecord?: boolean;
    competitionCutoffYmd?: string;
    courseSemesterMax?: string;
    passingScoreMin?: number;
    selectedCompetitions?: Array<{ competitionName: string; category: "required" | "elective" }>;
    competitionAnyRecordBonusCredits?: number;
    competitionElectiveCreditsEach?: number;
  };
  selectedCourses?: Array<{ canonicalCourseName: string; category: "required" | "elective" }>;
  selectedCompetitions?: Array<{ competitionName: string; category: "required" | "elective" }>;
  courseThresholdLogic?: "AND" | "OR";
  requiredCourseCountMin?: number;
  electiveCourseCountMin?: number;
  requiredCreditsMin?: number;
  electiveCreditsMin?: number;
  electiveSpecificCreditsMin?: number;
  totalCreditsMin?: number;
  /** 列表接口扁平化 extended，便于绑定表单 */
  competitionAnyRecord?: boolean;
  competitionAnyRecordBonusCredits?: number;
  competitionElectiveCreditsEach?: number;
    competitionCutoffYmd?: string;
    courseSemesterMax?: string;
    passingScoreMin?: number;
    microMajorZcYear?: string;
    microMajorName?: string;
  };

function fmtHistoryTime(iso?: string): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString("zh-CN", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return iso;
  }
}

/** 与结业导入写入的 projectKey 一致：`projectYear::projectName` */
function parseGraduationProjectKey(key: string): { projectYear: string; projectName: string } | null {
  const s = String(key ?? "").trim();
  const i = s.indexOf("::");
  if (i <= 0) return null;
  const projectYear = s.slice(0, i).trim();
  const projectName = s.slice(i + 2).trim();
  if (!projectYear) return null;
  return { projectYear, projectName };
}

function formatCohortLabel(projectYear: string): string {
  const t = projectYear.trim();
  if (!t) return "";
  return t.endsWith("届") ? t : `${t}届`;
}

/**
 * 往届已结业排除的展示文案：以届别为主；同一届勾选多个项目时附项目名；多届用顿号连接。
 */
function describeGraduationExclusion(graduationProjectKeys: readonly string[]): string {
  const keys = [...new Set(graduationProjectKeys.map((k) => String(k ?? "").trim()).filter(Boolean))];
  if (keys.length === 0) return "";

  const parsed = keys.map(parseGraduationProjectKey).filter((x): x is NonNullable<typeof x> => x !== null);
  if (parsed.length === 0) {
    return `已排除往届已结业（${keys.length} 项，未从 key 解析到届别）`;
  }

  const byYear = new Map<string, Set<string>>();
  for (const { projectYear, projectName } of parsed) {
    if (!byYear.has(projectYear)) byYear.set(projectYear, new Set());
    if (projectName) byYear.get(projectYear)!.add(projectName);
  }

  const yearOrder = [...byYear.keys()].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const segments = yearOrder.map((y) => {
    const cohort = formatCohortLabel(y);
    const names = [...(byYear.get(y) ?? [])].sort((a, b) => a.localeCompare(b, "zh-CN"));
    if (names.length <= 1) return cohort;
    return `${cohort}（${names.join("、")}）`;
  });

  return `已排除${segments.join("、")}已结业`;
}

function summarizeHistory(it: FilterHistoryItem): string {
  const ext = it.extended ?? {};
  const graduationCreditMode: "mode1" | "mode2" = ext.graduationCreditMode === "mode2" ? "mode2" : "mode1";
  const anyComp =
    it.competitionAnyRecord === true || ext.competitionAnyRecord === true;
  const nCanon = it.courseCanonicalNames?.length ?? 0;
  const nCode = it.courseCodes?.length ?? 0;
  const nComp =
    (Array.isArray(ext.selectedCompetitions) && ext.selectedCompetitions.length > 0
      ? ext.selectedCompetitions.length
      : Array.isArray(it.selectedCompetitions) && it.selectedCompetitions.length > 0
        ? it.selectedCompetitions.length
        : 0) || (it.competitionNames?.length ?? 0);
  const gradKeys = [...new Set((it.graduationProjectKeys ?? []).map((s) => String(s ?? "").trim()).filter(Boolean))];
  const nGrad = gradKeys.length;
  const parts: string[] = [];
  if (nCanon > 0) {
    const names = (it.courseCanonicalNames ?? []).map((s) => String(s ?? "").trim()).filter(Boolean);
    const preview = names.slice(0, 3).join("、");
    const hint = preview ? `${preview}${names.length > 3 ? ` 等${names.length}门` : ""}` : "课名";
    parts.push(`${nCanon}门课（${hint}）`);
  } else if (nCode > 0) {
    parts.push(`${nCode}门课（课号）`);
  }
  if (anyComp) {
    parts.push("任意竞赛记录");
    const bonus = Number(ext.competitionAnyRecordBonusCredits ?? it.competitionAnyRecordBonusCredits ?? 0);
    if (Number.isFinite(bonus) && bonus > 0) parts.push(`模式2任意赛+x${bonus}`);
  } else if (nComp > 0) parts.push(`竞赛 ${nComp} 项`);
  const eachEc = Number(ext.competitionElectiveCreditsEach ?? it.competitionElectiveCreditsEach ?? 0);
  if (!anyComp && nComp > 0 && Number.isFinite(eachEc) && eachEc > 0) {
    parts.push(`选修赛每项+${eachEc}学分(模式2)`);
  }
  if (nGrad > 0) parts.push(describeGraduationExclusion(gradKeys) || `已排除已结业（${nGrad} 项）`);
  const reqCount = Number(it.requiredCourseCountMin ?? ext.requiredCourseCountMin ?? 0);
  const eleCount = Number(it.electiveCourseCountMin ?? ext.electiveCourseCountMin ?? 0);
  const reqCredRaw = Number(it.requiredCreditsMin ?? ext.requiredCreditsMin ?? 0);
  const eleCredRaw = Number(it.electiveCreditsMin ?? ext.electiveCreditsMin ?? 0);
  const creditSum =
    (Number.isFinite(reqCredRaw) && reqCredRaw > 0 ? reqCredRaw : 0) +
    (Number.isFinite(eleCredRaw) && eleCredRaw > 0 ? eleCredRaw : 0);
  const eleSpecCredits = Number(it.electiveSpecificCreditsMin ?? ext.electiveSpecificCreditsMin ?? 0);
  const hasNewRule =
    graduationCreditMode === "mode2"
      ? creditSum > 0
      : reqCount > 0 || eleCount > 0 || creditSum > 0 || eleSpecCredits > 0;
  if (graduationCreditMode === "mode2" && creditSum > 0) {
    parts.push(`模式2：必修全及格且勾选课已及格总学分≥${creditSum}`);
  } else if (hasNewRule) {
    parts.push(`模式1 规则 OR(固定)`);
    if (reqCount > 0) parts.push(`必修门数≥${reqCount}`);
    if (creditSum > 0) parts.push(`总学分≥${creditSum}`);
    if (eleCount > 0) parts.push(`勾选为选修的课程中至少及格${eleCount}门`);
    if (eleSpecCredits > 0) parts.push(`选修学分≥${eleSpecCredits}`);
  }
  const cutoff = String(it.competitionCutoffYmd ?? ext.competitionCutoffYmd ?? "").trim();
  const semMax = String(it.courseSemesterMax ?? ext.courseSemesterMax ?? "").trim();
  const pmin = Number(it.passingScoreMin ?? ext.passingScoreMin ?? 60);
  const microY = String(ext.microMajorZcYear ?? "").trim();
  const microN = String(ext.microMajorName ?? "").trim();
  if (it.programKind === "micro_major" && /^\d{4}$/.test(microY) && microN) {
    parts.push(`名单 ${microY} · ${microN}`);
  }
  if (cutoff) parts.push(`竞赛截止${cutoff}`);
  if (semMax) parts.push(`课程≤${semMax}`);
  if (Number.isFinite(pmin) && pmin > 0 && pmin !== 60) parts.push(`及格线${pmin}分`);
  return parts.length ? parts.join(" · ") : "（空条件）";
}

function historyDisplayTitle(it: FilterHistoryItem): string {
  const title = String(it.filterTitle ?? "").trim();
  const year = String(it.filterYear ?? "").trim();
  const kind = programKindLabel(it.programKind);
  const summary = summarizeHistory(it);
  const head = [year, title, kind].filter(Boolean).join(" · ");
  if (!head) return summary;
  return summary === "（空条件）" ? head : `${head} · ${summary}`;
}

/** 与历史列表标题一致，供导出 Excel 末行备注 */
function buildFilterExportNote(p: {
  courseCanonicalNames: string[];
  courseCodes: string[];
  competitionNames: string[];
  selectedCompetitions?: Array<{ competitionName: string; category: "required" | "elective" }>;
  graduationProjectKeys: string[];
  filterTitle: string;
  filterYear: string;
  programKind: ProgramKind;
  competitionAnyRecord: boolean;
  competitionAnyRecordBonusCredits: string;
  competitionElectiveCreditsEach: string;
  graduationCreditMode: "mode1" | "mode2";
  courseThresholdLogic: "AND" | "OR";
  requiredCourseCountMin: string;
  electiveCourseCountMin: string;
  totalCreditsMin: string;
  mode2CreditsMin: string;
  electiveSpecificCreditsMin: string;
  competitionCutoffDate: string;
  courseSemesterMax: string;
  passingScoreMin: number;
  microMajorZcYear?: string;
  microMajorName?: string;
}): string {
  const toNum = (s: string): number | undefined => {
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const tc = p.graduationCreditMode === "mode2" ? toNum(p.mode2CreditsMin) : toNum(p.totalCreditsMin);
  const ext = {
    graduationCreditMode: p.graduationCreditMode,
    courseThresholdLogic: p.courseThresholdLogic,
    selectedCompetitions: p.selectedCompetitions ?? [],
    competitionAnyRecordBonusCredits: toNum(p.competitionAnyRecordBonusCredits) ?? 0,
    competitionElectiveCreditsEach: toNum(p.competitionElectiveCreditsEach) ?? 0,
    requiredCourseCountMin: toNum(p.requiredCourseCountMin),
    electiveCourseCountMin: toNum(p.electiveCourseCountMin),
    requiredCreditsMin: tc ?? 0,
    electiveCreditsMin: 0,
    electiveSpecificCreditsMin: toNum(p.electiveSpecificCreditsMin) ?? 0,
    competitionAnyRecord: p.competitionAnyRecord,
    competitionCutoffYmd: p.competitionCutoffDate.trim(),
    courseSemesterMax: p.courseSemesterMax.trim(),
    passingScoreMin: p.passingScoreMin,
    microMajorZcYear: p.microMajorZcYear?.trim() ?? "",
    microMajorName: p.microMajorName?.trim() ?? "",
  };
  const synthetic: FilterHistoryItem = {
    _id: "",
    courseCanonicalNames: p.courseCanonicalNames,
    courseCodes: p.courseCodes,
    competitionNames: p.competitionNames,
    selectedCompetitions: p.selectedCompetitions ?? [],
    competitionAnyRecordBonusCredits: toNum(p.competitionAnyRecordBonusCredits),
    competitionElectiveCreditsEach: toNum(p.competitionElectiveCreditsEach),
    graduationProjectKeys: p.graduationProjectKeys,
    filterTitle: p.filterTitle,
    filterYear: p.filterYear,
    programKind: p.programKind,
    competitionAnyRecord: p.competitionAnyRecord,
    courseThresholdLogic: p.courseThresholdLogic,
    requiredCourseCountMin: toNum(p.requiredCourseCountMin),
    electiveCourseCountMin: toNum(p.electiveCourseCountMin),
    requiredCreditsMin: tc,
    electiveCreditsMin: 0,
    electiveSpecificCreditsMin: toNum(p.electiveSpecificCreditsMin),
    competitionCutoffYmd: p.competitionCutoffDate.trim(),
    courseSemesterMax: p.courseSemesterMax.trim(),
    passingScoreMin: p.passingScoreMin,
    extended: ext,
  };
  return historyDisplayTitle(synthetic);
}

type FilterRunPayload = {
  courseCanonicalNames: string[];
  courseCodes: string[];
  selectedCourses?: Array<{ canonicalCourseName: string; category: "required" | "elective" }>;
  competitionNames: string[];
  selectedCompetitions?: Array<{ competitionName: string; category: "required" | "elective" }>;
  graduationProjectKeys: string[];
  filterTitle: string;
  filterYear: string;
  programKind?: ProgramKind;
  microMajorZcYear?: string;
  microMajorName?: string;
  courseThresholdLogic?: "AND" | "OR";
  requiredCourseCountMin?: number;
  electiveCourseCountMin?: number;
  requiredCreditsMin?: number;
  /**  legacy：历史记录可能拆成两项存储，提交时合并为总数学分门槛 */
  electiveCreditsMin?: number;
  electiveSpecificCreditsMin?: number;
  competitionAnyRecord?: boolean;
  competitionAnyRecordBonusCredits?: number;
  competitionElectiveCreditsEach?: number;
  /** 竞赛截止日期（任意可解析格式，服务端规范为 YYYY-MM-DD） */
  competitionCutoffDate?: string;
  courseSemesterMax?: string;
  passingScoreMin?: number;
  graduationCreditMode?: "mode1" | "mode2";
};

function payloadFromHistory(it: FilterHistoryItem): FilterRunPayload | null {
  const canon = [...new Set((it.courseCanonicalNames ?? []).map((s) => String(s ?? "").trim()).filter(Boolean))];
  const codes = [...new Set((it.courseCodes ?? []).map((s) => String(s ?? "").trim()).filter(Boolean))];
  const comps = [...new Set((it.competitionNames ?? []).map((s) => String(s ?? "").trim()).filter(Boolean))];
  const gradKeys = [...new Set((it.graduationProjectKeys ?? []).map((s) => String(s ?? "").trim()).filter(Boolean))];
  const ext = it.extended ?? {};
  const graduationCreditMode: "mode1" | "mode2" = ext.graduationCreditMode === "mode2" ? "mode2" : "mode1";
  const competitionAnyRecord = it.competitionAnyRecord === true || ext.competitionAnyRecord === true;
  const selectedCompetitionsRaw = Array.isArray(it.selectedCompetitions)
    ? it.selectedCompetitions
    : Array.isArray(ext.selectedCompetitions)
      ? ext.selectedCompetitions
      : [];
  const selectedCompetitionsFromHistory = selectedCompetitionsRaw
    .map((x) => {
      const competitionName = String(x?.competitionName ?? "").trim();
      const category = x?.category === "elective" ? "elective" : "required";
      return competitionName ? { competitionName, category } : null;
    })
    .filter((x): x is { competitionName: string; category: "required" | "elective" } => Boolean(x));
  const competitionNamesResolved =
    selectedCompetitionsFromHistory.length > 0
      ? [...new Set(selectedCompetitionsFromHistory.map((x) => x.competitionName))].sort((a, b) =>
          a.localeCompare(b, "zh-CN"),
        )
      : comps;
  const selectedCoursesRaw = Array.isArray(it.selectedCourses)
    ? it.selectedCourses
    : Array.isArray(ext.selectedCourses)
      ? ext.selectedCourses
      : [];
  const selectedCoursesFromHistory = selectedCoursesRaw
    .map((x) => {
      const canonicalCourseName = String(x?.canonicalCourseName ?? "").trim();
      const category = x?.category === "elective" ? "elective" : "required";
      return canonicalCourseName ? { canonicalCourseName, category } : null;
    })
    .filter((x): x is { canonicalCourseName: string; category: "required" | "elective" } => Boolean(x));
  const selectedCourses =
    selectedCoursesFromHistory.length > 0
      ? selectedCoursesFromHistory
      : canon.map((canonicalCourseName) => ({ canonicalCourseName, category: "required" as const }));
  const requiredCourseCountMin = Number(it.requiredCourseCountMin ?? ext.requiredCourseCountMin ?? 0);
  const electiveCourseCountMin = Number(it.electiveCourseCountMin ?? ext.electiveCourseCountMin ?? 0);
  const reqCredHist = Number(it.requiredCreditsMin ?? ext.requiredCreditsMin ?? 0);
  const eleCredHist = Number(it.electiveCreditsMin ?? ext.electiveCreditsMin ?? 0);
  const totalCreditsMerged =
    (Number.isFinite(reqCredHist) && reqCredHist > 0 ? reqCredHist : 0) +
    (Number.isFinite(eleCredHist) && eleCredHist > 0 ? eleCredHist : 0);
  const electiveSpecificCreditsMin = Number(it.electiveSpecificCreditsMin ?? ext.electiveSpecificCreditsMin ?? 0);
  const courseThresholdLogic =
    (it.courseThresholdLogic ?? ext.courseThresholdLogic ?? "AND") === "OR" ? "OR" : "AND";
  const cutoff = String(it.competitionCutoffYmd ?? ext.competitionCutoffYmd ?? "").trim();
  const semMax = String(it.courseSemesterMax ?? ext.courseSemesterMax ?? "").trim();
  const passingScoreMinNum = Number(it.passingScoreMin ?? ext.passingScoreMin ?? 60);
  const passingScoreMinHist = Number.isFinite(passingScoreMinNum) ? Math.min(100, Math.max(1, Math.floor(passingScoreMinNum))) : 60;
  const microY = String(ext.microMajorZcYear ?? "").trim();
  const microN = String(ext.microMajorName ?? "").trim();
  const hasMicroRosterOnly =
    normalizeProgramKind(it.programKind ?? "micro_major") === "micro_major" && /^\d{4}$/.test(microY) && microN.length > 0;
  const hasThresholds =
    graduationCreditMode === "mode2"
      ? totalCreditsMerged > 0
      : requiredCourseCountMin > 0 ||
        electiveCourseCountMin > 0 ||
        totalCreditsMerged > 0 ||
        electiveSpecificCreditsMin > 0;
  const hasTimeFilters = Boolean(cutoff) || Boolean(semMax) || passingScoreMinHist !== 60;
  if (
    !canon.length &&
    !codes.length &&
    !competitionNamesResolved.length &&
    !selectedCourses.length &&
    !hasThresholds &&
    !competitionAnyRecord &&
    !hasTimeFilters &&
    !hasMicroRosterOnly
  )
    return null;
  return {
    courseCanonicalNames: canon,
    courseCodes: canon.length > 0 ? [] : codes,
    selectedCourses,
    competitionNames: competitionNamesResolved,
    selectedCompetitions:
      selectedCompetitionsFromHistory.length > 0
        ? selectedCompetitionsFromHistory
        : competitionNamesResolved.map((competitionName) => ({ competitionName, category: "required" as const })),
    graduationProjectKeys: gradKeys,
    filterTitle: String(it.filterTitle ?? "").trim(),
    filterYear: String(it.filterYear ?? "").trim(),
    programKind: normalizeProgramKind(it.programKind ?? "micro_major"),
    graduationCreditMode,
    courseThresholdLogic: graduationCreditMode === "mode2" ? "OR" : courseThresholdLogic,
    requiredCourseCountMin:
      graduationCreditMode === "mode2" ? undefined : requiredCourseCountMin > 0 ? requiredCourseCountMin : undefined,
    electiveCourseCountMin:
      graduationCreditMode === "mode2" ? undefined : electiveCourseCountMin > 0 ? electiveCourseCountMin : undefined,
    requiredCreditsMin: totalCreditsMerged > 0 ? totalCreditsMerged : undefined,
    electiveSpecificCreditsMin:
      graduationCreditMode === "mode2"
        ? undefined
        : electiveSpecificCreditsMin > 0
          ? electiveSpecificCreditsMin
          : undefined,
    competitionAnyRecord: competitionAnyRecord ? true : undefined,
    competitionAnyRecordBonusCredits:
      Number(ext.competitionAnyRecordBonusCredits ?? it.competitionAnyRecordBonusCredits) > 0
        ? Number(ext.competitionAnyRecordBonusCredits ?? it.competitionAnyRecordBonusCredits)
        : undefined,
    competitionElectiveCreditsEach:
      Number(ext.competitionElectiveCreditsEach ?? it.competitionElectiveCreditsEach) > 0
        ? Number(ext.competitionElectiveCreditsEach ?? it.competitionElectiveCreditsEach)
        : undefined,
    competitionCutoffDate: cutoff || undefined,
    courseSemesterMax: semMax || undefined,
    passingScoreMin: passingScoreMinHist,
    microMajorZcYear: hasMicroRosterOnly ? microY : undefined,
    microMajorName: hasMicroRosterOnly ? microN : undefined,
  };
}

/** 避免 onClick={runFilter} 把点击事件当成筛选 payload（event 为 truthy 会把 state 写成 undefined） */
function isFilterRunPayload(x: unknown): x is FilterRunPayload {
  if (x === null || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return (
    Array.isArray(o.courseCanonicalNames) &&
    Array.isArray(o.courseCodes) &&
    Array.isArray(o.competitionNames) &&
    Array.isArray(o.graduationProjectKeys) &&
    typeof o.filterTitle === "string" &&
    typeof o.filterYear === "string" &&
    (o.programKind === undefined ||
      o.programKind === "micro_major" ||
      o.programKind === "industry_education") &&
    (o.graduationCreditMode === undefined ||
      o.graduationCreditMode === "mode1" ||
      o.graduationCreditMode === "mode2")
  );
}

export default function FilterPage() {
  const [courseSearch, setCourseSearch] = useState("");
  const [courseSearchActive, setCourseSearchActive] = useState("");
  const [courses, setCourses] = useState<Course[]>([]);
  const [competitionsAll, setCompetitionsAll] = useState<string[]>([]);
  const [compSearch, setCompSearch] = useState("");
  /** 按规范化中文课名：合并 SYN_ 与正式课号等同课；多门课之间 AND */
  const [selectedCanonicalNames, setSelectedCanonicalNames] = useState<string[]>([]);
  const [courseCategoryMap, setCourseCategoryMap] = useState<Record<string, "required" | "elective">>({});
  /** 与历史记录中的「仅课号」条件对齐；与课名互斥，勾选课名时会清空 */
  const [selectedCourseCodes, setSelectedCourseCodes] = useState<string[]>([]);
  const [selectedCompetitions, setSelectedCompetitions] = useState<string[]>([]);
  const [competitionCategoryMap, setCompetitionCategoryMap] = useState<Record<string, "required" | "elective">>({});
  /** 勾选「任意竞赛」且模式2：总学分另加 x（有任意一条截止日内竞赛记录即加） */
  const [competitionAnyRecordBonusCredits, setCompetitionAnyRecordBonusCredits] = useState("");
  /** 每项勾选为「选修」的赛名：在模式2下，该赛有记录则总学分另加此数值（每项赛名最多加一次） */
  const [competitionElectiveCreditsEach, setCompetitionElectiveCreditsEach] = useState("");
  /** 与后端 competitionAnyRecord：有任意一条竞赛记录即满足赛块，无需勾选具体赛名 */
  const [competitionAnyRecord, setCompetitionAnyRecord] = useState(false);
  const [graduationProjects, setGraduationProjects] = useState<GraduationProjectOption[]>([]);
  const [selectedGraduationProjectKeys, setSelectedGraduationProjectKeys] = useState<string[]>([]);
  const [filterTitleInput, setFilterTitleInput] = useState("");
  const [programKind, setProgramKind] = useState<ProgramKind>("industry_education");
  /** 微专业名单 ZC 年份（四位，与导入 ZCNF 一致） */
  const [microMajorRosterYear, setMicroMajorRosterYear] = useState("2026");
  /** 微专业名单中的专业名称（microMajorName，与导入清洗后一致） */
  const [microMajorName, setMicroMajorName] = useState("");
  const [microMajorOptions, setMicroMajorOptions] = useState<string[]>([]);
  const [microMajorOptionsLoading, setMicroMajorOptionsLoading] = useState(false);
  const [filterYear, setFilterYear] = useState("");
  /** 竞赛截止日期：服务端仅统计该日及以前的竞赛记录（YYYY-MM-DD 或可解析文本） */
  const [competitionCutoffDate, setCompetitionCutoffDate] = useState("");
  /** 课程学期上限：仅统计该学期及以前开设的课程（如 2025春季） */
  const [courseSemesterMax, setCourseSemesterMax] = useState("");
  /** 数值及格线：默认 60；含「通过/合格/及格」文字仍视为通过 */
  const [passingScoreMinInput, setPassingScoreMinInput] = useState("60");
  const [filterHistory, setFilterHistory] = useState<FilterHistoryItem[]>([]);
  const [result, setResult] = useState<FilterResRow[]>([]);
  const [filteredOut, setFilteredOut] = useState<FilterResRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [historyDeletingId, setHistoryDeletingId] = useState<string | null>(null);
  /** 模式1：仅「必修门数」与「总学分」两项，二者关系固定 OR；模式2：必修全及格 + 勾选课已及格学分合计 */
  const [graduationCreditMode, setGraduationCreditMode] = useState<"mode1" | "mode2">("mode1");
  const [requiredCourseCountMin, setRequiredCourseCountMin] = useState("");
  /** 模式2 总学分门槛（正数） */
  const [mode2CreditsMin, setMode2CreditsMin] = useState("");
  /** 模式1：总学分要求（必修+选修已及格合计） */
  const [totalCreditsMin, setTotalCreditsMin] = useState("");
  const [exportSavePath, setExportSavePath] = useState("");
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);

  async function refreshFilterHistory() {
    try {
      const data = await apiGet<{ ok: boolean; items?: FilterHistoryItem[] }>("/api/v1/students/filter-history?limit=50");
      setFilterHistory(data.items ?? []);
    } catch {
      /* 列表失败不阻断页面 */
    }
  }

  useEffect(() => {
    let cancelled = false;
    setErr(null);
    void apiGet<{ ok: boolean; competitions: string[] }>("/api/v1/catalog/competitions")
      .then((p) => {
        if (!cancelled) setCompetitionsAll(p.competitions ?? []);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setErr(null);
    void apiGet<{ ok: boolean; projects: GraduationProjectOption[] }>("/api/v1/catalog/graduation-projects")
      .then((p) => {
        if (!cancelled) setGraduationProjects(p.projects ?? []);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (programKind !== "micro_major") {
      setMicroMajorOptions([]);
      return;
    }
    const y = microMajorRosterYear.trim();
    if (!/^\d{4}$/.test(y)) {
      setMicroMajorOptions([]);
      return;
    }
    let cancelled = false;
    setMicroMajorOptionsLoading(true);
    void apiGet<{ ok: boolean; names?: string[] }>(`/api/v1/catalog/micro-major-options?zcYear=${encodeURIComponent(y)}`)
      .then((r) => {
        if (!cancelled) setMicroMajorOptions(Array.isArray(r.names) ? r.names : []);
      })
      .catch(() => {
        if (!cancelled) setMicroMajorOptions([]);
      })
      .finally(() => {
        if (!cancelled) setMicroMajorOptionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [programKind, microMajorRosterYear]);

  useEffect(() => {
    if (!microMajorName.trim()) return;
    if (microMajorOptionsLoading) return;
    if (microMajorOptions.length === 0) return;
    if (!microMajorOptions.includes(microMajorName)) {
      setMicroMajorName("");
    }
  }, [microMajorName, microMajorOptions, microMajorOptionsLoading]);

  useEffect(() => {
    void refreshFilterHistory();
  }, []);

  useEffect(() => {
    let cancelled = false;
    setErr(null);
    const qs = new URLSearchParams();
    if (courseSearchActive.trim()) qs.set("q", courseSearchActive.trim());
    void apiGet<{ ok: boolean; courses: Course[] }>(`/api/v1/courses/list?${qs.toString()}`)
      .then((c) => {
        if (!cancelled) setCourses(c.courses ?? []);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [courseSearchActive]);

  const competitionsFiltered = useMemo(() => {
    const q = compSearch.trim().toLowerCase();
    if (!q) return competitionsAll;
    return competitionsAll.filter((name) => name.toLowerCase().includes(q));
  }, [competitionsAll, compSearch]);

  const coursesByCanonical = useMemo(() => {
    const m = new Map<string, CourseAgg>();
    for (const c of courses) {
      const canon = String(c.canonicalCourseName ?? "").trim() || String(c.courseName ?? "").trim() || c.courseCode;
      if (!canon) continue;
      const code = String(c.courseCode ?? "").trim();
      const ex = m.get(canon);
      if (!ex) {
        m.set(canon, {
          canonicalCourseName: canon,
          semesters: [c.semester],
          courseCodes: code ? [code] : [],
          creditsMax: Number(c.credits) > 0 ? Number(c.credits) : 0,
        });
      } else {
        if (!ex.semesters.includes(c.semester)) ex.semesters.push(c.semester);
        if (code && !ex.courseCodes.includes(code)) ex.courseCodes.push(code);
        const credit = Number(c.credits);
        if (Number.isFinite(credit) && credit > ex.creditsMax) ex.creditsMax = credit;
      }
    }
    return [...m.values()].sort((a, b) => a.canonicalCourseName.localeCompare(b.canonicalCourseName, "zh-CN"));
  }, [courses]);

  const passingScoreLive = useMemo(() => {
    const n = Number(passingScoreMinInput);
    return Number.isFinite(n) ? Math.min(100, Math.max(1, Math.floor(n))) : 60;
  }, [passingScoreMinInput]);

  async function runFilter(maybeExplicit?: FilterRunPayload | unknown) {
    const explicit = isFilterRunPayload(maybeExplicit) ? maybeExplicit : undefined;
    const gcm: "mode1" | "mode2" = explicit?.graduationCreditMode ?? graduationCreditMode;

    const courseCanonicalNames = explicit?.courseCanonicalNames ?? selectedCanonicalNames;
    const useCompetitionAnyRecord = explicit?.competitionAnyRecord ?? competitionAnyRecord;
    const selectedCompetitionsPayload: Array<{ competitionName: string; category: "required" | "elective" }> =
      explicit?.selectedCompetitions && explicit.selectedCompetitions.length > 0
        ? explicit.selectedCompetitions
        : (explicit?.competitionNames ?? selectedCompetitions).map((competitionName) => ({
            competitionName,
            category:
              explicit && (!explicit.selectedCompetitions || explicit.selectedCompetitions.length === 0)
                ? "required"
                : competitionCategoryMap[competitionName] ?? "required",
          }));
    const competitionNamesForBody = [...new Set(selectedCompetitionsPayload.map((x) => x.competitionName))].sort((a, b) =>
      a.localeCompare(b, "zh-CN"),
    );
    const courseCodes = explicit?.courseCodes ?? selectedCourseCodes;
    const graduationProjectKeys = explicit?.graduationProjectKeys ?? selectedGraduationProjectKeys;
    const title = explicit?.filterTitle ?? filterTitleInput.trim();
    const year = explicit?.filterYear ?? filterYear;
    const progKind = normalizeProgramKind(
      explicit && explicit.programKind !== undefined ? explicit.programKind : programKind,
    );
    const microZcYear = String(explicit?.microMajorZcYear ?? microMajorRosterYear).trim();
    const microName = String(explicit?.microMajorName ?? microMajorName).trim();
    const selectedCourses =
      explicit?.selectedCourses ??
      courseCanonicalNames.map((canonicalCourseName) => ({
        canonicalCourseName,
        category: courseCategoryMap[canonicalCourseName] ?? "required",
      }));
    const toNum = (s: string): number | undefined => {
      const n = Number(s);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };

    const reqCount =
      gcm === "mode2" ? undefined : explicit?.requiredCourseCountMin ?? toNum(requiredCourseCountMin);

    let totalCreditsThresholdMode1: number | undefined;
    let mode2CreditsThreshold: number | undefined;
    if (gcm === "mode2") {
      if (explicit) {
        const a = Number(explicit.requiredCreditsMin);
        const b = Number(explicit.electiveCreditsMin);
        const sum =
          (Number.isFinite(a) && a > 0 ? a : 0) + (Number.isFinite(b) && b > 0 ? b : 0);
        mode2CreditsThreshold = sum > 0 ? sum : Number.isFinite(a) && a > 0 ? a : undefined;
      } else {
        mode2CreditsThreshold = toNum(mode2CreditsMin);
      }
    } else if (explicit) {
      const a = Number(explicit.requiredCreditsMin);
      const b = Number(explicit.electiveCreditsMin);
      const sum =
        (Number.isFinite(a) && a > 0 ? a : 0) + (Number.isFinite(b) && b > 0 ? b : 0);
      totalCreditsThresholdMode1 = sum > 0 ? sum : undefined;
    } else {
      totalCreditsThresholdMode1 = toNum(totalCreditsMin);
    }

    const cutoffStr = (explicit?.competitionCutoffDate ?? competitionCutoffDate).trim();
    const semMaxStr = (explicit?.courseSemesterMax ?? courseSemesterMax).trim();
    const passingScoreMinVal = (() => {
      if (explicit?.passingScoreMin !== undefined && Number.isFinite(explicit.passingScoreMin)) {
        return Math.min(100, Math.max(1, Math.floor(explicit.passingScoreMin)));
      }
      const n = Number(passingScoreMinInput);
      return Number.isFinite(n) ? Math.min(100, Math.max(1, Math.floor(n))) : 60;
    })();

    if (explicit) {
      setSelectedCanonicalNames(explicit.courseCanonicalNames);
      setCourseCategoryMap(
        Object.fromEntries(
          (explicit.selectedCourses ?? []).map((x) => [x.canonicalCourseName, x.category]),
        ) as Record<string, "required" | "elective">,
      );
      setSelectedCourseCodes(explicit.courseCodes);
      setSelectedCompetitions(competitionNamesForBody);
      setCompetitionCategoryMap(
        Object.fromEntries(selectedCompetitionsPayload.map((x) => [x.competitionName, x.category])) as Record<
          string,
          "required" | "elective"
        >,
      );
      setCompetitionAnyRecord(Boolean(explicit.competitionAnyRecord));
      setCompetitionAnyRecordBonusCredits(
        explicit.competitionAnyRecordBonusCredits !== undefined && Number(explicit.competitionAnyRecordBonusCredits) > 0
          ? String(Math.floor(Number(explicit.competitionAnyRecordBonusCredits)))
          : "",
      );
      setCompetitionElectiveCreditsEach(
        explicit.competitionElectiveCreditsEach !== undefined && Number(explicit.competitionElectiveCreditsEach) > 0
          ? String(Math.floor(Number(explicit.competitionElectiveCreditsEach)))
          : "",
      );
      setSelectedGraduationProjectKeys(explicit.graduationProjectKeys);
      setFilterTitleInput(explicit.filterTitle);
      setProgramKind(progKind);
      setFilterYear(explicit.filterYear);
      if (explicit.microMajorZcYear !== undefined) {
        setMicroMajorRosterYear(String(explicit.microMajorZcYear).replace(/\D/g, "").slice(0, 4));
      }
      if (explicit.microMajorName !== undefined) {
        setMicroMajorName(String(explicit.microMajorName));
      }
      setCompetitionCutoffDate(explicit.competitionCutoffDate ?? "");
      setCourseSemesterMax(explicit.courseSemesterMax ?? "");
      setPassingScoreMinInput(
        explicit.passingScoreMin !== undefined && Number.isFinite(explicit.passingScoreMin)
          ? String(Math.min(100, Math.max(1, Math.floor(explicit.passingScoreMin))))
          : "60",
      );
      setGraduationCreditMode(explicit.graduationCreditMode === "mode2" ? "mode2" : "mode1");
      setRequiredCourseCountMin(
        explicit.requiredCourseCountMin && explicit.requiredCourseCountMin > 0
          ? String(explicit.requiredCourseCountMin)
          : "",
      );
      if (explicit.graduationCreditMode === "mode2") {
        setMode2CreditsMin(mode2CreditsThreshold !== undefined ? String(mode2CreditsThreshold) : "");
        setTotalCreditsMin("");
      } else {
        setMode2CreditsMin("");
        setTotalCreditsMin(totalCreditsThresholdMode1 !== undefined ? String(totalCreditsThresholdMode1) : "");
      }
    }

    if (progKind === "micro_major") {
      if (!/^\d{4}$/.test(microZcYear)) {
        setErr("微专业模式：请填写四位 ZC 年份（与导入名单 ZCNF 一致）");
        return;
      }
      if (!microName) {
        setErr("微专业模式：请在「微专业（导入名单）」下拉中选择一项（选项来自该年份已导入数据）");
        return;
      }
    }

    const rosterOnlyMicro =
      progKind === "micro_major" &&
      courseCanonicalNames.length === 0 &&
      courseCodes.length === 0 &&
      competitionNamesForBody.length === 0 &&
      !useCompetitionAnyRecord;

    if (rosterOnlyMicro && gcm === "mode2") {
      setErr("仅按微专业名单筛选全员时，请使用「模式1」学分判定（模式2 必须勾选课程）");
      return;
    }

    if (gcm === "mode2") {
      let nReq = 0;
      let nEle = 0;
      for (const x of selectedCourses) {
        if (x.category === "elective") nEle += 1;
        else nReq += 1;
      }
      if (nReq === 0 || nEle === 0) {
        const parts: string[] = [];
        if (nReq === 0) parts.push("标为「必修」的课程为 0 门");
        if (nEle === 0) parts.push("标为「选修」的课程为 0 门");
        setErr(`模式2 要求左侧勾选课程中同时包含必修与选修：${parts.join("；")}`);
        return;
      }
      if (mode2CreditsThreshold === undefined) {
        setErr("模式2 请填写总学分门槛（正数）");
        return;
      }
    }

    setBusy(true);
    setErr(null);
    try {
      const body: Record<string, unknown> = {
        courseCanonicalNames,
        selectedCourses,
        competitionNames: competitionNamesForBody,
        selectedCompetitions: selectedCompetitionsPayload,
        graduationProjectKeys,
        filterTitle: title,
        filterYear: year,
        programKind: progKind,
        graduationCreditMode: gcm,
        courseThresholdLogic: "OR",
        competitionAnyRecord: useCompetitionAnyRecord,
      };
      const bonusNum =
        explicit?.competitionAnyRecordBonusCredits !== undefined
          ? Math.floor(Number(explicit.competitionAnyRecordBonusCredits))
          : Math.floor(Number(competitionAnyRecordBonusCredits));
      const eachEcNum =
        explicit?.competitionElectiveCreditsEach !== undefined
          ? Math.floor(Number(explicit.competitionElectiveCreditsEach))
          : Math.floor(Number(competitionElectiveCreditsEach));
      if (Number.isFinite(bonusNum) && bonusNum > 0) body.competitionAnyRecordBonusCredits = bonusNum;
      if (Number.isFinite(eachEcNum) && eachEcNum > 0) body.competitionElectiveCreditsEach = eachEcNum;
      if (courseCodes.length > 0) body.courseCodes = courseCodes;
      if (gcm === "mode1") {
        if (reqCount !== undefined) body.requiredCourseCountMin = reqCount;
        if (totalCreditsThresholdMode1 !== undefined) body.requiredCreditsMin = totalCreditsThresholdMode1;
      } else if (mode2CreditsThreshold !== undefined) {
        body.requiredCreditsMin = mode2CreditsThreshold;
      }
      if (cutoffStr) body.competitionCutoffDate = cutoffStr;
      if (semMaxStr) body.courseSemesterMax = semMaxStr;
      body.passingScoreMin = passingScoreMinVal;
      if (progKind === "micro_major") {
        body.microMajorZcYear = microZcYear;
        body.microMajorName = microName;
      }
      const data = await apiPostJson<{ ok: boolean; students: FilterResRow[]; filteredOutByGraduation?: FilterResRow[] }>(
        "/api/v1/students/filter",
        body,
      );
      setResult(data.students ?? []);
      setFilteredOut(data.filteredOutByGraduation ?? []);
      void refreshFilterHistory();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function deleteHistoryItem(it: FilterHistoryItem) {
    if (!window.confirm(`确定删除这条历史筛选条件？\n${summarizeHistory(it)}`)) return;
    setErr(null);
    setHistoryDeletingId(it._id);
    try {
      await apiDelete<{ ok: boolean }>(`/api/v1/students/filter-history/${encodeURIComponent(it._id)}`);
      await refreshFilterHistory();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setHistoryDeletingId(null);
    }
  }

  function applyHistoryItem(it: FilterHistoryItem) {
    setErr(null);
    const p = payloadFromHistory(it);
    if (!p) {
      setErr("该历史记录无效");
      return;
    }
    setSelectedCanonicalNames(p.courseCanonicalNames);
    setCourseCategoryMap(
      Object.fromEntries(
        (p.selectedCourses ?? []).map((x) => [x.canonicalCourseName, x.category]),
      ) as Record<string, "required" | "elective">,
    );
    setSelectedCourseCodes(p.courseCodes);
    const scList = p.selectedCompetitions ?? [];
    const compNamesResolved =
      scList.length > 0
        ? [...new Set(scList.map((x) => x.competitionName))].sort((a, b) => a.localeCompare(b, "zh-CN"))
        : p.competitionNames;
    setSelectedCompetitions(compNamesResolved);
    setCompetitionCategoryMap(
      (scList.length > 0 ? Object.fromEntries(scList.map((x) => [x.competitionName, x.category])) : {}) as Record<
        string,
        "required" | "elective"
      >,
    );
    setCompetitionAnyRecord(Boolean(p.competitionAnyRecord));
    setCompetitionAnyRecordBonusCredits(
      p.competitionAnyRecordBonusCredits !== undefined && p.competitionAnyRecordBonusCredits > 0
        ? String(Math.floor(p.competitionAnyRecordBonusCredits))
        : "",
    );
    setCompetitionElectiveCreditsEach(
      p.competitionElectiveCreditsEach !== undefined && p.competitionElectiveCreditsEach > 0
        ? String(Math.floor(p.competitionElectiveCreditsEach))
        : "",
    );
    setSelectedGraduationProjectKeys(p.graduationProjectKeys);
    setFilterTitleInput(p.filterTitle);
    setProgramKind(normalizeProgramKind(p.programKind));
    if (p.microMajorZcYear && /^\d{4}$/.test(p.microMajorZcYear.trim())) {
      setMicroMajorRosterYear(p.microMajorZcYear.trim());
    } else if (normalizeProgramKind(p.programKind) === "micro_major") {
      setMicroMajorRosterYear("2026");
    }
    setMicroMajorName(p.microMajorName ?? "");
    setFilterYear(String(p.filterYear ?? "").trim());
    setCompetitionCutoffDate(p.competitionCutoffDate ?? "");
    setCourseSemesterMax(p.courseSemesterMax ?? "");
    setPassingScoreMinInput(
      p.passingScoreMin !== undefined && Number.isFinite(p.passingScoreMin)
        ? String(Math.min(100, Math.max(1, Math.floor(p.passingScoreMin))))
        : "60",
    );
    setGraduationCreditMode(p.graduationCreditMode === "mode2" ? "mode2" : "mode1");
    setRequiredCourseCountMin(p.requiredCourseCountMin && p.requiredCourseCountMin > 0 ? String(p.requiredCourseCountMin) : "");
    if (p.graduationCreditMode === "mode2") {
      setMode2CreditsMin(p.requiredCreditsMin && p.requiredCreditsMin > 0 ? String(p.requiredCreditsMin) : "");
      setTotalCreditsMin("");
    } else {
      setMode2CreditsMin("");
      setTotalCreditsMin(p.requiredCreditsMin && p.requiredCreditsMin > 0 ? String(p.requiredCreditsMin) : "");
    }
  }

  async function exportCurrentResult() {
    if (!result.length) {
      setExportMsg("当前无筛选结果可导出");
      return;
    }
    setExportBusy(true);
    setExportMsg(null);
    try {
      const clean = (s: string) => s.replace(/[\\/:*?"<>|]/g, "_").trim();
      const title = clean(filterTitleInput.trim()) || "筛选结果";
      const year = clean(filterYear.trim());
      const fileName =
        year.length > 0 ? `${title}_${year}_结业名单.xlsx` : `${title}_结业名单.xlsx`;
      const selectedCompetitionsForExport = selectedCompetitions.map((name) => ({
        competitionName: name,
        category: competitionCategoryMap[name] ?? "required",
      }));
      const filterNote = buildFilterExportNote({
        courseCanonicalNames: selectedCanonicalNames,
        courseCodes: selectedCourseCodes,
        competitionNames: selectedCompetitions,
        selectedCompetitions: selectedCompetitionsForExport,
        graduationProjectKeys: selectedGraduationProjectKeys,
        filterTitle: filterTitleInput.trim(),
        filterYear: filterYear.trim(),
        programKind,
        competitionAnyRecord,
        competitionAnyRecordBonusCredits,
        competitionElectiveCreditsEach,
        graduationCreditMode,
        courseThresholdLogic: "OR",
        requiredCourseCountMin,
        electiveCourseCountMin: "",
        totalCreditsMin,
        mode2CreditsMin,
        electiveSpecificCreditsMin: "",
        competitionCutoffDate,
        courseSemesterMax,
        passingScoreMin: passingScoreLive,
        microMajorZcYear: programKind === "micro_major" ? microMajorRosterYear.trim() : undefined,
        microMajorName: programKind === "micro_major" ? microMajorName.trim() : undefined,
      });
      const selectedCoursesForBody =
        selectedCanonicalNames.length > 0
          ? selectedCanonicalNames.map((canonicalCourseName) => ({
              canonicalCourseName,
              category: courseCategoryMap[canonicalCourseName] ?? ("required" as const),
            }))
          : undefined;
      const r = await apiPostJson<{ ok: boolean; outputPath: string; rows: number }>("/api/v1/students/filter/export", {
        rows: result,
        savePath: exportSavePath.trim() || undefined,
        fileName,
        filterNote,
        exportDetail: true,
        filterExportContext: {
          programKind,
          microMajorZcYear: programKind === "micro_major" ? microMajorRosterYear.trim() : undefined,
          microMajorName: programKind === "micro_major" ? microMajorName.trim() : undefined,
          selectedCourses: selectedCoursesForBody,
          courseCanonicalNames: selectedCanonicalNames,
          courseCodes: selectedCourseCodes,
          selectedCompetitions: selectedCompetitionsForExport,
          competitionNames: selectedCompetitions,
          competitionAnyRecord,
          competitionCutoffDate: competitionCutoffDate.trim() || undefined,
          courseSemesterMax: courseSemesterMax.trim() || undefined,
          passingScoreMin: passingScoreLive,
        },
      });
      setExportMsg(`已导出 ${r.rows} 行，保存路径：${r.outputPath}`);
    } catch (e) {
      setExportMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setExportBusy(false);
    }
  }

  const selectedCoursesPreview = selectedCanonicalNames.map((name) => ({
    canonicalCourseName: name,
    category: courseCategoryMap[name] ?? "required",
    credits: coursesByCanonical.find((x) => x.canonicalCourseName === name)?.creditsMax ?? 0,
  }));
  const selectedRequiredCreditsTotal = selectedCoursesPreview
    .filter((x) => x.category === "required")
    .reduce((acc, x) => acc + x.credits, 0);
  const selectedElectiveCreditsTotal = selectedCoursesPreview
    .filter((x) => x.category === "elective")
    .reduce((acc, x) => acc + x.credits, 0);

  return (
    <>
      <h2>结业筛选流程</h2>
      <p className="small" style={{ maxWidth: "960px" }}>
        课程按<strong>中文课名（已去掉「1-」等序号前缀后合并）</strong>勾选，<strong>不绑定学期与课号</strong>：同一门课无论正式课号还是 SYN
        临时课号，只要课名归一后相同即合并为一项；学生在<strong>任意学期</strong>该课有一次<strong>达到及格线</strong>即算满足（默认 60 分，含「通过/合格/及格」文字仍视为通过）。多门课之间为<strong>且（AND）</strong>。竞赛多项为<strong>或（OR）</strong>；课块与赛块都选时再<strong>AND</strong>。可选用「只要有竞赛记录」代替逐项勾选赛名（竞赛记录数大于 0 即满足赛块）。可设<strong>竞赛截止日期</strong>与<strong>课程学期上限</strong>，用于届别结业时排除之后导入的竞赛或新课成绩。
      </p>
      <div className="card" style={{ maxWidth: "none" }}>
        <h4 style={{ color: "var(--sy-blue)", marginTop: 0 }}>历史筛选条件</h4>
        <p className="small" style={{ marginTop: 0 }}>
          每次点击「确认筛选」后，当前条件会写入数据库；相同条件会合并为一条并更新最近使用时间。点击下方条目可一键恢复勾选并再次筛选。
        </p>
        {filterHistory.length === 0 ? (
          <p className="small" style={{ color: "var(--sy-gray)" }}>
            暂无历史记录，完成一次筛选后会出现在此处。
          </p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: "0 0 0.75rem", maxHeight: "200px", overflow: "auto" }}>
            {filterHistory.map((it) => (
              <li
                key={it._id}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: "0.5rem",
                  padding: "0.35rem 0",
                  borderBottom: "1px solid var(--sy-border)",
                  fontSize: "0.9rem",
                }}
              >
                <span style={{ flex: "1 1 12rem" }}>
                  <strong>{historyDisplayTitle(it)}</strong>
                  <span className="small" style={{ display: "block", color: "var(--sy-gray)" }}>
                    最近使用 {fmtHistoryTime(it.lastUsedAt)}
                    {typeof it.useCount === "number" ? ` · 累计 ${it.useCount} 次` : ""}
                  </span>
                </span>
                <button type="button" disabled={busy} onClick={() => applyHistoryItem(it)}>
                  选用此项
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const p = payloadFromHistory(it);
                    if (!p) {
                      setErr("该历史记录无效");
                      return;
                    }
                    void runFilter(p);
                  }}
                >
                  选用并筛选
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy || historyDeletingId === it._id}
                  onClick={() => void deleteHistoryItem(it)}
                >
                  {historyDeletingId === it._id ? "删除中…" : "删除此项"}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="row" style={{ marginBottom: "0.75rem", justifyContent: "center", alignItems: "flex-end", flexWrap: "wrap", gap: "0.75rem" }}>
          <label className="field">
            微专业 / 产业教育项目
            <select
              value={programKind}
              onChange={(e) => {
                const v = e.target.value as ProgramKind;
                setProgramKind(v);
                if (v === "industry_education") {
                  setMicroMajorName("");
                  setMicroMajorOptions([]);
                }
              }}
              style={{ minWidth: "14rem" }}
            >
              <option value="industry_education">产业教育项目</option>
              <option value="micro_major">微专业</option>
            </select>
          </label>
          {programKind === "micro_major" && (
            <>
              <label className="field">
                ZC 年份（名单）
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  placeholder="如 2026"
                  value={microMajorRosterYear}
                  onChange={(e) => setMicroMajorRosterYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  style={{ width: "5.5rem" }}
                />
              </label>
              <label className="field">
                微专业（导入名单）
                <select
                  value={microMajorName}
                  onChange={(e) => setMicroMajorName(e.target.value)}
                  style={{ minWidth: "18rem" }}
                >
                  <option value="">{microMajorOptionsLoading ? "加载中…" : "请选择微专业"}</option>
                  {microMajorOptions.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <label className="field">
            筛选标题（用于历史筛选显示）
            <input
              value={filterTitleInput}
              onChange={(e) => setFilterTitleInput(e.target.value)}
              placeholder="例如：5G技术应用"
            />
          </label>
          <label className="field">
            年份（结业筛选标签，可任意填写）
            <input
              value={filterYear}
              onChange={(e) => setFilterYear(e.target.value)}
              placeholder="如：2026、2026春季、25届（可选）"
              maxLength={64}
              style={{ minWidth: "12rem" }}
            />
          </label>
        </div>
        {programKind === "micro_major" && (
          <p className="small" style={{ marginTop: 0, marginBottom: "0.75rem", color: "var(--sy-gray)", maxWidth: "960px" }}>
            微专业模式下，筛选结果<strong>仅包含</strong>导入名单中该 ZC 年份且该专业名称的学生；可再叠加左侧课程/竞赛条件。若<strong>不勾选</strong>任何课程与竞赛，则返回该名单中的<strong>全部</strong>学生（请使用模式1；模式2 必须勾选课程）。
          </p>
        )}
        <div className="row" style={{ marginBottom: "0.35rem", alignItems: "flex-end", flexWrap: "wrap", gap: "0.75rem" }}>
          <label className="field" style={{ flex: "1 1 14rem" }}>
            竞赛截止日期（可空）
            <input
              value={competitionCutoffDate}
              onChange={(e) => setCompetitionCutoffDate(e.target.value)}
              placeholder="如 2025-06-30"
            />
          </label>
          <label className="field" style={{ flex: "1 1 14rem" }}>
            课程学期上限（可空）
            <input
              value={courseSemesterMax}
              onChange={(e) => setCourseSemesterMax(e.target.value)}
              placeholder="如 2025春季"
            />
          </label>
          <label className="field" style={{ flex: "0 1 8rem" }}>
            及格分数线
            <input
              value={passingScoreMinInput}
              onChange={(e) => setPassingScoreMinInput(e.target.value)}
              placeholder="60"
            />
          </label>
        </div>
        <p className="small" style={{ marginTop: 0, marginBottom: "0.75rem", color: "var(--sy-gray)", maxWidth: "960px" }}>
          竞赛截止日期：仅统计该日及以前（按库内竞赛时间的日期部分比较）。课程学期上限：仅统计不晚于该学期的选课记录（与开课目录中的学期文案一致，如「2025春季」）。及格线默认 60；含「通过/合格/及格」的成绩文字仍视为通过。
        </p>
        {err && <div className="msg err">{err}</div>}
        <div className="two-col">
          <div>
            <div className="row" style={{ marginBottom: "0.5rem", alignItems: "flex-end", flexWrap: "wrap", gap: "0.5rem" }}>
              <label className="field" style={{ flex: "1 1 18rem" }}>
                课程搜索
                <input value={courseSearch} onChange={(e) => setCourseSearch(e.target.value)} placeholder="课程编号 / 名称 / 学期" />
              </label>
              <button type="button" onClick={() => setCourseSearchActive(courseSearch)}>
                搜索课程
              </button>
            </div>
            <h4 style={{ color: "var(--sy-blue)" }}>勾选课程（按中文课名归一，任意学期及格即可）</h4>
            <div style={{ maxHeight: "260px", overflow: "auto", border: "1px solid var(--sy-border)", borderRadius: "8px", padding: "0.5rem" }}>
          {coursesByCanonical.map((c) => {
            const checked = selectedCanonicalNames.includes(c.canonicalCourseName);
            const semHint =
              c.semesters.length > 3
                ? `${c.semesters.slice(0, 3).join("、")} 等${c.semesters.length}个学期`
                : c.semesters.join("、");
            const codesHint =
              c.courseCodes.length > 2
                ? `${c.courseCodes.slice(0, 2).join("、")} 等${c.courseCodes.length}个课号`
                : c.courseCodes.join("、");
            return (
              <label key={c.canonicalCourseName} style={{ display: "block", marginBottom: "0.35rem", fontSize: "0.9rem" }}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => {
                    setSelectedCourseCodes([]);
                    setSelectedCanonicalNames((prev) =>
                      e.target.checked
                        ? [...prev, c.canonicalCourseName]
                        : prev.filter((k) => k !== c.canonicalCourseName),
                    );
                    if (!e.target.checked) {
                      setCourseCategoryMap((prev) => {
                        const { [c.canonicalCourseName]: _drop, ...rest } = prev;
                        return rest;
                      });
                    } else {
                      setCourseCategoryMap((prev) => ({ ...prev, [c.canonicalCourseName]: prev[c.canonicalCourseName] ?? "required" }));
                    }
                  }}
                />{" "}
                <strong>{c.canonicalCourseName}</strong>
                <span className="small" style={{ marginLeft: "0.75rem", color: "var(--sy-gray)" }}>
                  学分：{c.creditsMax || 0}
                </span>
                {checked && (
                  <span style={{ marginLeft: "0.75rem" }}>
                    <label style={{ marginRight: "0.5rem" }}>
                      <input
                        type="radio"
                        name={`cat-${c.canonicalCourseName}`}
                        checked={(courseCategoryMap[c.canonicalCourseName] ?? "required") === "required"}
                        onChange={() => setCourseCategoryMap((prev) => ({ ...prev, [c.canonicalCourseName]: "required" }))}
                      />{" "}
                      必修
                    </label>
                    <label>
                      <input
                        type="radio"
                        name={`cat-${c.canonicalCourseName}`}
                        checked={(courseCategoryMap[c.canonicalCourseName] ?? "required") === "elective"}
                        onChange={() => setCourseCategoryMap((prev) => ({ ...prev, [c.canonicalCourseName]: "elective" }))}
                      />{" "}
                      选修
                    </label>
                  </span>
                )}
                <span className="small" style={{ display: "block", marginLeft: "1.35rem", color: "var(--sy-gray)" }}>
                  曾开课学期：{semHint || "—"}；库内课号：{codesHint || "—"}（筛选不按学期/课号，仅按课名）
                </span>
              </label>
            );
          })}
            </div>
          </div>
          <div>
            <h4 style={{ color: "var(--sy-blue)", marginTop: "0.2rem" }}>学分与修读门数要求</h4>
            <div style={{ marginBottom: "0.65rem" }}>
              <label style={{ display: "block", marginBottom: "0.35rem", fontWeight: 600, fontSize: "0.95rem" }}>学分判定模式</label>
              <label style={{ display: "block", marginBottom: "0.25rem", fontSize: "0.9rem" }}>
                <input
                  type="radio"
                  name="graduation-credit-mode"
                  checked={graduationCreditMode === "mode1"}
                  onChange={() => setGraduationCreditMode("mode1")}
                />{" "}
                模式1：只有必修课（或按文档仅使用「必修门数 OR 总学分」口径）
              </label>
              <label style={{ display: "block", fontSize: "0.9rem" }}>
                <input
                  type="radio"
                  name="graduation-credit-mode"
                  checked={graduationCreditMode === "mode2"}
                  onChange={() => setGraduationCreditMode("mode2")}
                />{" "}
                模式2：必修 + 选修，仅按总学分
              </label>
            </div>
            {graduationCreditMode === "mode1" ? (
              <>
                <p className="small" style={{ marginTop: 0, color: "var(--sy-gray)", lineHeight: 1.5 }}>
                  与结业条件表中「总学分 N 学分结业」一致：总学分指勾选课程里<strong>已及格</strong>学分的合计（必修环节 + 选修环节，与结果表「总学分」列同口径）。「必修课程完成门数」与「总学分要求」之间<strong>固定为 OR（或者）</strong>。左侧若标有选修课，仍须各门均有及格记录（与原先全选须全及格一致）；任选几门、选修学分下限等进阶项已收起到本模式之外。
                </p>
                <div className="row" style={{ marginBottom: "0.5rem" }}>
                  <label className="field">
                    必修课程完成门数（可空）
                    <input value={requiredCourseCountMin} onChange={(e) => setRequiredCourseCountMin(e.target.value)} placeholder="如 3" />
                  </label>
                  <label className="field">
                    与「总学分合计」关系（固定）
                    <input readOnly value="或者（OR）" style={{ background: "var(--sy-border, #eee)" }} />
                  </label>
                </div>
                <div className="row" style={{ marginBottom: "0.5rem" }}>
                  <label className="field" style={{ flex: "1 1 16rem" }}>
                    总学分要求（必修+选修已及格合计，可空）
                    <input
                      value={totalCreditsMin}
                      onChange={(e) => setTotalCreditsMin(e.target.value)}
                      placeholder="如文档「总学分 8 学分结业」填 8"
                    />
                  </label>
                </div>
              </>
            ) : (
              <>
                <p className="small" style={{ marginTop: 0, color: "var(--sy-gray)", lineHeight: 1.5 }}>
                  适用于左侧<strong>同时</strong>存在「必修」与「选修」勾选的情况。库中先筛出<strong>所有必修课均已任意学期及格</strong>的学生，再在这些学生中，按勾选课程中<strong>已及格</strong>的必修学分与选修学分<strong>加总</strong>，并加上下方「竞赛计入模式2总学分」的规则（若有），与门槛 m 比较；与结果表「总学分」列同口径。往届已结业等其它条件不变。
                </p>
                <div className="row" style={{ marginBottom: "0.5rem" }}>
                  <label className="field" style={{ flex: "1 1 16rem" }}>
                    总学分门槛 m（必修已及格学分 + 选修已及格学分合计须 ≥ m）
                    <input
                      value={mode2CreditsMin}
                      onChange={(e) => setMode2CreditsMin(e.target.value)}
                      placeholder="如 10"
                    />
                  </label>
                </div>
              </>
            )}
          </div>
        </div>
        <div className="two-col" style={{ marginTop: "0.75rem" }}>
          <div>
            <h4 style={{ color: "var(--sy-blue)", marginTop: "0.2rem" }}>往届已结业过滤</h4>
            <label className="field" style={{ display: "block" }}>
              排除哪些项目的已结业学生（可多选）
            </label>
            <div style={{ maxHeight: "220px", overflow: "auto", border: "1px solid var(--sy-border)", borderRadius: "8px", padding: "0.5rem" }}>
              {graduationProjects.map((p) => (
                <label key={p.projectKey} style={{ display: "block", marginBottom: "0.25rem", fontSize: "0.9rem" }}>
                  <input
                    type="checkbox"
                    checked={selectedGraduationProjectKeys.includes(p.projectKey)}
                    onChange={(e) => {
                      setSelectedGraduationProjectKeys((prev) =>
                        e.target.checked ? [...prev, p.projectKey] : prev.filter((k) => k !== p.projectKey),
                      );
                    }}
                  />{" "}
                  {p.projectYear} · {p.projectName}
                </label>
              ))}
            </div>
            <p className="small" style={{ marginTop: "0.35rem", color: "var(--sy-gray)" }}>
              若选择了项目，命中该项目“已结业”标记的学生会从筛选结果中剔除，并在下方展示被剔除名单。
            </p>
          </div>
          <div className="card" style={{ marginTop: 0, marginBottom: 0 }}>
            <h4 style={{ color: "var(--sy-blue)", marginTop: 0, fontSize: "1.05rem" }}>已选择条件（实时）</h4>
            <div style={{ marginTop: 0, marginBottom: "0.5rem", color: "#1f2f47", lineHeight: 1.55 }}>
              <div style={{ fontSize: "0.92rem", fontWeight: 600 }}>已选课程 {selectedCoursesPreview.length} 门</div>
              <div style={{ fontSize: "0.9rem", marginTop: "0.2rem" }}>（必修学分 {selectedRequiredCreditsTotal}，</div>
              <div style={{ fontSize: "0.9rem" }}>选修学分 {selectedElectiveCreditsTotal}，</div>
              <div style={{ fontSize: "0.9rem" }}>总学分 {selectedRequiredCreditsTotal + selectedElectiveCreditsTotal}）</div>
            </div>
            <div style={{ color: "#33435c", fontSize: "0.9rem", lineHeight: 1.6 }}>
              <strong>课程条件：</strong>
              {selectedCoursesPreview.length === 0
                ? "未选择"
                : selectedCoursesPreview.map((x) => `${x.canonicalCourseName}[${x.category === "required" ? "必修" : "选修"}]`).join("；")}
            </div>
            <div style={{ color: "#33435c", fontSize: "0.9rem", marginTop: "0.35rem", lineHeight: 1.6 }}>
              <strong>竞赛条件：</strong>
              {competitionAnyRecord ? (
                <>
                  任意竞赛记录（截止日内记录数 &gt; 0）
                  {Number(competitionAnyRecordBonusCredits) > 0 && graduationCreditMode === "mode2" ? (
                    <span>
                      ；模式2 总学分另 +{competitionAnyRecordBonusCredits}
                    </span>
                  ) : null}
                </>
              ) : selectedCompetitions.length > 0 ? (
                <>
                  已选 {selectedCompetitions.length} 项：必修赛名须满足其一（OR）；选修赛名不参与赛块硬性筛选
                  {Number(competitionElectiveCreditsEach) > 0 && graduationCreditMode === "mode2" ? (
                    <span>；选修赛命中每项 +{competitionElectiveCreditsEach}（模式2 总学分）</span>
                  ) : null}
                </>
              ) : (
                "未选择"
              )}
            </div>
            <div style={{ color: "#33435c", fontSize: "0.9rem", marginTop: "0.35rem", lineHeight: 1.6 }}>
              <strong>往届已结业排除：</strong>
              {selectedGraduationProjectKeys.length === 0
                ? "未选择（不排除）"
                : describeGraduationExclusion(selectedGraduationProjectKeys)}
            </div>
            <div style={{ color: "#33435c", fontSize: "0.9rem", marginTop: "0.35rem", lineHeight: 1.6 }}>
              <div><strong>门数/学分条件（与后端判定一致）：</strong></div>
              {graduationCreditMode === "mode1" ? (
                <>
                  <div>
                    模式1：必修门数≥{requiredCourseCountMin || "未设"} <strong>OR（固定）</strong> 总学分（必修+选修已及格合计）≥
                    {totalCreditsMin || "未设"}
                  </div>
                  <div className="small" style={{ color: "var(--sy-gray)" }}>
                    左侧勾选的多门课在课块上仍为 AND；选修未设「任选几门」时须每门均有及格记录。
                  </div>
                </>
              ) : (
                <div>
                  模式2：全部必修课须及格；总学分（课内已及格必修+选修，另含竞赛按规则加分）≥{mode2CreditsMin || "未设"}
                </div>
              )}
            </div>
            <div style={{ color: "#33435c", fontSize: "0.9rem", marginTop: "0.35rem", lineHeight: 1.6 }}>
              <div><strong>时间与阈值条件：</strong></div>
              <div>竞赛截止日期：{competitionCutoffDate.trim() || "未设"}</div>
              <div>课程学期上限：{courseSemesterMax.trim() || "未设"}</div>
              <div>及格分数线：{passingScoreLive} 分</div>
            </div>
            <div style={{ marginTop: "0.8rem" }}>
              <button type="button" disabled={busy} onClick={() => void runFilter()}>
                {busy
                  ? "提交中…"
                  : `提交确认筛选，加在 ${historyDisplayTitle({
                      filterTitle: filterTitleInput.trim(),
                      filterYear,
                      courseCanonicalNames: selectedCanonicalNames,
                      courseCodes: selectedCourseCodes,
                      competitionNames: selectedCompetitions,
                      graduationProjectKeys: selectedGraduationProjectKeys,
                      programKind,
                      extended: {
                        competitionAnyRecord,
                        competitionCutoffYmd: competitionCutoffDate.trim(),
                        courseSemesterMax: courseSemesterMax.trim(),
                        passingScoreMin: passingScoreLive,
                        selectedCompetitions: selectedCompetitions.map((n) => ({
                          competitionName: n,
                          category: competitionCategoryMap[n] ?? "required",
                        })),
                        competitionAnyRecordBonusCredits: Number(competitionAnyRecordBonusCredits) || undefined,
                        competitionElectiveCreditsEach: Number(competitionElectiveCreditsEach) || undefined,
                      },
                      _id: "preview",
                    })}`}
              </button>
            </div>
          </div>
        </div>
        <div style={{ marginTop: "0.75rem" }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "0.75rem 1rem",
              marginTop: 0,
              marginBottom: "0.35rem",
            }}
          >
            <h4 style={{ color: "var(--sy-blue)", margin: 0 }}>勾选需要具备的竞赛</h4>
            <label className="small" style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={competitionAnyRecord}
                onChange={(e) => setCompetitionAnyRecord(e.target.checked)}
              />
              只要有竞赛记录即可（无需勾选具体赛名，竞赛记录数 &gt; 0）
            </label>
            <label className="small" style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
              <span>模式2 总学分另加</span>
              <input
                value={competitionAnyRecordBonusCredits}
                onChange={(e) => setCompetitionAnyRecordBonusCredits(e.target.value)}
                placeholder="x"
                disabled={!competitionAnyRecord}
                style={{ width: "3.5rem" }}
              />
              <span>（仅当勾选左侧「任意竞赛」且为模式2：有任意一条截止日内竞赛记录则在总学分上加 x）</span>
            </label>
          </div>
          <p className="small" style={{ marginTop: 0, marginBottom: "0.5rem", color: "var(--sy-gray)" }}>
            勾选「任意竞赛」时，赛块仅判断是否存在任意获奖/竞赛记录；下方赛名列表不参与硬性筛选（可与课程条件组合，仍为 AND）。选修赛名与每项加分见下方。
          </p>
          <div className="row" style={{ marginBottom: "0.5rem", alignItems: "flex-end", flexWrap: "wrap", gap: "0.75rem" }}>
            <label className="field" style={{ flex: "1 1 14rem", minWidth: "12rem" }}>
              竞赛搜索
              <input
                value={compSearch}
                onChange={(e) => setCompSearch(e.target.value)}
                placeholder="关键字过滤竞赛名称"
                disabled={competitionAnyRecord}
                style={{ minWidth: "16rem", width: "100%" }}
              />
            </label>
            <label className="field" style={{ flex: "1 1 18rem", minWidth: "14rem" }}>
              每项选修赛名命中计入总学分（模式2，正数）
              <input
                value={competitionElectiveCreditsEach}
                onChange={(e) => setCompetitionElectiveCreditsEach(e.target.value)}
                placeholder="如 2 表示每命中一项选修赛名 +2"
              />
            </label>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center", marginBottom: "0.5rem" }}>
            <button
              type="button"
              disabled={competitionAnyRecord || competitionsFiltered.length === 0}
              title="将当前搜索下列出的竞赛全部勾选，并标为必修（与已选合并）"
              onClick={() => {
                setSelectedCompetitions((prev) => {
                  const next = new Set([...prev, ...competitionsFiltered]);
                  return competitionsAll.filter((n) => next.has(n));
                });
                setCompetitionCategoryMap((prev) => {
                  const o = { ...prev };
                  for (const n of competitionsFiltered) o[n] = "required";
                  return o;
                });
              }}
            >
              全选（必修）
            </button>
            <button
              type="button"
              disabled={competitionAnyRecord || competitionsFiltered.length === 0}
              title="将当前搜索下列出的竞赛全部勾选，并标为选修（与已选合并）"
              onClick={() => {
                setSelectedCompetitions((prev) => {
                  const next = new Set([...prev, ...competitionsFiltered]);
                  return competitionsAll.filter((n) => next.has(n));
                });
                setCompetitionCategoryMap((prev) => {
                  const o = { ...prev };
                  for (const n of competitionsFiltered) o[n] = "elective";
                  return o;
                });
              }}
            >
              全选（选修）
            </button>
            <button
              type="button"
              disabled={
                competitionAnyRecord ||
                competitionsFiltered.length === 0 ||
                !selectedCompetitions.some((n) => competitionsFiltered.includes(n))
              }
              title="仅取消当前搜索下列表中已勾选的竞赛，其它已选保留"
              onClick={() => {
                const drop = new Set(competitionsFiltered);
                setSelectedCompetitions((prev) => prev.filter((n) => !drop.has(n)));
                setCompetitionCategoryMap((prev) => {
                  const o = { ...prev };
                  for (const n of competitionsFiltered) delete o[n];
                  return o;
                });
              }}
            >
              取消当前列表
            </button>
          </div>
          <div
            style={{
              maxHeight: "220px",
              overflow: "auto",
              border: "1px solid var(--sy-border)",
              borderRadius: "8px",
              padding: "0.5rem",
            }}
          >
            {competitionsFiltered.map((name) => {
              const checked = selectedCompetitions.includes(name);
              return (
                <div
                  key={name}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: "0.35rem",
                    marginBottom: "0.35rem",
                    fontSize: "0.9rem",
                    opacity: competitionAnyRecord ? 0.55 : 1,
                  }}
                >
                  <label style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}>
                    <input
                      type="checkbox"
                      disabled={competitionAnyRecord}
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedCompetitions((prev) =>
                            [...new Set([...prev, name])].sort((a, b) => a.localeCompare(b, "zh-CN")),
                          );
                          setCompetitionCategoryMap((prev) => ({
                            ...prev,
                            [name]: prev[name] ?? "required",
                          }));
                        } else {
                          setSelectedCompetitions((prev) => prev.filter((x) => x !== name));
                          setCompetitionCategoryMap((prev) => {
                            const { [name]: _d, ...rest } = prev;
                            return rest;
                          });
                        }
                      }}
                    />
                    <strong>{name}</strong>
                  </label>
                  {checked && !competitionAnyRecord && (
                    <span style={{ marginLeft: "0.25rem" }}>
                      <label style={{ marginRight: "0.5rem" }}>
                        <input
                          type="radio"
                          name={`comp-cat-${name}`}
                          checked={(competitionCategoryMap[name] ?? "required") === "required"}
                          onChange={() => setCompetitionCategoryMap((prev) => ({ ...prev, [name]: "required" }))}
                        />{" "}
                        必修
                      </label>
                      <label>
                        <input
                          type="radio"
                          name={`comp-cat-${name}`}
                          checked={(competitionCategoryMap[name] ?? "required") === "elective"}
                          onChange={() => setCompetitionCategoryMap((prev) => ({ ...prev, [name]: "elective" }))}
                        />{" "}
                        选修
                      </label>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div style={{ marginTop: "0.2rem" }} />
      </div>
      <h3 style={{ color: "var(--sy-blue)" }}>筛选结果（{result.length} 人）</h3>
      <div className="card" style={{ maxWidth: "none" }}>
        <div className="row" style={{ marginBottom: "0.75rem" }}>
          <label className="field" style={{ flex: 1 }}>
            导出 Excel 保存路径（可选，留空默认项目 exports 目录）
            <input
              value={exportSavePath}
              onChange={(e) => setExportSavePath(e.target.value)}
              placeholder="如 D:\\exports\\筛选结果.xlsx"
            />
          </label>
          <button type="button" disabled={exportBusy || !result.length} onClick={() => void exportCurrentResult()}>
            {exportBusy ? "导出中…" : "导出筛选结果 Excel"}
          </button>
        </div>
        {exportMsg && <div className="msg info">{exportMsg}</div>}
        <div style={{ overflowX: "auto" }}>
          <table className="data">
            <thead>
              <tr>
                <th>学号</th>
                <th>姓名</th>
                <th>班级</th>
                <th>课程记录数</th>
                <th>竞赛记录数</th>
                <th>必修门数</th>
                <th>选修门数</th>
                <th>必修学分</th>
                <th>选修学分</th>
                <th>总学分</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {result.map((s) => (
                <tr key={s._id}>
                  <td>{s._id}</td>
                  <td>{s.name ?? "—"}</td>
                  <td>{s.majorClass ?? "—"}</td>
                  <td>{s.courseCount ?? 0}</td>
                  <td>{s.awardCount ?? 0}</td>
                  <td>{s.requiredPassedCourseCount ?? 0}</td>
                  <td>{s.electivePassedCourseCount ?? 0}</td>
                  <td>{s.requiredPassedCredits ?? 0}</td>
                  <td>{s.electivePassedCredits ?? 0}</td>
                  <td>{s.totalPassedCredits ?? 0}</td>
                  <td>
                    <Link to={`/app/students/${encodeURIComponent(s._id)}`} state={{ backTo: "/app/report" }}>
                      详情
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {selectedGraduationProjectKeys.length > 0 && (
        <>
          <h3 style={{ color: "var(--sy-blue)" }}>被过滤掉名单（{filteredOut.length} 人）</h3>
          <div className="card" style={{ maxWidth: "none" }}>
            <div style={{ overflowX: "auto" }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>学号</th>
                    <th>姓名</th>
                    <th>班级</th>
                    <th>课程记录数</th>
                    <th>竞赛记录数</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filteredOut.map((s) => (
                    <tr key={s._id}>
                      <td>{s._id}</td>
                      <td>{s.name ?? "—"}</td>
                      <td>{s.majorClass ?? "—"}</td>
                      <td>{s.courseCount ?? 0}</td>
                      <td>{s.awardCount ?? 0}</td>
                      <td>
                        <Link to={`/app/students/${encodeURIComponent(s._id)}`} state={{ backTo: "/app/report" }}>
                      详情
                    </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}
