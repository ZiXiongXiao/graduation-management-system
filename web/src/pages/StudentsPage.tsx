import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiGet } from "../api/client";

type Row = {
  _id: string;
  name?: string;
  majorClass?: string;
  courseCount?: number;
  awardCount?: number;
};

type ListRes = { ok: boolean; total: number; skip: number; limit: number; students: Row[] };

type ConflictEntry = { studentNo: string; name: string };
type ConflictGroup = { canonicalStudentNo: string; entries: ConflictEntry[] };
type ConflictRes = {
  ok: boolean;
  hasConflict: boolean;
  message: string | null;
  groups: ConflictGroup[];
};

export default function StudentsPage() {
  const [qInput, setQInput] = useState("");
  const [qActive, setQActive] = useState("");
  const [skip, setSkip] = useState(0);
  const limit = 50;
  const [data, setData] = useState<ListRes | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [conflictLoading, setConflictLoading] = useState(false);
  const [conflictErr, setConflictErr] = useState<string | null>(null);
  const [conflictRes, setConflictRes] = useState<ConflictRes | null>(null);

  useEffect(() => {
    let cancelled = false;
    setErr(null);
    const qs = new URLSearchParams({ limit: String(limit), skip: String(skip) });
    if (qActive.trim()) qs.set("q", qActive.trim());
    void apiGet<ListRes>(`/api/v1/students?${qs}`)
      .then((r) => {
        if (!cancelled) setData(r);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [qActive, skip]);

  return (
    <>
      <h2>学生查询</h2>
      <div className="two-col">
        <div className="card" style={{ maxWidth: "none" }}>
          <p className="small">按学号、姓名或班级关键字过滤（Mongo 正则）。</p>
          <div className="row" style={{ marginBottom: "0.75rem" }}>
            <label className="field">
              关键字
              <input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="学号 / 姓名 / 班级" />
            </label>
            <button
              type="button"
              onClick={() => {
                setQActive(qInput);
                setSkip(0);
              }}
            >
              搜索
            </button>
          </div>
          {data && (
            <p className="small">
              共 {data.total} 人，当前第 {data.skip + 1}–{Math.min(data.skip + data.limit, data.total)} 条
            </p>
          )}
          <div className="pager">
            <button type="button" className="secondary" disabled={skip <= 0} onClick={() => setSkip(Math.max(0, skip - limit))}>
              上一页
            </button>
            <button
              type="button"
              className="secondary"
              disabled={!data || skip + limit >= data.total}
              onClick={() => setSkip(skip + limit)}
            >
              下一页
            </button>
          </div>
          <div style={{ marginTop: "1.25rem", paddingTop: "1rem", borderTop: "1px solid var(--border, #e5e5e5)" }}>
            <p className="small" style={{ marginBottom: "0.5rem" }}>
              导入成绩册时若学号前导零不一致或姓名编码异常，可能出现「同一数字学号」对应多条学生记录、姓名不一致。点击下方可全库扫描此类冲突。
            </p>
            <button
              type="button"
              className="secondary"
              disabled={conflictLoading}
              onClick={() => {
                setConflictErr(null);
                setConflictLoading(true);
                void apiGet<ConflictRes>("/api/v1/students/student-no-name-conflicts")
                  .then((r) => {
                    setConflictRes(r);
                  })
                  .catch((e) => {
                    setConflictErr(e instanceof Error ? e.message : String(e));
                    setConflictRes(null);
                  })
                  .finally(() => {
                    setConflictLoading(false);
                  });
              }}
            >
              {conflictLoading ? "检测中…" : "检测学号/姓名冲突"}
            </button>
            {conflictErr && <div className="msg err" style={{ marginTop: "0.75rem" }}>{conflictErr}</div>}
            {conflictRes && !conflictErr && (
              <div style={{ marginTop: "0.75rem" }}>
                {!conflictRes.hasConflict ? (
                  <div className="msg ok">{conflictRes.message ?? "无冲突"}</div>
                ) : (
                  <div className="small" style={{ maxHeight: "14rem", overflow: "auto" }}>
                    <p style={{ marginBottom: "0.5rem", fontWeight: 600 }}>发现 {conflictRes.groups.length} 组学号重复（去前导零后相同）</p>
                    <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                      {conflictRes.groups.map((g) => (
                        <li key={g.canonicalStudentNo} style={{ marginBottom: "0.5rem" }}>
                          <span>逻辑学号 {g.canonicalStudentNo}：</span>
                          {g.entries.map((e) => (
                            <span key={e.studentNo} style={{ display: "inline-block", marginRight: "0.75rem" }}>
                              「{e.studentNo}」{e.name}
                            </span>
                          ))}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
          {err && <div className="msg err">{err}</div>}
        </div>
        <div className="card" style={{ maxWidth: "none" }}>
          <div style={{ overflowX: "auto" }}>
            <table className="data">
              <thead>
                <tr>
                  <th>学号</th>
                  <th>姓名</th>
                  <th>班级</th>
                  <th>课程条数</th>
                  <th>获奖条数</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {(data?.students ?? []).map((s) => (
                  <tr key={s._id}>
                    <td>{s._id}</td>
                    <td>{s.name ?? "—"}</td>
                    <td>{s.majorClass ?? "—"}</td>
                    <td>{s.courseCount ?? 0}</td>
                    <td>{s.awardCount ?? 0}</td>
                    <td>
                      <Link to={`/app/students/${encodeURIComponent(s._id)}`}>详情</Link>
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
