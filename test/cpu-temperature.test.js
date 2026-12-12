import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCpuTemperature } from "../src/cpu-temperature.js";

test("CPU temperature picks the package sensor and per-core values", () => {
  const parsed = parseCpuTemperature({
    isAdmin: true,
    pawnIoInstalled: true,
    sensors: [
      { name: "Core #1", value: 51.26 },
      { name: "Core #2", value: 55 },
      { name: "CPU Package", value: 60.04 },
      { name: "Core Max", value: 55 }
    ]
  });

  assert.deepEqual(parsed, { status: "ok", mainCelsius: 60, coreCelsius: [51.3, 55] });
  assert.equal(
    parseCpuTemperature({ sensors: [{ name: "Core (Tctl/Tdie)", value: 47 }] }).mainCelsius,
    47
  );
});

test("CPU temperature explains why no valid reading is available", () => {
  const zero = [{ name: "Core (Tctl/Tdie)", value: 0 }];
  assert.equal(parseCpuTemperature({ isAdmin: false, sensors: zero }).status, "needs-admin");
  assert.equal(
    parseCpuTemperature({ isAdmin: true, pawnIoInstalled: false, sensors: zero }).status,
    "needs-pawnio"
  );
  assert.equal(
    parseCpuTemperature({ isAdmin: true, pawnIoInstalled: true, sensors: [] }).status,
    "unavailable"
  );
  assert.equal(parseCpuTemperature(null).status, "needs-admin");
});
