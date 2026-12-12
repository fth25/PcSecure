import assert from "node:assert/strict";
import { test } from "node:test";
import { createActivityCsv } from "../src/activity-export.js";

test("activity CSV exports process and network diagnostics in one timestamped file", () => {
  const csv = createActivityCsv({
    sampledAt: 1_700_000_000_000,
    processes: [{
      pid: 123,
      parentPid: 0,
      name: "browser.exe",
      state: "running",
      cpuPercent: 12.5,
      memoryBytes: 1024,
      isSameExecutableChild: true,
      canTerminate: true
    }],
    network: [{
      interfaceName: "Ethernet",
      operstate: "up",
      isDefault: true,
      speedMbps: 1000,
      rxBytesPerSecond: 100,
      txBytesPerSecond: 50,
      rxErrors: 0,
      txErrors: 1,
      rxDropped: 0,
      txDropped: 0
    }]
  });

  assert.match(csv, /"record_type","sampled_at","process_or_interface"/);
  assert.match(csv, /"process","2023-11-14T22:13:20\.000Z","browser\.exe","123","0","helper"/);
  assert.match(csv, /"network","2023-11-14T22:13:20\.000Z","Ethernet"/);
});

test("activity CSV escapes quotes and neutralizes spreadsheet formulas in names", () => {
  const csv = createActivityCsv({
    sampledAt: Date.now(),
    processes: [{
      pid: 1,
      parentPid: null,
      name: '=HYPERLINK("https://example.invalid")',
      state: "running",
      cpuPercent: null,
      memoryBytes: null,
      isSameExecutableChild: false,
      canTerminate: false
    }],
    network: []
  });

  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid""\)"/);
});

test("activity CSV rejects invalid or excessively large snapshots", () => {
  assert.throws(() => createActivityCsv(null), TypeError);
  assert.throws(() => createActivityCsv({
    sampledAt: "invalid",
    processes: [],
    network: []
  }), TypeError);
  assert.throws(() => createActivityCsv({
    sampledAt: Date.now(),
    processes: [{
      pid: 0,
      parentPid: null,
      name: "bad.exe",
      state: "running",
      cpuPercent: 0,
      memoryBytes: 0,
      isSameExecutableChild: false,
      canTerminate: true
    }],
    network: []
  }), RangeError);
  assert.throws(() => createActivityCsv({
    sampledAt: Date.now(),
    processes: new Array(10_001).fill({}),
    network: []
  }), RangeError);
});
