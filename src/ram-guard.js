export const MIN_RAM_THRESHOLD_PERCENT = 50;
export const MAX_RAM_THRESHOLD_PERCENT = 99;

export function validateRamGuardSettings(settings) {
  if (
    !Number.isInteger(settings?.thresholdPercent) ||
    settings.thresholdPercent < MIN_RAM_THRESHOLD_PERCENT ||
    settings.thresholdPercent > MAX_RAM_THRESHOLD_PERCENT
  ) {
    throw new RangeError(
      `RAM threshold must be between ${MIN_RAM_THRESHOLD_PERCENT} and ${MAX_RAM_THRESHOLD_PERCENT} percent.`
    );
  }
  if (typeof settings.enabled !== "boolean") {
    throw new TypeError("RAM guard enabled setting must be a boolean.");
  }

  return {
    thresholdPercent: settings.thresholdPercent,
    enabled: settings.enabled
  };
}

export function evaluateRamThreshold(usagePercent, thresholdPercent, latched) {
  if (!Number.isFinite(usagePercent)) {
    return { trigger: false, latched };
  }

  if (latched) {
    if (usagePercent <= thresholdPercent - 5) {
      return { trigger: false, latched: false };
    }
    return { trigger: false, latched: true };
  }

  const trigger = usagePercent >= thresholdPercent;
  return { trigger, latched: trigger };
}
