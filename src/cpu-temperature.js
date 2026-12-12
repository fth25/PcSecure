const MIN_VALID_CELSIUS = 1;
const MAX_VALID_CELSIUS = 125;

function isValidTemperature(value) {
  return Number.isFinite(value) && value >= MIN_VALID_CELSIUS && value <= MAX_VALID_CELSIUS;
}

function round(value) {
  return Math.round(value * 10) / 10;
}

// Converts the helper output into the snapshot shape used by the UI.
export function parseCpuTemperature(raw) {
  const sensors = Array.isArray(raw?.sensors)
    ? raw.sensors.filter((sensor) =>
      typeof sensor?.name === "string" && isValidTemperature(sensor.value))
    : [];
  const byName = (pattern) => sensors.find((sensor) => pattern.test(sensor.name));
  const main = byName(/package|tctl|tdie|cpu die/i) ?? byName(/average|max/i) ?? sensors[0];
  const cores = sensors
    .filter((sensor) => /^(core #\d+|ccd\d+)/i.test(sensor.name))
    .map((sensor) => round(sensor.value));

  if (main) {
    return { status: "ok", mainCelsius: round(main.value), coreCelsius: cores };
  }
  let status = "unavailable";
  if (!raw?.isAdmin) status = "needs-admin";
  else if (!raw?.pawnIoInstalled) status = "needs-pawnio";
  return { status, mainCelsius: null, coreCelsius: [] };
}
