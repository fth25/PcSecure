import { createPowerShellSampler } from "./powershell-sampler.js";

export function parseProcessorUtility(rows) {
  if (!Array.isArray(rows)) return null;
  const clamp = (value) =>
    Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
  const valid = rows.filter((row) =>
    row && typeof row.name === "string" && Number.isFinite(row.utility)
  );
  const total = valid.find((row) => row.name === "_Total");
  const cores = valid
    .filter((row) => /^\d+,\d+$/.test(row.name))
    .map((row) => {
      const [group, index] = row.name.split(",").map(Number);
      return { group, index, usagePercent: clamp(row.utility) };
    })
    .sort((left, right) => left.group - right.group || left.index - right.index)
    .map((core) => core.usagePercent);
  if (!total) return null;
  return { totalPercent: clamp(total.utility), corePercents: cores };
}

export function createTaskManagerCpuSampler(scriptPath) {
  return createPowerShellSampler({ scriptPath, parse: parseProcessorUtility });
}
