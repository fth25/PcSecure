const PROTECTED_PROCESS_NAMES = new Set([
  "system",
  "system idle process",
  "registry",
  "secure system",
  "smss.exe",
  "csrss.exe",
  "wininit.exe",
  "services.exe",
  "lsass.exe",
  "winlogon.exe",
  "explorer.exe",
  "svchost.exe"
]);

export function isSameExecutableChild(processInfo, processesByPid) {
  if (
    !processInfo ||
    !Number.isSafeInteger(processInfo.parentPid) ||
    !(processesByPid instanceof Map)
  ) {
    return false;
  }
  const parent = processesByPid.get(processInfo.parentPid);
  if (!parent || typeof processInfo.path !== "string" || typeof parent.path !== "string") {
    return false;
  }
  const executablePath = processInfo.path.replaceAll("/", "\\").toLowerCase();
  const parentExecutablePath = parent.path.replaceAll("/", "\\").toLowerCase();
  return Boolean(executablePath && executablePath === parentExecutablePath);
}

export function isProtectedProcess(pid, name, protectedPids = new Set()) {
  const imageName = String(name || "").replace(/^.*[\\/]/, "").toLowerCase();
  return !Number.isSafeInteger(pid) ||
    pid <= 4 ||
    protectedPids.has(pid) ||
    PROTECTED_PROCESS_NAMES.has(imageName);
}

export function validateTerminationTarget(candidate, protectedPids = new Set()) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    throw new TypeError("Process termination requires a process identity.");
  }
  const { pid, name } = candidate;
  if (!Number.isSafeInteger(pid) || pid <= 0 || pid > 0xffffffff) {
    throw new RangeError("Process ID is invalid.");
  }
  if (typeof name !== "string" || !name.trim() || name.length > 260) {
    throw new TypeError("Process name is invalid.");
  }
  if (isProtectedProcess(pid, name, protectedPids)) {
    throw new Error("This system or PCSecure process is protected.");
  }
  return { pid, name: name.trim() };
}
