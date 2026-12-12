function percent(used, total) {
  if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) return null;
  return Math.round(Math.min(100, Math.max(0, used / total * 100)) * 10) / 10;
}

function measureCore(current, previous) {
  if (!current || !previous) return null;

  const currentTotal = Object.values(current).reduce((sum, value) => sum + value, 0);
  const previousTotal = Object.values(previous).reduce((sum, value) => sum + value, 0);
  const totalDelta = currentTotal - previousTotal;
  const idleDelta = (current.idle ?? 0) - (previous.idle ?? 0);

  if (totalDelta <= 0 || idleDelta < 0) return null;
  return percent(totalDelta - idleDelta, totalDelta);
}

export function calculateResourceMetrics(cpus, previousCpuTimes, totalBytes, freeBytes) {
  const perCore = cpus.map((cpu, index) => ({
    id: index,
    usagePercent: measureCore(cpu.times, previousCpuTimes?.[index])
  }));
  const measuredCores = perCore.filter((core) => core.usagePercent !== null);
  const cpuUsagePercent = measuredCores.length
    ? Math.round(
      measuredCores.reduce((sum, core) => sum + core.usagePercent, 0) /
      measuredCores.length * 10
    ) / 10
    : null;
  const usedBytes = Math.max(0, totalBytes - freeBytes);

  return {
    cpuUsagePercent,
    cores: perCore,
    memory: {
      totalBytes,
      usedBytes,
      freeBytes,
      usagePercent: percent(usedBytes, totalBytes)
    },
    sampledAt: Date.now()
  };
}
