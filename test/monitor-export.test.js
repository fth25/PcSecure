import assert from "node:assert/strict";
import { test } from "node:test";
import { createMonitorCsv } from "../src/monitor-export.js";

test("monitor CSV contains timestamps and both resource series", () => {
  const csv = createMonitorCsv([{
    timestamp: 1_700_000_000_000,
    cpu: 52.4,
    memory: 71
  }]);

  assert.match(csv, /"timestamp","cpu_percent","memory_percent"/);
  assert.match(csv, /"2023-11-14T22:13:20\.000Z","52\.4","71"/);
});

test("monitor CSV rejects invalid or excessively large sample sets", () => {
  assert.throws(() => createMonitorCsv([null]), TypeError);
  assert.throws(() => createMonitorCsv([{ timestamp: "invalid", cpu: null, memory: 50 }]), TypeError);
  assert.throws(() => createMonitorCsv([{ timestamp: Date.now(), cpu: 101, memory: 50 }]), RangeError);
  assert.throws(() => createMonitorCsv(new Array(601).fill({
    timestamp: Date.now(),
    cpu: 1,
    memory: 1
  })), RangeError);
});
