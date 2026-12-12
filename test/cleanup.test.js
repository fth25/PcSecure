import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { scanTempFiles, deleteScannedFiles } from "../src/cleanup.js";

test("cleanup previews only old top-level files and skips files changed after scanning", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "pcsecure-cleanup-test-"));
  try {
    const old = path.join(root, "old.tmp");
    const changed = path.join(root, "changed.tmp");
    const recent = path.join(root, "recent.tmp");
    await mkdir(path.join(root, "nested"));
    await Promise.all([
      writeFile(old, "old"),
      writeFile(changed, "old"),
      writeFile(recent, "recent"),
      writeFile(path.join(root, "nested", "keep.tmp"), "nested")
    ]);
    const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1000);
    await Promise.all([utimes(old, oldDate, oldDate), utimes(changed, oldDate, oldDate)]);

    const preview = await scanTempFiles(root);
    assert.deepEqual(preview.files.map((file) => file.name).sort(), ["changed.tmp", "old.tmp"]);
    await writeFile(changed, "modified");
    const result = await deleteScannedFiles(preview.files);
    assert.equal(result.deleted, 1);
    assert.equal(result.skipped, 1);
    assert.equal(result.bytes, 3);
    assert.equal(await readFile(changed, "utf8"), "modified");
    assert.equal(await readFile(recent, "utf8"), "recent");
    assert.equal(await readFile(path.join(root, "nested", "keep.tmp"), "utf8"), "nested");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
