import { useEffect, useState } from "react";
import { apiGet } from "../api/client";

type Summary = {
  ok: boolean;
  studentCount: number;
  courseOfferingCount: number;
  importBatchCount: number;
  studentsWithEnrollmentBySemester: { _id: string; students: number }[];
  microMajorStudentCount?: number;
  microMajorBreakdown?: Array<{
    microMajorName: string;
    microClassName: string;
    zcYear: string;
    schoolRollCode: string;
    studentCount: number;
  }>;
};

export default function StatsPage() {
  const [sum, setSum] = useState<Summary | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setErr(null);
    apiGet<Summary>("/api/v1/stats/summary")
      .then((s) => {
        if (!cancelled) {
          setSum(s);
        }
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <h2>统计摘要</h2>
      {err && <div className="msg err">{err}</div>}
      {sum?.ok && (
        <div className="card" style={{ maxWidth: "none" }}>
          <table className="data" style={{ maxWidth: "480px" }}>
            <tbody>
              <tr>
                <th>学生文档数</th>
                <td>{sum.studentCount}</td>
              </tr>
              <tr>
                <th>开课条目（去重）</th>
                <td>{sum.courseOfferingCount}</td>
              </tr>
              <tr>
                <th>导入批次记录</th>
                <td>{sum.importBatchCount}</td>
              </tr>
              <tr>
                <th>含微专业名单记录的学生数</th>
                <td>{sum.microMajorStudentCount ?? 0}</td>
              </tr>
            </tbody>
          </table>
          <h4 style={{ color: "var(--sy-blue)" }}>按学期有选课记录的学生数</h4>
          <table className="data" style={{ maxWidth: "480px" }}>
            <thead>
              <tr>
                <th>学期</th>
                <th>人数</th>
              </tr>
            </thead>
            <tbody>
              {sum.studentsWithEnrollmentBySemester.map((r) => (
                <tr key={r._id}>
                  <td>{r._id}</td>
                  <td>{r.students}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h4 style={{ color: "var(--sy-blue)" }}>微专业名单（按专业·班级·届别·学籍编码汇总人数）</h4>
          {(sum.microMajorBreakdown?.length ?? 0) === 0 ? (
            <p className="small">尚无已导入的微专业名单数据。</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="data" style={{ minWidth: "640px" }}>
                <thead>
                  <tr>
                    <th>ZC 年份</th>
                    <th>专业名称（清洗后）</th>
                    <th>班级名称</th>
                    <th>学籍编码</th>
                    <th>学生人数</th>
                  </tr>
                </thead>
                <tbody>
                  {(sum.microMajorBreakdown ?? []).map((r, i) => (
                    <tr
                      key={`${r.zcYear}-${r.microMajorName}-${r.microClassName}-${r.schoolRollCode}-${String(i)}`}
                    >
                      <td>{r.zcYear || "—"}</td>
                      <td>{r.microMajorName || "—"}</td>
                      <td>{r.microClassName || "—"}</td>
                      <td style={{ fontSize: "0.85rem" }}>{r.schoolRollCode || "—"}</td>
                      <td>{r.studentCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}
