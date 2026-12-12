import assert from "node:assert/strict";
import { test } from "node:test";
import { createHardwareReport } from "../src/hardware-report.js";

const sampleHardware = {
  cpu: {
    name: "CPU <img src=x onerror=alert(1)>",
    vendor: "Example",
    flags: ["SSE", "<script>"]
  },
  mainboard: { model: "Board" },
  memory: { totalBytes: 8 * 1024 ** 3, modules: [] },
  storage: {
    disks: [{ model: "Disk <one>", sizeBytes: 1024 ** 4, mediaType: "SSD", busType: "NVMe" }],
    volumes: [{ deviceId: "C:", label: "System", sizeBytes: 500 * 1024 ** 3, freeBytes: 125 * 1024 ** 3 }]
  },
  graphics: [],
  about: { operatingSystem: "Test OS" }
};

test("hardware reports serialize complete hardware data as JSON", () => {
  const output = createHardwareReport(
    sampleHardware,
    "json",
    "2026-12-07T12:00:00.000Z"
  );
  const parsed = JSON.parse(output);

  assert.equal(parsed.cpu.name, sampleHardware.cpu.name);
  assert.equal(parsed.storage.disks[0].model, sampleHardware.storage.disks[0].model);
  assert.equal(parsed.generatedAt, "2026-12-07T12:00:00.000Z");
});

test("printable HTML hardware reports escape system-provided text", () => {
  const output = createHardwareReport(sampleHardware, "html");

  assert.match(output, /PCSECURE · SİSTEM RAPORU/);
  assert.match(output, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(output, /&lt;one&gt;/);
  assert.match(output, /Disk bölümü C:/);
  assert.doesNotMatch(output, /<img src=x/);
  assert.doesNotMatch(output, /<one>/);
  assert.doesNotMatch(output, /<script>/);
});

test("hardware report rejects unsupported formats", () => {
  assert.throws(() => createHardwareReport(sampleHardware, "pdf"), TypeError);
});
