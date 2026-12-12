export const MAX_BENCHMARK_HISTORY = 20;

function validateEntry(entry) {
  if (
    !entry ||
    (entry.mode !== "single" && entry.mode !== "multi") ||
    !Number.isInteger(entry.workers) ||
    entry.workers < 1 ||
    !Number.isFinite(entry.durationMs) ||
    entry.durationMs <= 0 ||
    !Number.isFinite(entry.score) ||
    entry.score < 0 ||
    typeof entry.recordedAt !== "string" ||
    Number.isNaN(Date.parse(entry.recordedAt))
  ) {
    throw new TypeError("Benchmark history contains an invalid entry.");
  }

  return {
    mode: entry.mode,
    workers: entry.workers,
    durationMs: entry.durationMs,
    score: entry.score,
    recordedAt: entry.recordedAt
  };
}

export function normalizeBenchmarkHistory(history) {
  if (!Array.isArray(history)) {
    throw new TypeError("Benchmark history must be an array.");
  }
  return history.map(validateEntry).slice(-MAX_BENCHMARK_HISTORY);
}

export function appendBenchmarkResult(history, result, recordedAt = new Date().toISOString()) {
  const current = normalizeBenchmarkHistory(history);
  const next = validateEntry({ ...result, recordedAt });
  return [...current, next].slice(-MAX_BENCHMARK_HISTORY);
}
