import { spawn } from "node:child_process";
import readline from "node:readline";

// Keeps one long-running PowerShell helper alive that prints one JSON document
// per line. It is started on demand and stopped again when nobody reads it.
export function createPowerShellSampler({
  scriptPath,
  parse,
  staleAfterMs = 5000,
  idleStopAfterMs = 10_000
}) {
  let child;
  let latest = null;
  let lastRequestedAt = 0;
  let idleTimer;
  let waiters = [];

  function stop() {
    clearInterval(idleTimer);
    idleTimer = undefined;
    if (child) child.kill();
    child = undefined;
    latest = null;
    flushWaiters(null);
  }

  function flushWaiters(value) {
    const pending = waiters;
    waiters = [];
    for (const resolve of pending) resolve(value);
  }

  function start() {
    child = spawn(
      "powershell.exe",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", scriptPath],
      { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }
    );
    const current = child;
    readline.createInterface({ input: current.stdout }).on("line", (line) => {
      try {
        const parsed = parse(JSON.parse(line));
        if (!parsed) return;
        latest = { ...parsed, sampledAt: Date.now() };
        flushWaiters(latest);
      } catch {
        // Ignore partial or malformed output; the previous sample ages out.
      }
    });
    current.on("exit", () => {
      if (child === current) stop();
    });
    current.on("error", () => {
      if (child === current) stop();
    });
    idleTimer = setInterval(() => {
      if (Date.now() - lastRequestedAt > idleStopAfterMs) stop();
    }, 5000);
    idleTimer.unref();
  }

  function touch() {
    if (process.platform !== "win32") return false;
    lastRequestedAt = Date.now();
    if (!child) start();
    return true;
  }

  function fresh() {
    return latest && Date.now() - latest.sampledAt <= staleAfterMs ? latest : null;
  }

  return {
    // Newest sample, or null while the helper is still starting.
    read() {
      if (!touch()) return null;
      return fresh();
    },
    // Resolves with the next sample, or null after the timeout.
    async readAsync(timeoutMs) {
      if (!touch()) return null;
      const current = fresh();
      if (current) return current;
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          waiters = waiters.filter((waiter) => waiter !== done);
          resolve(null);
        }, timeoutMs);
        const done = (value) => {
          clearTimeout(timer);
          resolve(value);
        };
        waiters.push(done);
      });
    },
    stop
  };
}
