/**
 * Multer / multipart 常把 UTF-8 文件名按 latin1 逐字节读入，导致「智能机器人」显示为「æ™ºèƒ½æœºå™¨」等。
 * 已在库内的错误字符串可用本函数在读取时纠偏；新上传在路由里对 originalname 调用一次即可。
 */
export function repairMisdecodedUtf8Filename(name: string): string {
  if (!name) return name;
  if (/[\u4e00-\u9fff]/.test(name)) return name;
  try {
    const buf = Buffer.from(name, "latin1");
    const decoded = buf.toString("utf8");
    if (decoded.includes("\uFFFD")) return name;
    if (!/[\u4e00-\u9fff]/.test(decoded)) return name;
    return decoded;
  } catch {
    return name;
  }
}

const IMPORT_SUMMARY_PREFIXES = [
  "导入成绩总册 ",
  "导入单门课程表 ",
  "导入竞赛大表 ",
  "导入往届结业名单 ",
] as const;

/** 审计摘要前缀为固定中文，后缀为文件名时修复后缀 */
export function repairImportAuditSummary(summary: string): string {
  if (!summary) return summary;
  for (const p of IMPORT_SUMMARY_PREFIXES) {
    if (summary.startsWith(p)) {
      return p + repairMisdecodedUtf8Filename(summary.slice(p.length));
    }
  }
  return summary;
}
