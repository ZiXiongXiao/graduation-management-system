import { useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { apiGet, apiPostMultipart } from "../api/client";
import { loadSession } from "../session";

type DocTypesRes = {
  documentTypes: { value: string; label: string; requiresSemester: boolean }[];
};

const DOC_GRADUATION = "GRADUATED_STUDENTS_PROJECT_LIST" as const;
const DOC_MICRO_MAJOR = "MICRO_MAJOR_ROSTER_EXPORT" as const;
/** 成绩导入默认：拆分后的单课 xlsx（与 document-types 列表第一项一致） */
const DOC_COURSE_SINGLE_DEFAULT = "COURSE_GRADEBOOK_SINGLE" as const;

const SEPARATE_IMPORT_DOC_TYPES = new Set<string>([DOC_GRADUATION, DOC_MICRO_MAJOR]);

const GRADUATION_IMPORT_MODES = {
  SINGLE_PROJECT: "SINGLE_PROJECT",
  MULTI_SHEET_PROJECTS: "MULTI_SHEET_PROJECTS",
} as const;

/** 结业届别：如 2023-24 或 2023-2024（写入 projectKey，可与后端校验一致） */
const GRADUATION_YEAR_PATTERN = /^(\d{4}-\d{2}|\d{4}-\d{4})$/;

/** 从文件名推断届别与项目名，如 `5G技术应用-23-24.xlsx` → 2023-24 */
function inferFromGraduationFilename(name: string): { year: string | null; project: string } {
  const base = name.replace(/\.xlsx$/i, "").trim();
  const m = base.match(/^(.+?)[-－—](\d{2})[-－—](\d{2})$/);
  if (m) {
    const yy1 = m[2]!;
    const yy2 = m[3]!;
    const century = yy1 >= "50" ? "19" : "20";
    const yKey = `${century}${yy1}-${yy2}`;
    return GRADUATION_YEAR_PATTERN.test(yKey) ? { year: yKey, project: m[1]!.trim() } : { year: null, project: m[1]!.trim() };
  }
  return { year: null, project: base };
}

export default function ImportPage() {
  const u = loadSession();
  if (!u) return <Navigate to="/login" replace />;

  const courseFileRef = useRef<HTMLInputElement>(null);
  const graduationFileRef = useRef<HTMLInputElement>(null);
  const microMajorFileRef = useRef<HTMLInputElement>(null);

  const [types, setTypes] = useState<DocTypesRes["documentTypes"]>([]);
  /** 与后端一致：「四位年份 + 春季/秋季」，例如 2026春季 */
  const [semesterYear, setSemesterYear] = useState("2026");
  const [semesterSeason, setSemesterSeason] = useState<"春季" | "秋季">("秋季");
  const [courseDocType, setCourseDocType] = useState("COURSE_GRADEBOOK_SINGLE");
  const [sheetName, setSheetName] = useState("");

  const [graduationYear, setGraduationYear] = useState("2024-25");
  const [graduationImportMode, setGraduationImportMode] = useState<
    (typeof GRADUATION_IMPORT_MODES)[keyof typeof GRADUATION_IMPORT_MODES]
  >(GRADUATION_IMPORT_MODES.SINGLE_PROJECT);
  const [graduationProjectName, setGraduationProjectName] = useState("");

  const [courseMsg, setCourseMsg] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);
  const [graduationMsg, setGraduationMsg] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);
  const [microMajorMsg, setMicroMajorMsg] = useState<{ kind: "ok" | "err" | "info"; text: string } | null>(null);
  const [courseBusy, setCourseBusy] = useState(false);
  const [graduationBusy, setGraduationBusy] = useState(false);
  const [microMajorBusy, setMicroMajorBusy] = useState(false);
  const [batches, setBatches] = useState<
    Array<{ createdAt?: string; documentType?: string; semester?: string; filename?: string; batchId?: string }>
  >([]);

  useEffect(() => {
    void apiGet<DocTypesRes>("/api/v1/import/document-types").then((r) => {
      const list = r.documentTypes ?? [];
      setTypes(list);
      const defaultCourse =
        list.find((t) => t.value === DOC_COURSE_SINGLE_DEFAULT) ??
        list.find((t) => !SEPARATE_IMPORT_DOC_TYPES.has(t.value));
      if (defaultCourse) setCourseDocType(defaultCourse.value);
    });
  }, []);
  useEffect(() => {
    void apiGet<{ ok: boolean; batches: typeof batches }>("/api/v1/import/batches?limit=25")
      .then((r) => setBatches(r.batches ?? []))
      .catch(() => {
        /* 列表失败不阻断 */
      });
  }, []);

  async function refreshBatches() {
    try {
      const r = await apiGet<{ ok: boolean; batches: typeof batches }>("/api/v1/import/batches?limit=25");
      setBatches(r.batches ?? []);
    } catch {
      /* ignore */
    }
  }

  const courseTypes = types.filter((t) => !SEPARATE_IMPORT_DOC_TYPES.has(t.value));
  const needsSemester = types.find((t) => t.value === courseDocType)?.requiresSemester ?? true;
  const graduationNeedsProjectName =
    graduationImportMode === GRADUATION_IMPORT_MODES.SINGLE_PROJECT;

  const courseSemester =
    needsSemester ? `${semesterYear.trim()}${semesterSeason}` : "";

  async function onSubmitCourse(e: React.FormEvent) {
    e.preventDefault();
    setCourseMsg(null);
    const files = Array.from(courseFileRef.current?.files ?? []).filter((f) => f.size > 0);
    if (!files.length) {
      setCourseMsg({ kind: "err", text: "请选择至少一个 xlsx 文件" });
      return;
    }
    if (needsSemester) {
      const y = semesterYear.trim();
      if (!/^\d{4}$/.test(y)) {
        setCourseMsg({ kind: "err", text: "选课学期年份请填写四位数字，例如 2026" });
        return;
      }
      const yi = Number(y);
      if (yi < 2000 || yi > 2099) {
        setCourseMsg({ kind: "err", text: "选课学期年份请在 2000–2099 范围内" });
        return;
      }
    }
    setCourseBusy(true);
    try {
      const importBatch = `web_course_${Date.now().toString(36)}`;
      const results: Array<{ filename: string; response?: unknown; error?: string }> = [];
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("documentType", courseDocType);
        fd.append("importBatch", importBatch);
        if (needsSemester) fd.append("semester", courseSemester);
        if (sheetName.trim() && courseDocType === "COURSE_GRADEBOOK_SINGLE") {
          fd.append("sheetName", sheetName.trim());
        }
        fd.append("fileStem", file.name.replace(/\.xlsx$/i, ""));
        try {
          const res = await apiPostMultipart<Record<string, unknown>>("/api/v1/import/xlsx", fd);
          results.push({ filename: file.name, response: res });
        } catch (err) {
          results.push({ filename: file.name, error: err instanceof Error ? err.message : String(err) });
        }
      }
      const success = results.filter((r) => !r.error).length;
      const failed = results.length - success;
      setCourseMsg({
        kind: failed ? "info" : "ok",
        text: JSON.stringify({ importBatch, totalFiles: files.length, success, failed, results }, null, 2),
      });
      void refreshBatches();
    } catch (err) {
      setCourseMsg({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setCourseBusy(false);
    }
  }

  async function onSubmitGraduation(e: React.FormEvent) {
    e.preventDefault();
    setGraduationMsg(null);
    const files = Array.from(graduationFileRef.current?.files ?? []).filter((f) => f.size > 0);
    if (!files.length) {
      setGraduationMsg({ kind: "err", text: "请选择至少一个 xlsx 文件" });
      return;
    }
    const gy = graduationYear.trim();
    if (!gy) {
      setGraduationMsg({ kind: "err", text: "请填写结业届别（年份）" });
      return;
    }
    if (!GRADUATION_YEAR_PATTERN.test(gy)) {
      setGraduationMsg({
        kind: "err",
        text: "结业届别格式应为 2023-24 或 2023-2024（四位-两位或四位-四位数字）",
      });
      return;
    }
    if (graduationNeedsProjectName && !graduationProjectName.trim()) {
      setGraduationMsg({ kind: "err", text: "单项目导入模式下请填写结业项目名称，或从文件名自动识别（选文件后会尝试填充）" });
      return;
    }
    setGraduationBusy(true);
    try {
      const importBatch = `web_grad_${Date.now().toString(36)}`;
      const results: Array<{ filename: string; response?: unknown; error?: string }> = [];
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("documentType", DOC_GRADUATION);
        fd.append("importBatch", importBatch);
        fd.append("graduationYear", gy);
        fd.append("graduationImportMode", graduationImportMode);
        if (graduationProjectName.trim()) {
          fd.append("graduationProjectName", graduationProjectName.trim());
        }
        fd.append("fileStem", file.name.replace(/\.xlsx$/i, ""));
        try {
          const res = await apiPostMultipart<Record<string, unknown>>("/api/v1/import/xlsx", fd);
          results.push({ filename: file.name, response: res });
        } catch (err) {
          results.push({ filename: file.name, error: err instanceof Error ? err.message : String(err) });
        }
      }
      const success = results.filter((r) => !r.error).length;
      const failed = results.length - success;
      setGraduationMsg({
        kind: failed ? "info" : "ok",
        text: JSON.stringify({ importBatch, totalFiles: files.length, success, failed, results }, null, 2),
      });
      void refreshBatches();
    } catch (err) {
      setGraduationMsg({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setGraduationBusy(false);
    }
  }

  function onGraduationFilesPicked() {
    const files = Array.from(graduationFileRef.current?.files ?? []);
    if (!files.length) return;
    const first = files[0]?.name ?? "";
    const { year, project } = inferFromGraduationFilename(first);
    if (year) setGraduationYear(year);
    if (project && graduationImportMode === GRADUATION_IMPORT_MODES.SINGLE_PROJECT) {
      setGraduationProjectName((prev) => (prev.trim() ? prev : project));
    }
  }

  async function onSubmitMicroMajor(e: React.FormEvent) {
    e.preventDefault();
    setMicroMajorMsg(null);
    const files = Array.from(microMajorFileRef.current?.files ?? []).filter((f) => f.size > 0);
    if (!files.length) {
      setMicroMajorMsg({ kind: "err", text: "请选择至少一个 xlsx 文件" });
      return;
    }
    setMicroMajorBusy(true);
    try {
      const importBatch = `web_micro_${Date.now().toString(36)}`;
      const results: Array<{ filename: string; response?: unknown; error?: string }> = [];
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("documentType", DOC_MICRO_MAJOR);
        fd.append("importBatch", importBatch);
        fd.append("fileStem", file.name.replace(/\.xlsx$/i, ""));
        try {
          const res = await apiPostMultipart<Record<string, unknown>>("/api/v1/import/xlsx", fd);
          results.push({ filename: file.name, response: res });
        } catch (err) {
          results.push({ filename: file.name, error: err instanceof Error ? err.message : String(err) });
        }
      }
      const success = results.filter((r) => !r.error).length;
      const failed = results.length - success;
      setMicroMajorMsg({
        kind: failed ? "info" : "ok",
        text: JSON.stringify({ importBatch, totalFiles: files.length, success, failed, results }, null, 2),
      });
      void refreshBatches();
    } catch (err) {
      setMicroMajorMsg({ kind: "err", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setMicroMajorBusy(false);
    }
  }

  return (
    <>
      <h2>数据导入</h2>
      <p className="small" style={{ maxWidth: "960px" }}>
        与 Streamlit「数据导入」对应：调用 <code>POST /api/v1/import/xlsx</code>。成绩/竞赛、往届已结业与微专业学籍名单分开展示，避免参数混用。
      </p>

      <div className="two-col">
        <div className="card" style={{ marginBottom: "1.25rem", maxWidth: "none" }}>
          <h3 style={{ color: "var(--sy-blue)", marginTop: 0 }}>成绩与竞赛类导入</h3>
          <form onSubmit={(ev) => void onSubmitCourse(ev)}>
            <div className="row" style={{ marginBottom: needsSemester ? "0.35rem" : "0.75rem" }}>
              <label className="field">
                文档类型
                <select
                  value={courseTypes.some((t) => t.value === courseDocType) ? courseDocType : (courseTypes[0]?.value ?? "")}
                  onChange={(e) => setCourseDocType(e.target.value)}
                >
                  {courseTypes.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              {needsSemester && (
                <>
                  <label className="field">
                    选课学期 · 年份
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={4}
                      placeholder="例如 2026"
                      value={semesterYear}
                      onChange={(e) => setSemesterYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      style={{ width: "6.5rem" }}
                    />
                  </label>
                  <label className="field">
                    春季 / 秋季
                    <select value={semesterSeason} onChange={(e) => setSemesterSeason(e.target.value as "春季" | "秋季")}>
                      <option value="秋季">秋季</option>
                      <option value="春季">春季</option>
                    </select>
                  </label>
                </>
              )}
            </div>
            {needsSemester && (
              <p className="small" style={{ marginTop: 0, marginBottom: "0.75rem" }}>
                将使用学期：<strong>{courseSemester}</strong>（与成绩单所属学期一致）
              </p>
            )}
            {courseDocType === "COURSE_GRADEBOOK_SINGLE" && (
              <label className="field" style={{ marginBottom: "0.75rem", display: "block" }}>
                工作表名称（可选）
                <input value={sheetName} onChange={(e) => setSheetName(e.target.value)} style={{ width: "100%" }} />
              </label>
            )}
            <label className="field" style={{ marginBottom: "0.75rem", display: "block" }}>
              xlsx 文件（支持多选）
              <input
                ref={courseFileRef}
                type="file"
                multiple
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              />
            </label>
            {courseMsg && (
              <pre
                className={`msg ${courseMsg.kind}`}
                style={{ whiteSpace: "pre-wrap", maxHeight: "320px", overflow: "auto", fontSize: "0.8rem" }}
              >
                {courseMsg.text}
              </pre>
            )}
            <button type="submit" disabled={courseBusy}>
              {courseBusy ? "上传中…" : "开始导入（成绩/竞赛）"}
            </button>
          </form>
        </div>

        <div className="card" style={{ maxWidth: "none" }}>
          <h3 style={{ color: "var(--sy-blue)", marginTop: 0 }}>往届已结业学生名单（独立导入）</h3>
          <p className="small" style={{ marginTop: 0 }}>
            固定调用 <code>documentType={DOC_GRADUATION}</code>，必须带结业年份；单项目模式需填写项目名（选文件后可从文件名自动推断）。
          </p>
          <form onSubmit={(ev) => void onSubmitGraduation(ev)}>
            <div className="row" style={{ marginBottom: "0.35rem", flexWrap: "wrap" }}>
              <label className="field">
                结业届别 · 年份
                <input
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  placeholder="例如 2024-25"
                  value={graduationYear}
                  onChange={(e) => setGraduationYear(e.target.value.replace(/[^\d-]/g, "").slice(0, 9))}
                  style={{ width: "9rem" }}
                />
              </label>
              <label className="field">
                导入方式
                <select
                  value={graduationImportMode}
                  onChange={(e) =>
                    setGraduationImportMode(
                      e.target.value as (typeof GRADUATION_IMPORT_MODES)[keyof typeof GRADUATION_IMPORT_MODES],
                    )
                  }
                >
                  <option value={GRADUATION_IMPORT_MODES.SINGLE_PROJECT}>单个项目（多文件共用一个项目名）</option>
                  <option value={GRADUATION_IMPORT_MODES.MULTI_SHEET_PROJECTS}>多表同时（每个工作表名 = 一个项目）</option>
                </select>
              </label>
            </div>
            <p className="small" style={{ marginTop: 0, marginBottom: "0.75rem" }}>
              自由填写届别字符串（与选课学期的四位年份输入同理，便于新增学年）；将提交为{" "}
              <strong>{graduationYear.trim() || "—"}</strong>，并写入 <code>projectKey</code>。
            </p>
            {graduationNeedsProjectName && (
              <label className="field" style={{ marginBottom: "0.75rem", display: "block" }}>
                结业项目名称（单项目模式必填）
                <input
                  value={graduationProjectName}
                  onChange={(e) => setGraduationProjectName(e.target.value)}
                  placeholder="例如 5G技术应用，或选文件后自动从文件名推断"
                  style={{ width: "100%" }}
                />
              </label>
            )}
            <label className="field" style={{ marginBottom: "0.75rem", display: "block" }}>
              xlsx 文件（支持多选）
              <input
                ref={graduationFileRef}
                type="file"
                multiple
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={onGraduationFilesPicked}
              />
            </label>
            {graduationMsg && (
              <pre
                className={`msg ${graduationMsg.kind}`}
                style={{ whiteSpace: "pre-wrap", maxHeight: "320px", overflow: "auto", fontSize: "0.8rem" }}
              >
                {graduationMsg.text}
              </pre>
            )}
            <button type="submit" disabled={graduationBusy}>
              {graduationBusy ? "上传中…" : "开始导入（往届已结业）"}
            </button>
          </form>
        </div>
      </div>

      <div className="card" style={{ marginBottom: "1.25rem", maxWidth: "none" }}>
        <h3 style={{ color: "var(--sy-blue)", marginTop: 0 }}>数院微专业名单（学籍导出）</h3>
        <p className="small" style={{ marginTop: 0 }}>
          固定调用 <code>documentType={DOC_MICRO_MAJOR}</code>，无需选课学期。表头列为：XH（学号）、BJBM（学籍编码）、ZCNF（年份）、xm（姓名）、bjmc（班级名称）、zymc（专业名称）。导入时自动去掉
          zymc 前连续括号及括号内文字（如「(微专业)」），写入学生文档的 <code>microMajors</code> 数组（与 <code>courses</code> 类似，含批次与来源文件）。
        </p>
        <form onSubmit={(ev) => void onSubmitMicroMajor(ev)}>
          <label className="field" style={{ marginBottom: "0.75rem", display: "block" }}>
            xlsx 文件（支持多选）
            <input
              ref={microMajorFileRef}
              type="file"
              multiple
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            />
          </label>
          {microMajorMsg && (
            <pre
              className={`msg ${microMajorMsg.kind}`}
              style={{ whiteSpace: "pre-wrap", maxHeight: "320px", overflow: "auto", fontSize: "0.8rem" }}
            >
              {microMajorMsg.text}
            </pre>
          )}
          <button type="submit" disabled={microMajorBusy}>
            {microMajorBusy ? "上传中…" : "开始导入（微专业名单）"}
          </button>
        </form>
      </div>

      <h3 style={{ color: "var(--sy-blue)" }}>最近导入批次</h3>
      <div className="card" style={{ maxWidth: "none" }}>
        <div style={{ overflowX: "auto" }}>
          <table className="data">
            <thead>
              <tr>
                <th>时间</th>
                <th>类型</th>
                <th>学期</th>
                <th>文件</th>
                <th>batchId</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b, i) => (
                <tr key={`${b.batchId ?? i}-${i}`}>
                  <td>{b.createdAt ? String(b.createdAt).slice(0, 19) : "—"}</td>
                  <td>{b.documentType ?? "—"}</td>
                  <td>{b.semester ?? "—"}</td>
                  <td>{b.filename ?? "—"}</td>
                  <td style={{ fontSize: "0.75rem" }}>{b.batchId ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
