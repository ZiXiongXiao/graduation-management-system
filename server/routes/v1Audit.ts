import { Router } from "express";
import { getDb } from "../config/db.js";
import { COL } from "../config/collections.js";
import { repairImportAuditSummary, repairMisdecodedUtf8Filename } from "../lib/filenameUtf8.js";

export const v1AuditRouter = Router();

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** GET /api/v1/audit/logs?limit=100&actionPrefix= */
v1AuditRouter.get("/audit/logs", async (req, res) => {
  try {
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
    const actionPrefix = String(req.query.actionPrefix ?? "").trim();
    const filter: Record<string, unknown> = {};
    if (actionPrefix) {
      filter.action = new RegExp(`^${escapeRegex(actionPrefix)}`);
    }
    const rows = await getDb()
      .collection(COL.auditLogs)
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
    const logs = rows.map((row) => {
      const summary =
        typeof row.summary === "string" ? repairImportAuditSummary(row.summary) : row.summary;
      let detail = row.detail;
      if (detail && typeof detail === "object" && !Array.isArray(detail)) {
        const d = detail as Record<string, unknown>;
        if (typeof d.filename === "string") {
          detail = { ...d, filename: repairMisdecodedUtf8Filename(d.filename) };
        }
      }
      return { ...row, summary, detail };
    });
    res.json({ ok: true, logs });
  } catch (e) {
    res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) });
  }
});
