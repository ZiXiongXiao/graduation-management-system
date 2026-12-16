import { useState } from "react";
import { Navigate } from "react-router-dom";
import { actorHeaders } from "../api/client";
import { isAdmin, loadSession } from "../session";

export default function AdminPage() {
  const u = loadSession();
  if (!isAdmin(u)) return <Navigate to="/app" replace />;

  const [token, setToken] = useState("");
  const [ackDanger, setAckDanger] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const confirmOk = confirmText.trim() === "DELETE";

  async function clearAll() {
    if (!ackDanger || !confirmOk) return;
    setMsg(null);
    setBusy(true);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        ...actorHeaders(),
      };
      if (token.trim()) headers["X-Admin-Token"] = token.trim();
      const r = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/api/v1/admin/clear-all-data`, {
        method: "POST",
        headers,
        body: JSON.stringify({ confirm: "DELETE_ALL_BUSINESS_DATA" }),
      });
      const j = (await r.json()) as { ok?: boolean; error?: string; deleted?: Record<string, number> };
      if (!r.ok) throw new Error(j.error ?? r.statusText);
      setMsg(JSON.stringify(j, null, 2));
      setConfirmText("");
      setAckDanger(false);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }


  return (
    <>
      <h2>系统与清空</h2>
      <div className="card">
        <p className="small">
          对应 Streamlit 里「开发：一键清空业务数据」。若服务端设置了 <code>ADMIN_CLEAR_TOKEN</code>，请在下方填写并在请求头携带。
        </p>
        <label className="field" style={{ marginBottom: "0.75rem", display: "block" }}>
          X-Admin-Token（可选）
          <input value={token} onChange={(e) => setToken(e.target.value)} type="password" style={{ width: "100%" }} />
        </label>

        <div
          style={{
            marginTop: "1rem",
            padding: "1rem",
            border: "1px solid var(--sy-border)",
            borderRadius: "8px",
            background: "rgba(180, 40, 40, 0.06)",
          }}
        >
          <h4 style={{ marginTop: 0, color: "#a02828" }}>危险操作：清空业务数据</h4>
          <p className="small" style={{ marginTop: 0 }}>
            将删除 <code>students</code>、<code>course_offerings</code>、<code>import_batches</code> 以及结业规则/快照、审计日志、筛选历史等关联集合（与接口实现一致）。此操作<strong>不可恢复</strong>。
          </p>
          <label style={{ display: "flex", gap: "0.5rem", alignItems: "flex-start", marginBottom: "0.75rem", fontSize: "0.9rem" }}>
            <input
              type="checkbox"
              checked={ackDanger}
              onChange={(e) => setAckDanger(e.target.checked)}
              style={{ marginTop: "0.2rem" }}
            />
            <span>我已阅读并确认：本操作会永久删除上述业务数据，且无法从应用内撤销。</span>
          </label>
          <label className="field" style={{ marginBottom: "0.75rem", display: "block" }}>
            确认清空：请输入大写 <code>DELETE</code>（防误触）
            <input
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
              autoComplete="off"
              style={{ width: "100%", fontFamily: "monospace" }}
            />
          </label>
          <button
            type="button"
            className="secondary"
            disabled={busy || !ackDanger || !confirmOk}
            onClick={() => void clearAll()}
            style={{
              borderColor: confirmOk && ackDanger ? "#a02828" : undefined,
              color: confirmOk && ackDanger ? "#a02828" : undefined,
            }}
          >
            {busy ? "处理中…" : "执行清空（students / course_offerings / import_batches 等）"}
          </button>
          {(!ackDanger || !confirmOk) && (
            <p className="small" style={{ marginTop: "0.5rem", color: "var(--sy-gray)" }}>
              请先勾选确认说明，并在输入框中完整输入 DELETE 后，按钮才会启用。
            </p>
          )}
        </div>

        {msg && (
          <pre className="msg info" style={{ marginTop: "0.75rem", whiteSpace: "pre-wrap" }}>
            {msg}
          </pre>
        )}
      </div>
    </>
  );
}
