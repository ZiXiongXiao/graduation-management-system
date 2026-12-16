import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { apiGet } from "../api/client";

type Course = Record<string, unknown>;
type Award = Record<string, unknown>;
type Student = {
  _id: string;
  name?: string;
  majorClass?: string;
  courses?: Course[];
  awards?: Award[];
};

function safeInternalBackPath(raw: unknown): { to: string; labelFallback: string } {
  if (typeof raw !== "string" || !raw.startsWith("/app/") || raw.includes("..")) {
    return { to: "/app/students", labelFallback: "返回列表" };
  }
  const labelFallback =
    raw === "/app/report" || raw.startsWith("/app/report/")
      ? "返回结业筛选"
      : raw === "/app/courses" || raw.startsWith("/app/courses/")
        ? "返回课程列表"
        : raw === "/app/students" || raw.startsWith("/app/students/")
          ? "返回列表"
          : "返回";
  return { to: raw, labelFallback };
}

export default function StudentDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const nav = (location.state ?? null) as { backTo?: unknown; backLabel?: unknown } | null;
  const { to: backTo, labelFallback } = safeInternalBackPath(nav?.backTo);
  const backLabel =
    typeof nav?.backLabel === "string" && nav.backLabel.trim() ? nav.backLabel.trim() : labelFallback;
  const [stu, setStu] = useState<Student | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setErr(null);
    void apiGet<{ ok: boolean; student: Student }>(`/api/v1/students/${encodeURIComponent(id)}`)
      .then((r) => {
        if (!cancelled) setStu(r.student);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!id) return <p>缺少学号</p>;

  return (
    <>
      <p>
        <Link to={backTo}>
          ← {backLabel}
        </Link>
      </p>
      <h2>学生详情 · {id}</h2>
      {err && <div className="msg err">{err}</div>}
      {stu && (
        <>
          <div className="card">
            <p>
              <strong>姓名</strong> {stu.name ?? "—"} &nbsp;|&nbsp;
              <strong>班级</strong> {stu.majorClass ?? "—"}
            </p>
          </div>
          <h3 style={{ color: "var(--sy-blue)" }}>修读课程</h3>
          <div className="card" style={{ maxWidth: "1200px" }}>
            <div style={{ overflowX: "auto" }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>学期</th>
                    <th>课号</th>
                    <th>课名</th>
                    <th>学分</th>
                    <th>成绩</th>
                    <th>通过</th>
                    <th>合班标志尾段</th>
                  </tr>
                </thead>
                <tbody>
                  {(stu.courses ?? []).map((c, i) => (
                    <tr key={`${String(c.courseCode)}-${String(c.semester)}-${String(c.importBatch ?? "")}-${i}`}>
                      <td>{String(c.semester ?? "")}</td>
                      <td>{String(c.courseCode ?? "")}</td>
                      <td>{String(c.courseName ?? "")}</td>
                      <td>{String(c.credits ?? "")}</td>
                      <td>{String(c.gradeRaw ?? c.gradeScore ?? "")}</td>
                      <td>{c.passing ? "是" : "否"}</td>
                      <td>{String(c.microClassTag ?? "")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <h3 style={{ color: "var(--sy-blue)" }}>竞赛获奖</h3>
          <div className="card" style={{ maxWidth: "1200px" }}>
            <div style={{ overflowX: "auto" }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>竞赛名称</th>
                    <th>奖项</th>
                    <th>认定级别</th>
                    <th>时间</th>
                    <th>类型</th>
                  </tr>
                </thead>
                <tbody>
                  {(stu.awards ?? []).map((a, i) => (
                    <tr key={`${String(a.competitionName)}-${String(a.importBatch ?? "")}-${i}`}>
                      <td>{String(a.competitionName ?? "")}</td>
                      <td>{String(a.awardLevel ?? "")}</td>
                      <td>{String(a.recognizedLevel ?? "")}</td>
                      <td>{String(a.competitionTime ?? "")}</td>
                      <td>{String(a.awardType ?? "")}</td>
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
