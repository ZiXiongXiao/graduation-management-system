import type { Request } from "express";
import type { Db } from "mongodb";
import { COL } from "../config/collections.js";

export type AuditLogInput = {
  action: string;
  resource: string;
  resourceId?: string;
  summary: string;
  detail?: Record<string, unknown>;
};

const DETAIL_MAX_JSON = 12_000;

/**
 * 追加一条审计日志（失败不影响主业务流程）。
 * 调用方通过请求头传入操作者（与前端 localStorage 会话对齐）：
 * `X-Actor-Username`、`X-Actor-Role`（admin | worker）。
 */
export async function writeAuditLog(db: Db, req: Request, input: AuditLogInput): Promise<void> {
  try {
    const username = String(req.headers["x-actor-username"] ?? "").trim() || undefined;
    const role = String(req.headers["x-actor-role"] ?? "").trim() || undefined;
    let detail = input.detail;
    if (detail) {
      try {
        const s = JSON.stringify(detail);
        if (s.length > DETAIL_MAX_JSON) {
          detail = { _truncated: true, preview: s.slice(0, DETAIL_MAX_JSON) };
        }
      } catch {
        detail = { _error: "detail_not_serializable" };
      }
    }
    await db.collection(COL.auditLogs).insertOne({
      createdAt: new Date(),
      action: input.action,
      resource: input.resource,
      resourceId: input.resourceId,
      summary: input.summary,
      detail: detail ?? undefined,
      actor: username || role ? { username, role } : undefined,
      ip: req.ip,
    });
  } catch (e) {
    console.error("[auditLog] insert failed:", e instanceof Error ? e.message : e);
  }
}
