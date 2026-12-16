/**
 * 将「2025年春季」「2025春」等与库内 `2025春季` 等学期字符串对齐并比较先后。
 * 春 < 夏 < 秋 < 冬；同年份按季节排序。
 */

export function normalizeSemesterLabel(raw: string): string {
  let s = String(raw ?? "").trim().replace(/\s+/g, "");
  s = s.replace(/年(?=[春夏秋冬])/g, "");
  if (/^\d{4}春(?!季)/u.test(s)) s = s.replace(/^(\d{4})春/u, "$1春季");
  if (/^\d{4}秋(?!季)/u.test(s)) s = s.replace(/^(\d{4})秋/u, "$1秋季");
  if (/^\d{4}夏(?!季)/u.test(s)) s = s.replace(/^(\d{4})夏/u, "$1夏季");
  if (/^\d{4}冬(?!季)/u.test(s)) s = s.replace(/^(\d{4})冬/u, "$1冬季");
  return s;
}

function seasonOrderFromLabel(s: string): number {
  if (/秋/u.test(s)) return 3;
  if (/夏/u.test(s)) return 2;
  if (/冬/u.test(s)) return 4;
  if (/春/u.test(s)) return 1;
  return 0;
}

/** 单调整数：越大表示学期越晚；无法解析返回 null */
export function parseSemesterRank(sem: string): number | null {
  const s = normalizeSemesterLabel(sem);
  const m = s.match(/^(\d{4})/u);
  if (!m) return null;
  const y = Number(m[1]);
  if (!Number.isFinite(y)) return null;
  const ord = seasonOrderFromLabel(s);
  if (ord === 0) return null;
  return y * 10 + ord;
}

export function semesterNotAfterMax(sem: string, maxSem: string): boolean {
  const a = parseSemesterRank(sem);
  const b = parseSemesterRank(maxSem);
  if (a === null || b === null) return true;
  return a <= b;
}
