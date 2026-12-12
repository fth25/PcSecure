const ENGINE_NAME = /(luid_0x[0-9a-f]+_0x[0-9a-f]+)_phys_\d+_eng_(\d+)_engtype_(.+)$/i;
const MEMORY_NAME = /(luid_0x[0-9a-f]+_0x[0-9a-f]+)_phys_\d+/i;
const BYTES_PER_MB = 1024 * 1024;

function clampPercent(value) {
  return Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
}

// Mirrors Task Manager: sum processes per engine, then show the busiest engine.
export function parseGpuCounters(counters) {
  if (!counters || !Array.isArray(counters.engines) || !Array.isArray(counters.memory)) {
    return [];
  }
  const adapters = new Map();
  const adapter = (luid) => {
    if (!adapters.has(luid)) {
      adapters.set(luid, { luid, engineTotals: new Map(), dedicatedUsedBytes: 0 });
    }
    return adapters.get(luid);
  };

  for (const row of counters.memory) {
    const match = typeof row?.name === "string" && row.name.match(MEMORY_NAME);
    if (!match || !Number.isFinite(row.dedicatedUsage) || row.dedicatedUsage < 0) continue;
    adapter(match[1].toLowerCase()).dedicatedUsedBytes = row.dedicatedUsage;
  }
  for (const row of counters.engines) {
    const match = typeof row?.name === "string" && row.name.match(ENGINE_NAME);
    if (!match || !Number.isFinite(row.utilization) || row.utilization < 0) continue;
    const target = adapter(match[1].toLowerCase());
    const key = `${match[2]}:${match[3]}`;
    target.engineTotals.set(key, (target.engineTotals.get(key) ?? 0) + row.utilization);
  }

  return [...adapters.values()].map((entry) => ({
    luid: entry.luid,
    utilizationPercent: clampPercent(Math.max(0, ...entry.engineTotals.values())),
    memoryUsedMB: Math.round(entry.dedicatedUsedBytes / BYTES_PER_MB)
  }));
}

// Counters carry only a LUID, so a controller is matched by its reported VRAM use.
// Controllers without a known VRAM figure keep their original values.
export function applyGpuCounters(controllers, adapters) {
  const available = [...adapters];
  return controllers.map((controller) => {
    if (!Number.isFinite(controller.memoryUsedMB) || !available.length) return controller;
    let bestIndex = 0;
    for (let index = 1; index < available.length; index += 1) {
      if (
        Math.abs(available[index].memoryUsedMB - controller.memoryUsedMB) <
        Math.abs(available[bestIndex].memoryUsedMB - controller.memoryUsedMB)
      ) {
        bestIndex = index;
      }
    }
    const [match] = available.splice(bestIndex, 1);
    return {
      ...controller,
      utilizationPercent: match.utilizationPercent,
      memoryUsedMB: match.memoryUsedMB
    };
  });
}
