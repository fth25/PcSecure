import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateResourceMetrics } from "../src/resource-metrics.js";

test("resource metrics report memory immediately and wait for a CPU baseline", () => {
  const metrics = calculateResourceMetrics(
    [{ times: { user: 10, idle: 90 } }],
    undefined,
    16_000,
    4_000
  );

  assert.equal(metrics.cpuUsagePercent, null);
  assert.equal(metrics.cores[0].usagePercent, null);
  assert.equal(metrics.memory.usedBytes, 12_000);
  assert.equal(metrics.memory.usagePercent, 75);
});

test("resource metrics calculate per-core CPU utilization from counter deltas", () => {
  const metrics = calculateResourceMetrics(
    [
      { times: { user: 40, idle: 80 } },
      { times: { user: 50, idle: 130 } }
    ],
    [
      { user: 30, idle: 70 },
      { user: 20, idle: 100 }
    ],
    8_000,
    2_000
  );

  assert.equal(metrics.cores[0].usagePercent, 50);
  assert.equal(metrics.cores[1].usagePercent, 50);
  assert.equal(metrics.cpuUsagePercent, 50);
  assert.equal(metrics.memory.usagePercent, 75);
});

test("resource metrics ignore invalid counter deltas and clamp memory values", () => {
  const metrics = calculateResourceMetrics(
    [{ times: { user: 5, idle: 5 } }],
    [{ user: 10, idle: 10 }],
    0,
    100
  );

  assert.equal(metrics.cpuUsagePercent, null);
  assert.equal(metrics.cores[0].usagePercent, null);
  assert.equal(metrics.memory.usedBytes, 0);
  assert.equal(metrics.memory.usagePercent, null);
});
