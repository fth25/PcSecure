export const DEFAULT_MONITOR_SETTINGS = Object.freeze({
  intervalMs: 1200,
  cpuAlertsEnabled: false,
  memoryAlertsEnabled: false,
  cpuThresholdPercent: 85,
  memoryThresholdPercent: 85
});

const VALID_INTERVALS = new Set([1200, 2000, 5000]);

export function validateMonitorSettings(candidate) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    throw new TypeError("Monitor settings must be an object.");
  }
  if (!VALID_INTERVALS.has(candidate.intervalMs)) {
    throw new RangeError("Monitor interval must be 1200, 2000, or 5000 milliseconds.");
  }
  if (Object.hasOwn(candidate, "alertsEnabled") && typeof candidate.alertsEnabled !== "boolean") {
    throw new TypeError("Monitor alerts must be enabled or disabled.");
  }
  for (const [name, value] of [
    ["CPU", candidate.cpuAlertsEnabled],
    ["Memory", candidate.memoryAlertsEnabled]
  ]) {
    if (value !== undefined && typeof value !== "boolean") {
      throw new TypeError(`${name} alerts must be enabled or disabled.`);
    }
  }
  const cpuAlertsEnabled = candidate.cpuAlertsEnabled ?? candidate.alertsEnabled;
  const memoryAlertsEnabled = candidate.memoryAlertsEnabled ?? candidate.alertsEnabled;
  if (typeof cpuAlertsEnabled !== "boolean" || typeof memoryAlertsEnabled !== "boolean") {
    throw new TypeError("CPU and memory alerts must be enabled or disabled.");
  }
  for (const [name, value] of [
    ["CPU", candidate.cpuThresholdPercent],
    ["Memory", candidate.memoryThresholdPercent]
  ]) {
    if (!Number.isInteger(value) || value < 50 || value > 99) {
      throw new RangeError(`${name} alert threshold must be between 50 and 99 percent.`);
    }
  }
  return {
    intervalMs: candidate.intervalMs,
    cpuAlertsEnabled,
    memoryAlertsEnabled,
    cpuThresholdPercent: candidate.cpuThresholdPercent,
    memoryThresholdPercent: candidate.memoryThresholdPercent
  };
}

export function evaluateMonitorThreshold(usagePercent, thresholdPercent, latched) {
  if (!Number.isFinite(usagePercent) || usagePercent < 0 || usagePercent > 100) {
    return { latched, trigger: false };
  }
  if (latched) {
    const nextLatched = usagePercent > thresholdPercent - 5;
    return { latched: nextLatched, trigger: false };
  }
  const trigger = usagePercent >= thresholdPercent;
  return { latched: trigger, trigger };
}
