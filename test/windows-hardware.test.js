import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("Windows inventory provides CPU, memory, and graphics records", {
  skip: process.platform !== "win32"
}, async () => {
  const { stdout } = await promisify(execFile)(
    "powershell.exe",
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", path.join(root, "src", "windows-hardware.ps1")],
    { timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024 }
  );
  const hardware = JSON.parse(stdout);

  assert.ok(hardware.cpu.name);
  assert.ok(hardware.cpu.cores > 0);
  assert.ok(Array.isArray(hardware.cpu.flags));
  assert.ok(hardware.memory.totalBytes > 0);
  assert.ok(Array.isArray(hardware.memory.modules));
  assert.ok(Array.isArray(hardware.graphics));
});
