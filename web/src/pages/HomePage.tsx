import { useState } from "react";
import { apiDelete, apiGet, apiPostJson } from "../api/client";
import { loadSession, isAdmin } from "../session";

export default function HomePage() {
  const u = loadSession();
  const [busy, setBusy] = useState(false);
  const [adminMsg, setAdminMsg] = useState<string | null>(null);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [users, setUsers] = useState<
    Array<{
      _id: string;
      role: "admin" | "worker";
      status: "pending" | "active" | "banned";
      createdAt?: string;
    }>
  >([]);

  async function changePassword() {
    setBusy(true);
    setAdminMsg(null);
    try {
      await apiPostJson<{ ok: boolean }>("/api/v1/auth/change-password", { oldPassword, newPassword });
      setAdminMsg("密码修改成功");
      setOldPassword("");
      setNewPassword("");
    } catch (e) {
      setAdminMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function refreshUsers() {
    setBusy(true);
    setAdminMsg(null);
    try {
      const r = await apiGet<{ ok: boolean; users: typeof users }>("/api/v1/admin/users");
      setUsers(r.users ?? []);
    } catch (e) {
      setAdminMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function actUser(id: string, action: "approve" | "ban" | "unban") {
    setBusy(true);
    setAdminMsg(null);
    try {
      await apiPostJson<{ ok: boolean }>(`/api/v1/admin/users/${encodeURIComponent(id)}/${action}`, {});
      await refreshUsers();
    } catch (e) {
      setAdminMsg(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  async function deleteUser(id: string) {
    if (!window.confirm(`确定删除用户 ${id} 吗？删除后不可恢复。`)) return;
    setBusy(true);
    setAdminMsg(null);
    try {
      await apiDelete<{ ok: boolean }>(`/api/v1/admin/users/${encodeURIComponent(id)}`);
      await refreshUsers();
    } catch (e) {
      setAdminMsg(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <>
      <h2>欢迎使用</h2>
      <div className="card">
        <p>
          本系统用于微专业与产业教育项目的<strong>修读数据导入（Mongo）</strong>、学生与竞赛查询、统计摘要。
          微专业与产业教育项目的结业规则与达标报表将分阶段从原 Python / SQL 方案迁移。
        </p>
        {u && (
          <p className="msg ok">
            已登录：{u.username}（{isAdmin(u) ? "管理员" : "工作用户"}）
          </p>
        )}
        <p className="small">
          参考数据快照见 <code>test_data/exports-from-db/</code>（Mongo 导出 JSON），与当前库结构一致。
        </p>
      </div>
      {isAdmin(u) && (
        <>
          <div className="card">
            <h3 style={{ color: "var(--sy-blue)", marginTop: 0 }}>管理员账号操作</h3>
            <div className="row">
              <label className="field">
                旧密码
                <input type="password" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} />
              </label>
              <label className="field">
                新密码（至少6位）
                <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </label>
              <button type="button" disabled={busy} onClick={() => void changePassword()}>
                修改密码
              </button>
            </div>
          </div>
          <div className="card">
            <h3 style={{ color: "var(--sy-blue)", marginTop: 0 }}>用户管理（审批/封号/解封/删除）</h3>
            <button type="button" disabled={busy} onClick={() => void refreshUsers()} style={{ marginBottom: "0.6rem" }}>
              刷新用户列表
            </button>
            <div style={{ overflowX: "auto" }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>用户名</th>
                    <th>角色</th>
                    <th>状态</th>
                    <th>注册时间</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((x) => (
                    <tr key={x._id}>
                      <td>{x._id}</td>
                      <td>{x.role}</td>
                      <td>{x.status}</td>
                      <td>{x.createdAt ? String(x.createdAt).slice(0, 19) : "—"}</td>
                      <td>
                        <button type="button" className="secondary" disabled={busy || x._id === "admin"} onClick={() => void actUser(x._id, "approve")}>
                          批准
                        </button>
                        <button type="button" className="secondary" style={{ marginLeft: "0.4rem" }} disabled={busy || x._id === "admin"} onClick={() => void actUser(x._id, "ban")}>
                          封号
                        </button>
                        <button type="button" className="secondary" style={{ marginLeft: "0.4rem" }} disabled={busy || x._id === "admin" || x.status !== "banned"} onClick={() => void actUser(x._id, "unban")}>
                          解封
                        </button>
                        <button type="button" className="secondary" style={{ marginLeft: "0.4rem" }} disabled={busy || x._id === "admin"} onClick={() => void deleteUser(x._id)}>
                          删除
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {adminMsg && <div className="msg info" style={{ marginTop: "0.75rem" }}>{adminMsg}</div>}
          </div>
        </>
      )}
    </>
  );
}
