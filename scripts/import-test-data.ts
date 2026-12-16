/**
 * 从「数据/待导入/拆分结果」批量导入往年课程成绩（单课 xlsx），不导入竞赛等其它类型。
 * 用法：项目根目录 `npm run import:test`；加 `--clear` 先清空相关业务集合再导入。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectDb, closeDb } from "../server/config/db.js";
import { COL } from "../server/config/collections.js";
import {
  importCourseGradebookSingle,
  logImportBatch,
} from "../server/services/courseGradebookImport.js";
import { ImportDocumentTypes } from "../server/types/domain.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

const SPLIT_RESULT_DIR = path.join(root, "数据", "待导入", "拆分结果");

function collectXlsx(dir: string): string[] {
  const out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...collectXlsx(p));
    else if (ent.name.endsWith(".xlsx")) out.push(p);
  }
  return out;
}

function semesterFromPath(filePath: string): string {
  const s = filePath.replace(/\\/g, "/");
  const mAut = s.match(/(\d{4})年秋季/);
  if (mAut) return `${mAut[1]}秋季`;
  const mSpr = s.match(/(\d{4})年春季/);
  if (mSpr) return `${mSpr[1]}春季`;
  return "未知学期";
}

async function main() {
  if (!fs.existsSync(SPLIT_RESULT_DIR)) {
    throw new Error(`拆分结果目录不存在: ${SPLIT_RESULT_DIR}`);
  }

  const files = collectXlsx(SPLIT_RESULT_DIR).sort();

  const db = await connectDb();
  if (process.argv.includes("--clear")) {
    await db.collection(COL.students).deleteMany({});
    await db.collection(COL.courseOfferings).deleteMany({});
    await db.collection(COL.importBatches).deleteMany({});
    await db.collection(COL.graduationRuleSets).deleteMany({});
    await db.collection(COL.graduationEvalSnapshots).deleteMany({});
    await db.collection(COL.auditLogs).deleteMany({});
    await db.collection(COL.studentFilterHistory).deleteMany({});
    console.log(
      "已清空 students / course_offerings / import_batches / graduation_* / audit_logs / student_filter_history",
    );
  }

  console.log(`数据源: ${path.relative(root, SPLIT_RESULT_DIR)}`);
  console.log(`拆分课程 xlsx 文件数（递归子目录）: ${files.length}`);

  let totalRows = 0;
  const batchBase = `import_grades_${Date.now().toString(36)}`;
  const unknownSemester: string[] = [];

  for (let i = 0; i < files.length; i++) {
    const fp = files[i]!;
    const semester = semesterFromPath(fp);
    if (semester === "未知学期") unknownSemester.push(path.relative(root, fp));
    const buf = fs.readFileSync(fp);
    const batch = `${batchBase}_${i}`;
    const stem = path.basename(fp, ".xlsx");
    const stats = await importCourseGradebookSingle(
      db,
      buf,
      semester,
      batch,
      { fileStem: stem },
      path.relative(root, fp),
    );
    totalRows += stats.rows;
    await logImportBatch(db, {
      batchId: batch,
      documentType: ImportDocumentTypes.COURSE_GRADEBOOK_SINGLE,
      semester,
      filename: path.relative(root, fp),
      stats: { ...stats },
    });
    if ((i + 1) % 5 === 0 || i === files.length - 1) {
      console.log(`  进度 ${i + 1}/${files.length} 累计行 ${totalRows}`);
    }
  }

  if (unknownSemester.length) {
    console.warn(
      `警告：${unknownSemester.length} 个文件路径中未匹配到「YYYY年秋季/YYYY年春季」，已按「未知学期」入库，请检查目录命名：`,
    );
    for (const rel of unknownSemester.slice(0, 15)) console.warn(`  - ${rel}`);
    if (unknownSemester.length > 15) console.warn(`  … 另有 ${unknownSemester.length - 15} 条`);
  }

  const students = await db.collection("students").estimatedDocumentCount();
  const offerings = await db.collection("course_offerings").estimatedDocumentCount();
  console.log(`完成（仅课程成绩）。students≈${students}, course_offerings≈${offerings}, 课程行累计=${totalRows}`);
  await closeDb();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
