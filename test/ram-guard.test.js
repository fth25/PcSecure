import assert from "node:assert/strict";
import { test } from "node:test";
import {
  evaluateRamThreshold,
  validateRamGuardSettings
} from "../src/ram-guard.js";

test("RAM guard settings accept a user-selected threshold", () => {
  assert.deepEqual(
    validateRamGuardSettings({ thresholdPercent: 87, enabled: true }),
    { thresholdPercent: 87, enabled: true }
  );
});

test("RAM guard settings reject out-of-range thresholds and invalid toggles", () => {
  assert.throws(
    () => validateRamGuardSettings({ thresholdPercent: 49, enabled: true }),
    RangeError
  );
  assert.throws(
    () => validateRamGuardSettings({ thresholdPercent: 85, enabled: "yes" }),
    TypeError
  );
});

test("RAM threshold triggers once and rearms below the hysteresis band", () => {
  assert.deepEqual(evaluateRamThreshold(85, 85, false), {
    trigger: true,
    latched: true
  });
  assert.deepEqual(evaluateRamThreshold(82, 85, true), {
    trigger: false,
    latched: true
  });
  assert.deepEqual(evaluateRamThreshold(80, 85, true), {
    trigger: false,
    latched: false
  });
  assert.deepEqual(evaluateRamThreshold(85, 85, false), {
    trigger: true,
    latched: true
  });
});

test("RAM threshold does not trigger when usage is unavailable", () => {
  assert.deepEqual(evaluateRamThreshold(null, 85, false), {
    trigger: false,
    latched: false
  });
});

test("Windows standby-cache script compiles safely in dry-run mode", {
  skip: process.platform !== "win32"
}, async () => {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { fileURLToPath } = await import("node:url");
  const { dirname, resolve } = await import("node:path");
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const { stdout } = await promisify(execFile)(
    "powershell.exe",
    [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-File",
      resolve(root, "src", "clear-standby-cache.ps1"),
      "-DryRun"
    ],
    { timeout: 15_000, windowsHide: true }
  );
  const result = JSON.parse(stdout);

  assert.equal(result.supported, true);
  assert.equal(result.operation, "PurgeWindowsStandbyList");
  assert.equal(result.systemInformationClass, 80);
  assert.equal(result.command, 4);
});
