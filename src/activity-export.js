const MAX_EXPORT_RECORDS = 10_000;

function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  const safeText = typeof value === "string" && /^[\s]*[=+\-@]/.test(text)
    ? `'${text}`
    : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function optionalNumber(value, field, { integer = false } = {}) {
  if (value === null || value === undefined) return "";
  if (!Number.isFinite(value) || value < 0 || (integer && !Number.isSafeInteger(value))) {
    throw new RangeError(`${field} must be a non-negative${integer ? " integer" : " number"}.`);
  }
  return value;
}

function assertString(value, field) {
  if (typeof value !== "string") {
    throw new TypeError(`${field} must be a string.`);
  }
  return value;
}

function assertBoolean(value, field) {
  if (typeof value !== "boolean") {
    throw new TypeError(`${field} must be a boolean.`);
  }
  return value;
}

export function createActivityCsv(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    throw new TypeError("Activity export must be a snapshot object.");
  }
  const sampledAt = new Date(snapshot.sampledAt);
  if (!Number.isFinite(sampledAt.getTime())) {
    throw new TypeError("Activity snapshot must have a valid timestamp.");
  }
  if (!Array.isArray(snapshot.processes) || !Array.isArray(snapshot.network)) {
    throw new TypeError("Activity snapshot must contain process and network arrays.");
  }
  if (snapshot.processes.length + snapshot.network.length > MAX_EXPORT_RECORDS) {
    throw new RangeError(`Activity export must contain at most ${MAX_EXPORT_RECORDS} records.`);
  }

  const timestamp = sampledAt.toISOString();
  const rows = [[
    "record_type",
    "sampled_at",
    "process_or_interface",
    "pid",
    "parent_pid",
    "role",
    "state",
    "cpu_percent",
    "memory_bytes",
    "is_default",
    "operational_state",
    "speed_mbps",
    "received_bytes_per_second",
    "sent_bytes_per_second",
    "received_errors",
    "sent_errors",
    "received_dropped",
    "sent_dropped",
    "can_terminate"
  ]];

  for (const process of snapshot.processes) {
    if (!process || typeof process !== "object" || Array.isArray(process)) {
      throw new TypeError("Every process record must be an object.");
    }
    if (!Number.isSafeInteger(process.pid) || process.pid < 1) {
      throw new RangeError("Every process record must have a positive PID.");
    }
    if (process.parentPid !== null && process.parentPid !== undefined &&
      (!Number.isSafeInteger(process.parentPid) || process.parentPid < 0)) {
      throw new RangeError("Process parent PID must be a non-negative integer or empty.");
    }
    const isChild = assertBoolean(process.isSameExecutableChild, "Process role");
    rows.push([
      "process",
      timestamp,
      assertString(process.name, "Process name"),
      process.pid,
      optionalNumber(process.parentPid, "Parent PID", { integer: true }),
      isChild ? "helper" : "main_or_independent",
      assertString(process.state, "Process state"),
      optionalNumber(process.cpuPercent, "CPU percentage"),
      optionalNumber(process.memoryBytes, "Memory bytes"),
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      assertBoolean(process.canTerminate, "Process termination status")
    ]);
  }

  for (const network of snapshot.network) {
    if (!network || typeof network !== "object" || Array.isArray(network)) {
      throw new TypeError("Every network record must be an object.");
    }
    rows.push([
      "network",
      timestamp,
      assertString(network.interfaceName, "Network interface name"),
      "",
      "",
      "",
      "",
      "",
      "",
      assertBoolean(network.isDefault, "Default network status"),
      assertString(network.operstate, "Network operational state"),
      optionalNumber(network.speedMbps, "Network speed"),
      optionalNumber(network.rxBytesPerSecond, "Received bytes per second"),
      optionalNumber(network.txBytesPerSecond, "Sent bytes per second"),
      optionalNumber(network.rxErrors, "Received errors", { integer: true }),
      optionalNumber(network.txErrors, "Sent errors", { integer: true }),
      optionalNumber(network.rxDropped, "Received dropped packets", { integer: true }),
      optionalNumber(network.txDropped, "Sent dropped packets", { integer: true }),
      ""
    ]);
  }

  return `${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
