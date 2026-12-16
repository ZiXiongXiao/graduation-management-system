import crypto from "node:crypto";
import type { Request } from "express";
import type { Db } from "mongodb";
import { COL } from "../config/collections.js";
import type { UserDoc } from "../types/auth.js";

const PBKDF2_ITERATIONS = 120000;
const PBKDF2_KEYLEN = 64;
const PBKDF2_DIGEST = "sha512";

export function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const realSalt = salt ?? crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .pbkdf2Sync(password, realSalt, PBKDF2_ITERATIONS, PBKDF2_KEYLEN, PBKDF2_DIGEST)
    .toString("hex");
  return { salt: realSalt, hash };
}

export function verifyPassword(password: string, salt: string, hash: string): boolean {
  const next = hashPassword(password, salt).hash;
  return crypto.timingSafeEqual(Buffer.from(next), Buffer.from(hash));
}

export async function ensureDefaultAdmin(db: Db): Promise<void> {
  const now = new Date();
  const id = "admin";
  const ex = await db.collection<UserDoc>(COL.users).findOne({ _id: id });
  if (ex) return;

  const initialPassword = process.env.DEFAULT_ADMIN_PASSWORD?.trim();
  if (!initialPassword) {
    console.warn("[auth] 未设置 DEFAULT_ADMIN_PASSWORD，跳过默认管理员初始化。");
    return;
  }

  const { salt, hash } = hashPassword(initialPassword);
  await db.collection<UserDoc>(COL.users).insertOne({
    _id: id,
    role: "admin",
    status: "active",
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: now,
    updatedAt: now,
    approvedAt: now,
    approvedBy: "system",
  });
}

export function actorFromHeaders(req: Request): { username: string; role: "admin" | "worker" } | null {
  const username = String(req.headers["x-actor-username"] ?? "").trim();
  const roleRaw = String(req.headers["x-actor-role"] ?? "").trim().toLowerCase();
  const role = roleRaw === "admin" ? "admin" : roleRaw === "worker" ? "worker" : null;
  if (!username || !role) return null;
  return { username, role };
}

export async function requireActiveUser(db: Db, req: Request): Promise<UserDoc | null> {
  const actor = actorFromHeaders(req);
  if (!actor) return null;
  const user = await db.collection<UserDoc>(COL.users).findOne({ _id: actor.username });
  if (!user || user.status !== "active") return null;
  if (user.role !== actor.role) return null;
  return user;
}

export async function requireAdmin(db: Db, req: Request): Promise<UserDoc | null> {
  const user = await requireActiveUser(db, req);
  if (!user || user.role !== "admin") return null;
  return user;
}
