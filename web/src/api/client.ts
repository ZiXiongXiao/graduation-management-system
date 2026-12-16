import { loadSession } from "../session";

/** 开发环境走 Vite proxy（相对路径）；生产同源或由 VITE_API_URL 指定 */
const base = (import.meta.env.VITE_API_URL as string | undefined) ?? "";

/** 与后端 `actorFromHeaders` 对应；自定义 fetch 时请一并带上 */
export function actorHeaders(): Record<string, string> {
  const u = loadSession();
  if (!u) return {};
  return { "X-Actor-Username": u.username, "X-Actor-Role": u.role };
}

export async function apiGet<T>(path: string): Promise<T> {
  const r = await fetch(`${base}${path}`, { headers: { ...actorHeaders() } });
  const text = await r.text();
  if (!r.ok) throw new Error(text);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`接口返回非 JSON（HTTP ${r.status}）：${text.slice(0, 200)}`);
  }
}

export async function apiPostJson<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...actorHeaders() },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? r.statusText);
  return j as T;
}

export async function apiPostMultipart<T>(path: string, form: FormData): Promise<T> {
  const h = new Headers(actorHeaders());
  const r = await fetch(`${base}${path}`, { method: "POST", headers: h, body: form });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? r.statusText);
  return j as T;
}

export async function apiDelete<T>(path: string): Promise<T> {
  const r = await fetch(`${base}${path}`, { method: "DELETE", headers: { ...actorHeaders() } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? r.statusText);
  return j as T;
}
