import assert from "node:assert/strict";
import { test } from "node:test";
import { createBenchmarkCsv } from "../src/benchmark-export.js";

test("benchmark CSV contains saved results and rejects invalid history", () => {
  const csv = createBenchmarkCsv([{
    mode: "multi",
    workers: 8,
    durationMs: 1500,
    score: 123456,
    recordedAt: "2023-11-14T22:13:20.000Z"
  }]);

  assert.match(csv, /"recorded_at","mode","workers","duration_ms","score_ops_per_second"/);
  assert.match(csv, /"2023-11-14T22:13:20\.000Z","multi","8","1500","123456"/);
  assert.throws(() => createBenchmarkCsv([{ mode: "bad" }]), TypeError);
  assert.throws(() => createBenchmarkCsv(null), TypeError);
});
