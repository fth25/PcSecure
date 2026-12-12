function csvCell(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function percentage(value, field) {
  if (value === null || value === undefined) return "";
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new RangeError(`${field} must be a percentage from 0 to 100.`);
  }
  return value;
}

export function createMonitorCsv(samples) {
  if (!Array.isArray(samples) || samples.length > 600) {
    throw new RangeError("Monitor export must contain at most 600 samples.");
  }
  const rows = [["timestamp", "cpu_percent", "memory_percent"]];
  for (const sample of samples) {
    if (!sample || typeof sample !== "object" || Array.isArray(sample)) {
      throw new TypeError("Every monitor sample must be an object.");
    }
    const timestamp = new Date(sample?.timestamp);
    if (!Number.isFinite(timestamp.getTime())) {
      throw new TypeError("Every monitor sample must have a valid timestamp.");
    }
    rows.push([
      timestamp.toISOString(),
      percentage(sample.cpu, "CPU"),
      percentage(sample.memory, "Memory")
    ]);
  }
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
