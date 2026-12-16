/** 竞赛截止日期：规范为 YYYY-MM-DD，供字符串比较（库内 competitionTime 多为 ISO 日期） */
export function parseCompetitionCutoffYmd(raw: unknown): string | null {
  const s0 = String(raw ?? "").trim();
  if (!s0) return null;
  const s = s0.replace(/\//g, "-").replace(/年/g, "-").replace(/月/g, "-").replace(/日/g, "");
  const m = s.match(/(\d{4})\D*(\d{1,2})\D*(\d{1,2})/);
  if (m) {
    const y = m[1]!;
    const mo = m[2]!.padStart(2, "0");
    const d = m[3]!.padStart(2, "0");
    return `${y}-${mo}-${d}`;
  }
  const t = Date.parse(s0);
  if (!Number.isNaN(t)) return new Date(t).toISOString().slice(0, 10);
  return null;
}

/** 结业筛选及格线：默认 60，限制在 1–100 */
export function parsePassingScoreMin(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 60;
  return Math.min(100, Math.max(1, Math.floor(n)));
}
