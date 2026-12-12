import { normalizeBenchmarkHistory } from "./benchmark-history.js";

function csvCell(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

export function createBenchmarkCsv(history) {
  const rows = [["recorded_at", "mode", "workers", "duration_ms", "score_ops_per_second"]];
  for (const entry of normalizeBenchmarkHistory(history)) {
    rows.push([
      new Date(entry.recordedAt).toISOString(),
      entry.mode,
      entry.workers,
      entry.durationMs,
      entry.score
    ]);
  }
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
