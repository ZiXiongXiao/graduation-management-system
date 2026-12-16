import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { apiGet, apiPostJson } from "../api/client";
import { isAdmin, loadSession } from "../session";

type CourseRow = {
  semester: string;
  courseCode: string;
  courseName: string;
  credits?: number;
  microClassTag?: string;
  combinedClassFlag?: string;
  studentCount?: number;
  passCount?: number;
};

type EnrollmentRow = {
  _id: string;
  name?: string;
  majorClass?: string;
  credits?: number;
  gradeRaw?: string | null;
  gradeScore?: number | null;
  passing?: boolean;
};

type DraftEnrollment = {
  _id: string;
  name: string;
  majorClass: string;
  gradeRaw: string;
  gradeScore: string;
};

function hebanText(c: CourseRow | null): string {
  if (!c) return "—";
  const t = (c.combinedClassFlag || c.microClassTag || "").trim();
  return t || "—";
}

export default function CoursesPage() {
  const [q, setQ] = useState("");
  const [qActive, setQActive] = useState("");
  const [listVer, setListVer] = useState(0);
  const [courses, setCourses] = useState<CourseRow[]>([]);
  const [selected, setSelected] = useState<CourseRow | null>(null);
  const [enrollments, setEnrollments] = useState<EnrollmentRow[]>([]);
  const [enrollVer, setEnrollVer] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const [offeringEdit, setOfferingEdit] = useState(false);
  const [offerDraft, setOfferDraft] = useState({ courseCode: "", courseName: "", credits: "", heban: "" });
  const [pendingSelect, setPendingSelect] = useState<{ semester: string; courseCode: string } | null>(null);

  const [rowEdit, setRowEdit] = useState(false);
  const [draftRows, setDraftRows] = useState<DraftEnrollment[]>([]);
  const [pickedDelete, setPickedDelete] = useState<Set<string>>(() => new Set());

  const canDeleteWholeCourse = isAdmin(loadSession());
  const [showDeleteCourse, setShowDeleteCourse] = useState(false);
  const [deleteCoursePhrase, setDeleteCoursePhrase] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setErr(null);
    const qs = new URLSearchParams();
    if (qActive.trim()) qs.set("q", qActive.trim());
    void apiGet<{ ok: boolean; courses: CourseRow[] }>(`/api/v1/courses/list?${qs.toString()}`)
      .then((r) => {
        if (!cancelled) setCourses(r.courses ?? []);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [qActive, listVer]);

  useEffect(() => {
    if (courses.length === 0) {
      setSelected(null);
      return;
    }
    if (pendingSelect) {
      const hit = courses.find(
        (c) => c.semester === pendingSelect.semester && c.courseCode === pendingSelect.courseCode,
      );
      if (hit) {
        setSelected(hit);
        setPendingSelect(null);
        return;
      }
      return;
    }
    setSelected((prev) => {
      if (!prev) return courses[0]!;
      const m = courses.find((c) => c.semester === prev.semester && c.courseCode === prev.courseCode);
      return m ?? courses[0]!;
    });
  }, [courses, pendingSelect]);

  useEffect(() => {
    setOfferingEdit(false);
    setRowEdit(false);
    setDraftRows([]);
    setPickedDelete(new Set());
    setShowDeleteCourse(false);
    setDeleteCoursePhrase("");
  }, [selected?.courseCode, selected?.semester]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setErr(null);
    const qs = new URLSearchParams({
      courseCode: selected.courseCode,
      semester: selected.semester,
    });
    void apiGet<{ ok: boolean; students: EnrollmentRow[] }>(`/api/v1/courses/enrollments?${qs.toString()}`)
      .then((r) => {
        if (!cancelled) setEnrollments(r.students ?? []);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [selected?.courseCode, selected?.semester, enrollVer]);

  const title = useMemo(() => {
    if (!selected) return "未选择课程";
    return `${selected.semester} · ${selected.courseCode} · ${selected.courseName}`;
  }, [selected]);

  function startOfferingEdit() {
    if (!selected) return;
    setHint(null);
    setOfferDraft({
      courseCode: selected.courseCode,
      courseName: selected.courseName,
      credits: String(selected.credits ?? 0),
      heban: (selected.combinedClassFlag || selected.microClassTag || "").trim(),
    });
    setOfferingEdit(true);
  }

  async function saveOffering() {
    if (!selected) return;
    setErr(null);
    setHint(null);
    const credits = Number(offerDraft.credits);
    if (!Number.isFinite(credits) || credits < 0) {
      setErr("课程学分须为非负数字");
      return;
    }
    const code = offerDraft.courseCode.trim();
    if (!code) {
      setErr("课程编号不能为空");
      return;
    }
    const name = offerDraft.courseName.trim();
    if (!name) {
      setErr("课程名称不能为空");
      return;
    }
    const heban = offerDraft.heban.trim();
    const parts = heban.split(/[;；]/);
    const microTag = (parts[parts.length - 1] ?? heban).trim();
    try {
      const r = await apiPostJson<{ ok: boolean; semester?: string; nextCourseCode?: string }>(
        "/api/v1/courses/offering/patch",
        {
          semester: selected.semester,
          courseCode: selected.courseCode,
          courseCodeNext: code,
          courseName: name,
          credits,
          combinedClassFlag: heban,
          microClassTag: microTag || heban,
        },
      );
      if (r.nextCourseCode && r.semester) {
        setPendingSelect({ semester: r.semester, courseCode: r.nextCourseCode });
      }
      setOfferingEdit(false);
      setListVer((v) => v + 1);
      setEnrollVer((v) => v + 1);
      setHint(r.nextCourseCode ? "开课信息已保存（课程编号已更新）" : "开课信息已保存");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  function startRowEdit() {
    setHint(null);
    setPickedDelete(new Set());
    setDraftRows(
      enrollments.map((e) => ({
        _id: e._id,
        name: e.name ?? "",
        majorClass: e.majorClass ?? "",
        gradeRaw: e.gradeRaw ?? "",
        gradeScore: e.gradeScore != null ? String(e.gradeScore) : "",
      })),
    );
    setRowEdit(true);
  }

  async function saveRows() {
    if (!selected) return;
    setErr(null);
    setHint(null);
    const rows = draftRows.map((d) => {
      let gradeScore: number | null | string = d.gradeScore.trim();
      if (gradeScore === "") gradeScore = null;
      else {
        const n = Number(gradeScore);
        gradeScore = Number.isFinite(n) ? n : null;
      }
      return {
        studentNo: d._id,
        name: d.name,
        majorClass: d.majorClass,
        gradeRaw: d.gradeRaw.trim() || null,
        gradeScore,
      };
    });
    try {
      await apiPostJson("/api/v1/courses/enrollments/bulk-update", {
        semester: selected.semester,
        courseCode: selected.courseCode,
        rows,
      });
      setRowEdit(false);
      setDraftRows([]);
      setListVer((v) => v + 1);
      setEnrollVer((v) => v + 1);
      setHint("成绩明细已保存");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function deletePicked() {
    if (!selected || pickedDelete.size === 0) return;
    const n = pickedDelete.size;
    if (!window.confirm(`确认删除选中的 ${n} 条成绩记录？此操作不可从界面撤销。`)) return;
    setErr(null);
    setHint(null);
    try {
      await apiPostJson("/api/v1/courses/enrollments/bulk-delete", {
        semester: selected.semester,
        courseCode: selected.courseCode,
        studentNos: [...pickedDelete],
      });
      setPickedDelete(new Set());
      setRowEdit(false);
      setDraftRows([]);
      setListVer((v) => v + 1);
      setEnrollVer((v) => v + 1);
      setHint(`已删除 ${n} 条记录`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  function togglePick(id: string) {
    setPickedDelete((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const deletePhraseOk = deleteCoursePhrase.trim() === "DELETE_COURSE_AND_ENROLLMENTS";

  async function deleteWholeCourse() {
    if (!selected || !deletePhraseOk) return;
    if (
      !window.confirm(
        `最后确认：将永久删除「${selected.semester} / ${selected.courseName}」的开课记录，并从所有学生档案中移除该课成绩（约 ${enrollments.length} 人）。此操作不可恢复。`,
      )
    ) {
      return;
    }
    setErr(null);
    setHint(null);
    setDeleteBusy(true);
    try {
      await apiPostJson("/api/v1/courses/offering/delete", {
        semester: selected.semester,
        courseCode: selected.courseCode,
        confirm: "DELETE_COURSE_AND_ENROLLMENTS",
      });
      setShowDeleteCourse(false);
      setDeleteCoursePhrase("");
      setListVer((v) => v + 1);
      setEnrollVer((v) => v + 1);
      setHint("已删除该门课程及全部选课成绩");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <>
      <h2>课程列表与成绩明细</h2>
      <div className="row" style={{ marginBottom: "0.75rem" }}>
        <label className="field">
          搜索课程
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="课程编号 / 课程名 / 学期" />
        </label>
        <button
          type="button"
          onClick={() => {
            setQActive(q);
          }}
        >
          搜索
        </button>
      </div>
      {err && <div className="msg err">{err}</div>}
      {hint && (
        <div className="msg info" style={{ marginBottom: "0.5rem" }}>
          {hint}
        </div>
      )}
      <div className="two-col">
        <div className="card" style={{ maxWidth: "none" }}>
          <div style={{ overflowX: "auto" }}>
            <table className="data">
              <thead>
                <tr>
                  <th style={{ whiteSpace: "nowrap", width: "7.5rem" }}>学期</th>
                  <th style={{ whiteSpace: "nowrap", width: "7rem" }}>课程编号</th>
                  <th>课程名称</th>
                  <th>合班标志</th>
                  <th>学分</th>
                  <th>选课人数</th>
                  <th>通过人数</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c) => {
                  const key = `${c.semester}-${c.courseCode}`;
                  const active = selected?.semester === c.semester && selected?.courseCode === c.courseCode;
                  return (
                    <tr
                      key={key}
                      onClick={() => setSelected(c)}
                      style={{
                        cursor: "pointer",
                        background: active ? "rgba(30, 77, 139, 0.10)" : undefined,
                      }}
                      title="点击查看该课程成绩明细"
                    >
                      <td style={{ whiteSpace: "nowrap" }}>{c.semester}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{c.courseCode}</td>
                      <td>{c.courseName}</td>
                      <td className="small" style={{ maxWidth: "12rem" }}>
                        {hebanText(c)}
                      </td>
                      <td>{c.credits != null ? c.credits : "—"}</td>
                      <td>{c.studentCount ?? 0}</td>
                      <td>{c.passCount ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card" style={{ maxWidth: "none" }}>
          <h3 style={{ color: "var(--sy-blue)", marginTop: 0 }}>{title}</h3>
          <div
            className="small"
            style={{
              marginBottom: "0.75rem",
              padding: "0.65rem 0.75rem",
              background: "rgba(30, 77, 139, 0.06)",
              borderRadius: "8px",
              lineHeight: 1.6,
            }}
          >
            {offeringEdit ? (
              <>
                <label className="field" style={{ display: "block", marginBottom: "0.5rem" }}>
                  课程编号
                  <input
                    value={offerDraft.courseCode}
                    onChange={(e) => setOfferDraft((d) => ({ ...d, courseCode: e.target.value }))}
                    autoComplete="off"
                    spellCheck={false}
                    style={{ width: "100%", fontFamily: "monospace" }}
                  />
                  <span className="small" style={{ color: "var(--sy-gray)" }}>
                    修改后会同步所有学生该学期本条选课记录中的课程编号；目标编号在同一学期下须唯一。
                  </span>
                </label>
                <label className="field" style={{ display: "block", marginBottom: "0.5rem" }}>
                  课程名称
                  <input
                    value={offerDraft.courseName}
                    onChange={(e) => setOfferDraft((d) => ({ ...d, courseName: e.target.value }))}
                    style={{ width: "100%" }}
                  />
                </label>
                <label className="field" style={{ display: "block", marginBottom: "0.5rem" }}>
                  合班标志
                  <input
                    value={offerDraft.heban}
                    onChange={(e) => setOfferDraft((d) => ({ ...d, heban: e.target.value }))}
                    placeholder="与成绩册表头一致时可留空"
                    style={{ width: "100%" }}
                  />
                </label>
                <label className="field" style={{ display: "block", marginBottom: "0.5rem" }}>
                  课程学分
                  <input
                    value={offerDraft.credits}
                    onChange={(e) => setOfferDraft((d) => ({ ...d, credits: e.target.value }))}
                    type="number"
                    min={0}
                    step={0.5}
                    style={{ width: "8rem" }}
                  />
                </label>
                <div className="row" style={{ gap: "0.5rem", flexWrap: "wrap" }}>
                  <button type="button" onClick={() => void saveOffering()}>
                    保存开课信息
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setOfferingEdit(false);
                    }}
                  >
                    取消
                  </button>
                </div>
              </>
            ) : (
              <>
                <div>
                  <strong>课程编号：</strong>
                  <span style={{ fontFamily: "monospace" }}>{selected?.courseCode ?? "—"}</span>
                </div>
                <div>
                  <strong>课程名称：</strong>
                  {selected?.courseName ?? "—"}
                </div>
                <div>
                  <strong>合班标志：</strong>
                  {hebanText(selected)}
                </div>
                <div>
                  <strong>课程学分：</strong>
                  {selected != null && selected.credits != null ? selected.credits : "—"}
                </div>
                <div style={{ marginTop: "0.5rem" }}>
                  <button type="button" className="secondary" onClick={startOfferingEdit} disabled={!selected}>
                    修改开课信息
                  </button>
                </div>
              </>
            )}
          </div>

          {canDeleteWholeCourse && selected && !offeringEdit && !rowEdit && (
            <div
              style={{
                marginBottom: "0.75rem",
                padding: "0.75rem",
                border: "1px solid rgba(160, 40, 40, 0.45)",
                borderRadius: "8px",
                background: "rgba(180, 40, 40, 0.06)",
              }}
            >
              <div style={{ fontWeight: 600, color: "#a02828", marginBottom: "0.35rem" }}>删除整门课程</div>
              <p className="small" style={{ marginTop: 0 }}>
                将删除 <code>course_offerings</code> 中本条开课，并从所有学生中移除该学期、该课号的选课成绩（与左侧列表人数一致）。仅管理员可见此操作。
              </p>
              {!showDeleteCourse ? (
                <button
                  type="button"
                  className="secondary"
                  style={{ borderColor: "#a02828", color: "#a02828" }}
                  onClick={() => {
                    setShowDeleteCourse(true);
                    setDeleteCoursePhrase("");
                    setErr(null);
                  }}
                >
                  删除本门课程…
                </button>
              ) : (
                <>
                  <label className="field" style={{ display: "block", marginBottom: "0.5rem" }}>
                    确认：请输入 <code>DELETE_COURSE_AND_ENROLLMENTS</code>
                    <input
                      value={deleteCoursePhrase}
                      onChange={(e) => setDeleteCoursePhrase(e.target.value)}
                      autoComplete="off"
                      style={{ width: "100%", fontFamily: "monospace", fontSize: "0.85rem" }}
                    />
                  </label>
                  <div className="row" style={{ gap: "0.5rem", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      style={{ borderColor: "#a02828", color: "#a02828" }}
                      disabled={!deletePhraseOk || deleteBusy}
                      onClick={() => void deleteWholeCourse()}
                    >
                      {deleteBusy ? "处理中…" : "执行删除整门课程"}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setShowDeleteCourse(false);
                        setDeleteCoursePhrase("");
                      }}
                    >
                      取消
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="row" style={{ marginBottom: "0.5rem", flexWrap: "wrap", gap: "0.5rem" }}>
            {!rowEdit ? (
              <button type="button" onClick={startRowEdit} disabled={!selected || enrollments.length === 0}>
                修改成绩
              </button>
            ) : (
              <>
                <button type="button" onClick={() => void saveRows()}>
                  保存成绩
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setRowEdit(false);
                    setDraftRows([]);
                    setPickedDelete(new Set());
                  }}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="secondary"
                  style={{ borderColor: "#a02828", color: "#a02828" }}
                  disabled={pickedDelete.size === 0}
                  onClick={() => void deletePicked()}
                >
                  删除选中（{pickedDelete.size}）
                </button>
              </>
            )}
          </div>

          <div style={{ overflowX: "auto" }}>
            <table className="data">
              <thead>
                <tr>
                  {rowEdit && <th style={{ width: "2.5rem" }}>删</th>}
                  <th>学号</th>
                  <th>姓名</th>
                  <th>班级</th>
                  <th>学分</th>
                  <th>成绩文本</th>
                  <th>分数</th>
                  <th>是否通过(≥60)</th>
                  <th>详情</th>
                </tr>
              </thead>
              <tbody>
                {rowEdit
                  ? draftRows.map((s) => {
                      const scoreStr = s.gradeScore.trim();
                      const n = scoreStr === "" ? NaN : Number(scoreStr);
                      const passing = /通过|合格|及格/.test(s.gradeRaw)
                        ? true
                        : Number.isFinite(n)
                          ? n >= 60
                          : false;
                      return (
                        <tr key={s._id}>
                          <td>
                            <input
                              type="checkbox"
                              checked={pickedDelete.has(s._id)}
                              onChange={() => togglePick(s._id)}
                              aria-label={`选择删除 ${s._id}`}
                            />
                          </td>
                          <td>{s._id}</td>
                          <td>
                            <input
                              value={s.name}
                              onChange={(e) =>
                                setDraftRows((rows) =>
                                  rows.map((r) => (r._id === s._id ? { ...r, name: e.target.value } : r)),
                                )
                              }
                              style={{ width: "100%", minWidth: "5rem" }}
                            />
                          </td>
                          <td>
                            <input
                              value={s.majorClass}
                              onChange={(e) =>
                                setDraftRows((rows) =>
                                  rows.map((r) => (r._id === s._id ? { ...r, majorClass: e.target.value } : r)),
                                )
                              }
                              style={{ width: "100%", minWidth: "8rem" }}
                            />
                          </td>
                          <td className="small">{selected?.credits != null ? selected.credits : "—"}</td>
                          <td>
                            <input
                              value={s.gradeRaw}
                              onChange={(e) =>
                                setDraftRows((rows) =>
                                  rows.map((r) => (r._id === s._id ? { ...r, gradeRaw: e.target.value } : r)),
                                )
                              }
                              style={{ width: "100%", minWidth: "4rem" }}
                            />
                          </td>
                          <td>
                            <input
                              value={s.gradeScore}
                              onChange={(e) =>
                                setDraftRows((rows) =>
                                  rows.map((r) => (r._id === s._id ? { ...r, gradeScore: e.target.value } : r)),
                                )
                              }
                              style={{ width: "4rem" }}
                            />
                          </td>
                          <td>{passing ? "是" : "否"}</td>
                          <td>
                            <Link
                              to={`/app/students/${encodeURIComponent(s._id)}`}
                              state={{ backTo: "/app/courses" }}
                            >
                              查看
                            </Link>
                          </td>
                        </tr>
                      );
                    })
                  : enrollments.map((s) => (
                      <tr key={s._id}>
                        <td>{s._id}</td>
                        <td>{s.name ?? "—"}</td>
                        <td>{s.majorClass ?? "—"}</td>
                        <td>{s.credits != null ? s.credits : "—"}</td>
                        <td>{s.gradeRaw ?? "—"}</td>
                        <td>{s.gradeScore ?? "—"}</td>
                        <td>{s.passing ? "是" : "否"}</td>
                        <td>
                          <Link
                            to={`/app/students/${encodeURIComponent(s._id)}`}
                            state={{ backTo: "/app/courses" }}
                          >
                            查看
                          </Link>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
