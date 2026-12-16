import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiGet, apiPostJson } from "../api/client";

const RULE_ID_5G = "proj_5g_tech_industry";

type Rule = {
  _id: string;
  name: string;
  description?: string;
  requiredCourseNameSubstrings?: string[];
  competitionNameOrContains?: string[];
};

type Snap = {
  studentId: string;
  eligible?: boolean;
  name?: string;
  majorClass?: string;
  missingCourseSubstrings?: string[];
  competitionSatisfied?: boolean;
  awardTextSatisfied?: boolean;
};

export default function GraduationPage() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [ruleId, setRuleId] = useState(RULE_ID_5G);
  const [eligibleOnly, setEligibleOnly] = useState(true);
  const [snaps, setSnaps] = useState<Snap[]>([]);
  const [totals, setTotals] = useState<{ total: number; eligibleTotal: number } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadRules = useCallback(() => {
    setErr(null);
    void apiGet<{ ok: boolean; rules: Rule[] }>("/api/v1/graduation/rules")
      .then((r) => {
        const list = r.rules ?? [];
        setRules(list);
        setRuleId((prev) => {
          if (list.length && !list.some((x) => x._id === prev)) return list[0]._id;
          return prev;
        });
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  const loadSnapshots = useCallback(() => {
    if (!ruleId.trim()) return;
    setErr(null);
    const qs = new URLSearchParams({ ruleSetId: ruleId.trim(), limit: "2000" });
    if (eligibleOnly) qs.set("eligibleOnly", "1");
    void apiGet<{ ok: boolean; snapshots: Snap[]; total: number; eligibleTotal: number }>(
      `/api/v1/graduation/snapshots?${qs.toString()}`,
    )
      .then((r) => {
        setSnaps(r.snapshots ?? []);
        setTotals({ total: r.total, eligibleTotal: r.eligibleTotal });
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [ruleId, eligibleOnly]);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  useEffect(() => {
    loadSnapshots();
  }, [loadSnapshots]);

  async function seed5G() {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      await apiPostJson("/api/v1/graduation/rules/seed-5g", {});
      setMsg("已写入《5G技术应用》示例规则（幂等）。");
      loadRules();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function recompute() {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const r = await apiPostJson<{ ok: boolean; stats?: { studentsScanned: number } }>(
        "/api/v1/graduation/recompute",
        { ruleSetId: ruleId.trim() },
      );
      setMsg(`重算完成，已扫描 ${r.stats?.studentsScanned ?? 0} 名学生。`);
      loadSnapshots();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2>结业规则与快照</h2>
      <p className="small">
        规则按「课名子串」与「竞赛名称子串（OR）」跨学期匹配；其中课程子串列表支持{" "}
        <code>courseMatchMode: ALL | ANY</code>（内置 5G 示例为 <strong>ALL</strong>，四课均需通过）。竞赛侧始终为名称包含 OR。重算后写入{" "}
        <code>graduation_eval_snapshots</code>。规则变更、重算、导入等操作写入 <code>audit_logs</code>。
      </p>
      <div className="card" style={{ maxWidth: "1100px" }}>
        <p className="small" style={{ marginTop: 0 }}>
          若「重算」提示未找到规则，请先点「写入 5G 产业示例规则」，或通过 <code>POST /api/v1/graduation/rules</code> 写入自定义 <code>ruleSetId</code>。
        </p>
        <div className="row" style={{ marginBottom: "0.75rem", flexWrap: "wrap" }}>
          <button type="button" className="secondary" disabled={busy} onClick={seed5G}>
            写入 5G 产业示例规则
          </button>
          <button type="button" disabled={busy || !ruleId.trim()} onClick={recompute}>
            重算当前规则快照
          </button>
        </div>
        <label className="field" style={{ marginBottom: "0.75rem", display: "block" }}>
          当前规则
          <select value={ruleId} onChange={(e) => setRuleId(e.target.value)} style={{ width: "100%", maxWidth: "560px" }}>
            {rules.length === 0 ? <option value={RULE_ID_5G}>{RULE_ID_5G}（尚未写入库）</option> : null}
            {rules.map((r) => (
              <option key={r._id} value={r._id}>
                {r.name}（{r._id}）
              </option>
            ))}
          </select>
        </label>
        <label style={{ display: "flex", gap: "0.5rem", alignItems: "center", fontSize: "0.9rem" }}>
          <input type="checkbox" checked={eligibleOnly} onChange={(e) => setEligibleOnly(e.target.checked)} />
          仅显示达标（eligible）学生
        </label>
        {msg && <div className="msg ok">{msg}</div>}
        {err && <div className="msg err">{err}</div>}
        {totals && (
          <p className="small">
            快照总条数 {totals.total}，其中达标 {totals.eligibleTotal}；下表最多展示当前筛选条件下的前 2000 条。
          </p>
        )}
      </div>
      <h3 style={{ color: "var(--sy-blue)" }}>快照列表</h3>
      <div className="card" style={{ maxWidth: "1200px" }}>
        <div style={{ overflowX: "auto" }}>
          <table className="data">
            <thead>
              <tr>
                <th>学号</th>
                <th>姓名</th>
                <th>班级</th>
                <th>达标</th>
                <th>缺课（子串）</th>
                <th>竞赛门</th>
                <th>奖项文字门</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {snaps.map((s) => (
                <tr key={s.studentId}>
                  <td>{s.studentId}</td>
                  <td>{s.name ?? "—"}</td>
                  <td>{s.majorClass ?? "—"}</td>
                  <td>{s.eligible ? "是" : "否"}</td>
                  <td style={{ fontSize: "0.75rem" }}>{(s.missingCourseSubstrings ?? []).join("；") || "—"}</td>
                  <td>{s.competitionSatisfied ? "是" : "否"}</td>
                  <td>{s.awardTextSatisfied ? "是" : "否"}</td>
                  <td>
                    <Link to={`/app/students/${encodeURIComponent(s.studentId)}`}>详情</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
