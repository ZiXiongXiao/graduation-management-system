import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { apiGet } from "../api/client";
import { isAdmin, loadSession } from "../session";

type LogRow = {
  _id?: string;
  createdAt?: string;
  action?: string;
  resource?: string;
  resourceId?: string;
  summary?: string;
  actor?: { username?: string; role?: string };
  ip?: string;
  detail?: Record<string, unknown>;
};

export default function AuditLogPage() {
  const u = loadSession();
  if (!isAdmin(u)) return <Navigate to="/app" replace />;

  const [prefix, setPrefix] = useState("");
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setErr(null);
    const qs = new URLSearchParams({ limit: "150" });
    if (prefix.trim()) qs.set("actionPrefix", prefix.trim());
    void apiGet<{ ok: boolean; logs: LogRow[] }>(`/api/v1/audit/logs?${qs.toString()}`)
      .then((r) => {
        if (!cancelled) setLogs(r.logs ?? []);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [prefix]);

  return (
    <>
      <h2>审计日志</h2>
      <p className="small">
        记录规则写入、快照重算、快捷筛选、导入成功等操作；操作者来自登录会话请求头{" "}
        <code>X-Actor-Username</code> / <code>X-Actor-Role</code>（由前端自动附带）。
      </p>
      <div className="card" style={{ maxWidth: "1200px" }}>
        <div className="row" style={{ marginBottom: "0.75rem" }}>
          <label className="field">
            动作前缀过滤
            <input
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              placeholder="如 graduation. 或 import."
            />
          </label>
        </div>
        {err && <div className="msg err">{err}</div>}
        <div style={{ overflowX: "auto" }}>
          <table className="data">
            <thead>
              <tr>
                <th>时间</th>
                <th>动作</th>
                <th>资源</th>
                <th>操作者</th>
                <th>权限</th>
                <th>IP</th>
                <th>摘要</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((row) => (
                <tr key={String(row._id ?? row.createdAt)}>
                  <td style={{ whiteSpace: "nowrap" }}>{row.createdAt ? String(row.createdAt).slice(0, 19) : "—"}</td>
                  <td style={{ fontSize: "0.75rem" }}>{row.action ?? "—"}</td>
                  <td style={{ fontSize: "0.75rem" }}>
                    {row.resource ?? "—"}
                    {row.resourceId ? (
                      <>
                        <br />
                        <span style={{ color: "var(--sy-gray)" }}>{row.resourceId}</span>
                      </>
                    ) : null}
                  </td>
                  <td>{row.actor?.username ?? "—"}</td>
                  <td>{row.actor?.role ?? "—"}</td>
                  <td style={{ fontSize: "0.75rem" }}>{row.ip ?? "—"}</td>
                  <td style={{ fontSize: "0.8rem" }}>{row.summary ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small">详情对象存于 Mongo 文档字段 <code>detail</code>，可在 Compass / mongosh 中展开查看。</p>
      </div>
    </>
  );
}
