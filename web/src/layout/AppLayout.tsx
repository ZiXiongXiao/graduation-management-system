import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { clearSession, isAdmin, loadSession } from "../session";

export default function AppLayout() {
  const nav = useNavigate();
  const u = loadSession();

  const linkCls = ({ isActive }: { isActive: boolean }) => (isActive ? "active" : "");

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">数字产业学院 · 结业筛选</div>
        <nav className="top-nav">
          <NavLink to="/app" end className={linkCls}>
            首页
          </NavLink>
          <NavLink to="/app/import" className={linkCls}>
            数据导入
          </NavLink>
          <NavLink to="/app/students" className={linkCls}>
            学生查询
          </NavLink>
          <NavLink to="/app/courses" className={linkCls}>
            课程列表
          </NavLink>
          <NavLink to="/app/stats" className={linkCls}>
            统计摘要
          </NavLink>
          <NavLink to="/app/report" className={linkCls}>
            结业筛选
          </NavLink>
          {isAdmin(u) && (
            <NavLink to="/app/audit" className={linkCls}>
              审计日志
            </NavLink>
          )}
          {isAdmin(u) && (
            <NavLink to="/app/admin" className={linkCls}>
              系统与清空
            </NavLink>
          )}
        </nav>
        <div className="top-user">
          <div>
            {u?.username}（{u?.role === "admin" ? "管理员" : "工作用户"}）
          </div>
          <button
            type="button"
            className="secondary"
            style={{ marginLeft: "0.75rem" }}
            onClick={() => {
              clearSession();
              nav("/login");
            }}
          >
            退出登录
          </button>
        </div>
      </header>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
