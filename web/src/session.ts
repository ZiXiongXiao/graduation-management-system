export type UserRole = "admin" | "worker";

export type SessionUser = {
  username: string;
  role: UserRole;
};

const KEY = "fb19_session";

export function loadSession(): SessionUser | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as SessionUser;
    if (!o?.username || (o.role !== "admin" && o.role !== "worker")) return null;
    return o;
  } catch {
    return null;
  }
}

export function saveSession(u: SessionUser): void {
  localStorage.setItem(KEY, JSON.stringify(u));
}

export function clearSession(): void {
  localStorage.removeItem(KEY);
}

export function isAdmin(u: SessionUser | null): boolean {
  return u?.role === "admin";
}
