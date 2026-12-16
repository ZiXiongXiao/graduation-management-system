import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import cors from "cors";
import express from "express";
import { closeDb, connectDb } from "./config/db.js";
import { ensureIndexes } from "./services/ensureIndexes.js";
import { ensureDefaultAdmin } from "./lib/auth.js";
import { v1ImportRouter } from "./routes/v1Import.js";
import { v1AdminRouter } from "./routes/v1Admin.js";
import { v1StudentsRouter } from "./routes/v1Students.js";
import { v1GraduationRouter } from "./routes/v1Graduation.js";
import { v1AuditRouter } from "./routes/v1Audit.js";

const app = express();
const preferredPort = Number(process.env.PORT ?? 5019);
const maxPortAttempts = Number(process.env.PORT_RETRY_COUNT ?? 20);
const host = process.env.BIND_HOST ?? "127.0.0.1";

app.use(cors());
app.use(express.json({ limit: "4mb" }));

const webDist = path.join(process.cwd(), "web", "dist");

const apiIndex = {
  name: "front-back-app-19",
  status: "running",
  api: {
    importXlsx: "POST /api/v1/import/xlsx (multipart: file, documentType, semester?...)",
    documentTypes: "GET /api/v1/import/document-types",
    stats: "GET /api/v1/stats/summary",
    students: "GET /api/v1/students?q=&limit=&skip=",
    studentNoNameConflicts: "GET /api/v1/students/student-no-name-conflicts",
    studentFilterHistory: "GET /api/v1/students/filter-history?limit= | DELETE /api/v1/students/filter-history/:id",
    studentById: "GET /api/v1/students/:id",
    importBatches: "GET /api/v1/import/batches",
    courseOfferings: "GET /api/v1/catalog/course-offerings",
    graduationProjects: "GET /api/v1/catalog/graduation-projects",
    microMajorOptions: "GET /api/v1/catalog/micro-major-options?zcYear=",
    industryProgramPresets: "GET /api/v1/catalog/industry-program-presets",
    graduationRules: "GET /api/v1/graduation/rules",
    graduationRulesPost: "POST /api/v1/graduation/rules",
    graduationSeed5g: "POST /api/v1/graduation/rules/seed-5g",
    graduationRecompute: "POST /api/v1/graduation/recompute body: { ruleSetId }",
    graduationSnapshots: "GET /api/v1/graduation/snapshots?ruleSetId=&eligibleOnly=&limit=",
    auditLogs: "GET /api/v1/audit/logs?limit=&actionPrefix=",
    clearData: 'POST /api/v1/admin/clear-all-data body.confirm="DELETE_ALL_BUSINESS_DATA"',
  },
};

app.get("/api", (_req, res) => {
  res.json(apiIndex);
});

app.get("/", (_req, res) => {
  const idx = path.join(webDist, "index.html");
  if (fs.existsSync(idx)) {
    res.sendFile(idx);
    return;
  }
  res.json(apiIndex);
});

app.use("/api/v1", v1ImportRouter);
app.use("/api/v1", v1AdminRouter);
app.use("/api/v1", v1StudentsRouter);
app.use("/api/v1", v1GraduationRouter);
app.use("/api/v1", v1AuditRouter);

if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get(/^\/(?!api\/).+/, (req, res, next) => {
    if (req.method !== "GET") return next();
    res.sendFile(path.join(webDist, "index.html"));
  });
}

function listenOnce(server: http.Server, port: number, hostname: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      server.off("error", onError);
      reject(err);
    };
    server.once("error", onError);
    server.listen(port, hostname, () => {
      server.off("error", onError);
      resolve();
    });
  });
}

function printPortInUseHelp(port: number): void {
  console.error(`\n[front-back-app-19] Port ${port} is already in use on ${host}.`);
  console.error("Options:");
  console.error(`  1) Use another port:  set PORT=5020  (or add to .env)`);
  console.error("  2) Stop the old Node process (PowerShell example):");
  console.error(
    `     Get-NetTCPConnection -LocalPort ${port} -ErrorAction SilentlyContinue | Select-Object -Property LocalPort,OwningProcess`,
  );
  console.error("     Stop-Process -Id <OwningProcess> -Force\n");
}

async function main() {
  const db = await connectDb();
  await ensureIndexes(db);
  await ensureDefaultAdmin(db);

  const server = http.createServer(app);
  let boundPort = preferredPort;
  let listening = false;

  for (let i = 0; i < maxPortAttempts; i++) {
    try {
      await listenOnce(server, boundPort, host);
      listening = true;
      break;
    } catch (err) {
      const e = err as NodeJS.ErrnoException;
      if (e.code !== "EADDRINUSE") throw err;
      if (i === 0) printPortInUseHelp(boundPort);
      if (i === maxPortAttempts - 1) {
        console.error(
          `[front-back-app-19] Gave up after ${maxPortAttempts} attempts (from port ${preferredPort}).`,
        );
        process.exit(1);
      }
      boundPort += 1;
      console.warn(`[front-back-app-19] Retrying on port ${boundPort}...`);
    }
  }

  if (!listening) {
    console.error("[front-back-app-19] Failed to bind any port.");
    process.exit(1);
  }

  console.log(`front-back-app-19 listening on http://${host}:${boundPort}`);

  const shutdown = (signal: string) => {
    console.log(`\n[front-back-app-19] ${signal} received, closing...`);
    server.close((closeErr) => {
      if (closeErr) console.error(closeErr);
      void closeDb().finally(() => process.exit(closeErr ? 1 : 0));
    });
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
