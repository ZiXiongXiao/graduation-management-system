import { Router } from "express";
import { getDb } from "../config/db.js";
import { COL } from "../config/collections.js";
import type { UserDoc } from "../types/auth.js";
import { hashPassword, requireActiveUser, requireAdmin, verifyPassword } from "../lib/auth.js";

export const v1AdminRouter = Router();

v1AdminRouter.post("/auth/register", async (req, res) => {
  try {
    const db = getDb();
    const username = String(req.body?.username ?? "").trim();
    const password = String(req.body?.password ?? "");
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
      res.status(400).json({ ok: false, error: "用户名需为 3-32 位字母数字或 ._-" });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ ok: false, error: "密码至少 6 位" });
      return;
    }
    const now = new Date();
    const ex = await db.collection<UserDoc>(COL.users).findOne({ _id: username });
    if (ex) {
      res.status(409).json({ ok: false, error: "用户名已存在" });
      return;
    }
    const { salt, hash } = hashPassword(password);
    await db.collection<UserDoc>(COL.users).insertOne({
      _id: username,
      role: "worker",
      status: "pending",
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
      updatedAt: now,
    });
    res.json({ ok: true, message: "注册成功，等待管理员审批" });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

v1AdminRouter.post("/auth/login", async (req, res) => {
  try {
    const db = getDb();
    const username = String(req.body?.username ?? "").trim();
    const password = String(req.body?.password ?? "");
    if (!username || !password) {
      res.status(400).json({ ok: false, error: "用户名和密码必填" });
      return;
    }
    const user = await db.collection<UserDoc>(COL.users).findOne({ _id: username });
    if (!user) {
      res.status(404).json({ ok: false, error: "用户不存在" });
      return;
    }
    if (!verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ ok: false, error: "用户名或密码错误" });
      return;
    }
    if (user.status === "pending") {
      res.status(403).json({ ok: false, error: "账号待审批，请联系管理员" });
      return;
    }
    if (user.status === "banned") {
      res.status(403).json({ ok: false, error: "账号已封禁" });
      return;
    }
    res.json({ ok: true, user: { username: user._id, role: user.role } });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

v1AdminRouter.post("/auth/change-password", async (req, res) => {
  try {
    const db = getDb();
    const actor = await requireActiveUser(db, req);
    if (!actor) {
      res.status(401).json({ ok: false, error: "请先登录" });
      return;
    }
    const oldPassword = String(req.body?.oldPassword ?? "");
    const newPassword = String(req.body?.newPassword ?? "");
    if (!oldPassword || newPassword.length < 6) {
      res.status(400).json({ ok: false, error: "旧密码必填，新密码至少 6 位" });
      return;
    }
    if (!verifyPassword(oldPassword, actor.passwordSalt, actor.passwordHash)) {
      res.status(400).json({ ok: false, error: "旧密码不正确" });
      return;
    }
    const { salt, hash } = hashPassword(newPassword);
    await db.collection<UserDoc>(COL.users).updateOne(
      { _id: actor._id },
      { $set: { passwordSalt: salt, passwordHash: hash, updatedAt: new Date() } },
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

v1AdminRouter.get("/admin/users", async (req, res) => {
  try {
    const db = getDb();
    const admin = await requireAdmin(db, req);
    if (!admin) {
      res.status(403).json({ ok: false, error: "仅管理员可访问" });
      return;
    }
    const rows = await db
      .collection<UserDoc>(COL.users)
      .find({})
      .project({
        _id: 1,
        role: 1,
        status: 1,
        createdAt: 1,
        updatedAt: 1,
        approvedAt: 1,
        approvedBy: 1,
        bannedAt: 1,
        bannedBy: 1,
      })
      .sort({ createdAt: -1 })
      .toArray();
    res.json({ ok: true, users: rows });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

v1AdminRouter.post("/admin/users/:id/approve", async (req, res) => {
  try {
    const db = getDb();
    const admin = await requireAdmin(db, req);
    if (!admin) {
      res.status(403).json({ ok: false, error: "仅管理员可操作" });
      return;
    }
    const id = String(req.params.id ?? "").trim();
    if (!id || id === "admin") {
      res.status(400).json({ ok: false, error: "无效用户" });
      return;
    }
    const now = new Date();
    const r = await db.collection<UserDoc>(COL.users).updateOne(
      { _id: id },
      {
        $set: {
          status: "active",
          role: "worker",
          approvedAt: now,
          approvedBy: admin._id,
          bannedAt: undefined,
          bannedBy: undefined,
          updatedAt: now,
        },
      },
    );
    if (r.matchedCount === 0) {
      res.status(404).json({ ok: false, error: "用户不存在" });
      return;
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

v1AdminRouter.post("/admin/users/:id/ban", async (req, res) => {
  try {
    const db = getDb();
    const admin = await requireAdmin(db, req);
    if (!admin) {
      res.status(403).json({ ok: false, error: "仅管理员可操作" });
      return;
    }
    const id = String(req.params.id ?? "").trim();
    if (!id || id === "admin") {
      res.status(400).json({ ok: false, error: "无效用户" });
      return;
    }
    const now = new Date();
    const r = await db.collection<UserDoc>(COL.users).updateOne(
      { _id: id },
      { $set: { status: "banned", bannedAt: now, bannedBy: admin._id, updatedAt: now } },
    );
    if (r.matchedCount === 0) {
      res.status(404).json({ ok: false, error: "用户不存在" });
      return;
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

v1AdminRouter.post("/admin/users/:id/unban", async (req, res) => {
  try {
    const db = getDb();
    const admin = await requireAdmin(db, req);
    if (!admin) {
      res.status(403).json({ ok: false, error: "仅管理员可操作" });
      return;
    }
    const id = String(req.params.id ?? "").trim();
    if (!id || id === "admin") {
      res.status(400).json({ ok: false, error: "无效用户" });
      return;
    }
    const now = new Date();
    const r = await db.collection<UserDoc>(COL.users).updateOne(
      { _id: id },
      {
        $set: {
          status: "active",
          role: "worker",
          updatedAt: now,
        },
        $unset: {
          bannedAt: "",
          bannedBy: "",
        },
      },
    );
    if (r.matchedCount === 0) {
      res.status(404).json({ ok: false, error: "用户不存在" });
      return;
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

v1AdminRouter.delete("/admin/users/:id", async (req, res) => {
  try {
    const db = getDb();
    const admin = await requireAdmin(db, req);
    if (!admin) {
      res.status(403).json({ ok: false, error: "仅管理员可操作" });
      return;
    }
    const id = String(req.params.id ?? "").trim();
    if (!id || id === "admin" || id === admin._id) {
      res.status(400).json({ ok: false, error: "该用户不可删除" });
      return;
    }
    const r = await db.collection<UserDoc>(COL.users).deleteOne({ _id: id });
    if (r.deletedCount === 0) {
      res.status(404).json({ ok: false, error: "用户不存在" });
      return;
    }
    res.json({ ok: true, deleted: 1 });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});

/**
 * 清空当前库中的业务集合（测试用）。生产环境请用 ADMIN_CLEAR_TOKEN 保护。
 * POST /api/v1/admin/clear-all-data
 * JSON body: { "confirm": "DELETE_ALL_BUSINESS_DATA" }
 */
v1AdminRouter.post("/admin/clear-all-data", async (req, res) => {
  const db = getDb();
  const admin = await requireAdmin(db, req);
  if (!admin) {
    res.status(403).json({ ok: false, error: "仅管理员可执行" });
    return;
  }
  const token = process.env.ADMIN_CLEAR_TOKEN?.trim();
  if (token) {
    const h = String(req.headers["x-admin-token"] ?? "");
    if (h !== token) {
      res.status(403).json({ ok: false, error: "需要正确的 X-Admin-Token" });
      return;
    }
  }
  if (req.body?.confirm !== "DELETE_ALL_BUSINESS_DATA") {
    res.status(400).json({
      ok: false,
      error: '请在 JSON body 中设置 confirm 为字面量 "DELETE_ALL_BUSINESS_DATA"',
    });
    return;
  }
  try {
    const r1 = await db.collection(COL.students).deleteMany({});
    const r2 = await db.collection(COL.courseOfferings).deleteMany({});
    const r3 = await db.collection(COL.importBatches).deleteMany({});
    const r4 = await db.collection(COL.graduationRuleSets).deleteMany({});
    const r5 = await db.collection(COL.graduationEvalSnapshots).deleteMany({});
    const r6 = await db.collection(COL.auditLogs).deleteMany({});
    const r7 = await db.collection(COL.studentFilterHistory).deleteMany({});
    res.json({
      ok: true,
      deleted: {
        students: r1.deletedCount,
        course_offerings: r2.deletedCount,
        import_batches: r3.deletedCount,
        graduation_rule_sets: r4.deletedCount,
        graduation_eval_snapshots: r5.deletedCount,
        audit_logs: r6.deletedCount,
        student_filter_history: r7.deletedCount,
      },
    });
  } catch (e) {
    res.status(500).json({
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    });
  }
});
