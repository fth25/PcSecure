import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appendBenchmarkResult,
  MAX_BENCHMARK_HISTORY,
  normalizeBenchmarkHistory
} from "../src/benchmark-history.js";

const result = {
  mode: "single",
  workers: 1,
  durationMs: 1500,
  score: 1250
};

test("benchmark history appends dated results and keeps the newest entries", () => {
  const history = Array.from({ length: MAX_BENCHMARK_HISTORY }, (_, index) => ({
    ...result,
    score: index,
    recordedAt: new Date(index * 1000).toISOString()
  }));
  const updated = appendBenchmarkResult(history, result, "2026-12-07T12:00:00.000Z");

  assert.equal(updated.length, MAX_BENCHMARK_HISTORY);
  assert.equal(updated[0].score, 1);
  assert.equal(updated.at(-1).score, result.score);
  assert.equal(updated.at(-1).recordedAt, "2026-12-07T12:00:00.000Z");
});

test("benchmark history rejects invalid persisted records", () => {
  assert.throws(() => normalizeBenchmarkHistory({}), TypeError);
  assert.throws(() => normalizeBenchmarkHistory([{ ...result, mode: "unknown" }]), TypeError);
});
