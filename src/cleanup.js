import { lstat, readdir, unlink } from "node:fs/promises";
import path from "node:path";

export const CLEANUP_MIN_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_FILES = 2000;

export async function scanTempFiles(root, now = Date.now()) {
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) {
    throw new Error("Geçici dosya klasörü güvenli bir dizin değil.");
  }
  const files = [];
  let skipped = 0;
  let truncated = false;
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isFile() || entry.isSymbolicLink()) continue;
    const filePath = path.join(root, entry.name);
    try {
      const info = await lstat(filePath);
      if (!info.isFile() || info.isSymbolicLink() || now - info.mtimeMs < CLEANUP_MIN_AGE_MS) continue;
      if (files.length >= MAX_FILES) {
        truncated = true;
        break;
      }
      files.push({ path: filePath, name: entry.name, size: info.size, mtimeMs: info.mtimeMs, ino: info.ino, dev: info.dev });
    } catch (error) {
      skipped++;
    }
  }
  return { files, skipped, truncated };
}

export async function deleteScannedFiles(files, now = Date.now()) {
  let deleted = 0;
  let bytes = 0;
  let skipped = 0;
  for (const file of files) {
    try {
      const info = await lstat(file.path);
      if (!info.isFile() || info.isSymbolicLink() ||
          info.size !== file.size || info.mtimeMs !== file.mtimeMs ||
          info.ino !== file.ino || info.dev !== file.dev ||
          now - info.mtimeMs < CLEANUP_MIN_AGE_MS) {
        skipped++;
        continue;
      }
      await unlink(file.path);
      deleted++;
      bytes += file.size;
    } catch (error) {
      skipped++;
    }
  }
  return { deleted, bytes, skipped };
}
