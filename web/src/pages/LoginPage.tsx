import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiPostJson } from "../api/client";
import { loadSession, saveSession } from "../session";

export default function LoginPage() {
  const nav = useNavigate();
  useEffect(() => {
    if (loadSession()) nav("/app", { replace: true });
  }, [nav]);
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "register">("login");
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    const u = username.trim();
    if (!u) {
      setErr("请输入用户名");
      return;
    }
    if (!password.trim()) {
      setErr("请输入密码");
      return;
    }
    setBusy(true);
    try {
      if (mode === "register") {
        const r = await apiPostJson<{ ok: boolean; message?: string }>("/api/v1/auth/register", {
          username: u,
          password,
        });
        setMsg(r.message ?? "注册成功，请等待管理员审批");
        setMode("login");
        setPassword("");
      } else {
        const r = await apiPostJson<{ ok: boolean; user: { username: string; role: "admin" | "worker" } }>(
          "/api/v1/auth/login",
          { username: u, password },
        );
        saveSession(r.user);
        nav("/app");
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <h2>登录</h2>
      <p className="small">
        已支持账号注册与管理员审批。首次部署的管理员密码由环境变量 <code>DEFAULT_ADMIN_PASSWORD</code> 初始化。
      </p>
      <form onSubmit={submit}>
        <label className="field" style={{ marginBottom: "0.75rem" }}>
          用户名
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
        </label>
        <label className="field" style={{ marginBottom: "0.75rem" }}>
          密码
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {err && <div className="msg err">{err}</div>}
        {msg && <div className="msg ok">{msg}</div>}
        <button type="submit" style={{ width: "100%", marginTop: "0.5rem" }}>
          {busy ? "提交中…" : mode === "login" ? "登录" : "注册"}
        </button>
        <button
          type="button"
          className="secondary"
          style={{ width: "100%", marginTop: "0.5rem" }}
          onClick={() => {
            setMode((m) => (m === "login" ? "register" : "login"));
            setErr(null);
            setMsg(null);
          }}
        >
          {mode === "login" ? "没有账号？去注册（工作用户）" : "已有账号？返回登录"}
        </button>
      </form>
    </div>
  );
}
