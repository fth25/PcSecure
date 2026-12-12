import { app, BrowserWindow, dialog, ipcMain, Menu, Notification } from "electron";
import os from "node:os";
import path from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { randomUUID } from "node:crypto";
import { scanTempFiles, deleteScannedFiles } from "./cleanup.js";
import { calculateResourceMetrics } from "./resource-metrics.js";
import {
  evaluateRamThreshold,
  validateRamGuardSettings
} from "./ram-guard.js";
import {
  appendBenchmarkResult,
  normalizeBenchmarkHistory
} from "./benchmark-history.js";
import { createHardwareReport } from "./hardware-report.js";
import { calculateNetworkRates } from "./activity-metrics.js";
import { createActivityCsv } from "./activity-export.js";
import { createBenchmarkCsv } from "./benchmark-export.js";
import { createTaskManagerCpuSampler } from "./task-manager-cpu.js";
import { applyGpuCounters, parseGpuCounters } from "./gpu-counters.js";
import { parseCpuTemperature } from "./cpu-temperature.js";
import { createPowerShellSampler } from "./powershell-sampler.js";
import { createMonitorCsv } from "./monitor-export.js";
import { findOfficialProductImage } from "./official-product-image.js";
import {
  DEFAULT_MONITOR_SETTINGS,
  evaluateMonitorThreshold,
  validateMonitorSettings
} from "./monitor-settings.js";
import {
  isSameExecutableChild,
  isProtectedProcess,
  validateTerminationTarget
} from "./process-termination.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const execFileAsync = promisify(execFile);

// The Chromium renderer sandbox fails to load pages when the app runs elevated
// (black window). The app only loads local files with context isolation on.
function isRunningElevated() {
  if (process.platform !== "win32") return false;
  try {
    execFileSync("fltmc", { stdio: "ignore", windowsHide: true, timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

const runningElevated = isRunningElevated();
if (runningElevated) app.commandLine.appendSwitch("no-sandbox");
const MAX_BENCH_WORKERS = 32;
const BENCH_DURATION_MS = 1500;
const RAM_GUARD_INTERVAL_MS = 5000;
let hardwareSnapshot;
let graphicsSnapshot;
let storageSnapshot;
let cleanupPreview;
let cleanupBusy = false;
let previousCpuTimes;
const taskManagerCpuSampler = createTaskManagerCpuSampler(path.join(root, "windows-cpu-utility.ps1"));
const cpuTemperatureSampler = createPowerShellSampler({
  scriptPath: path.join(root, "windows-cpu-temperature.ps1"),
  parse: parseCpuTemperature
});
let monitorSettings = { ...DEFAULT_MONITOR_SETTINGS };
let monitorSettingsLoaded = false;
let monitorAlertLatches = { cpu: false, memory: false };
let previousNetworkSnapshot = [];
let activitySnapshotPromise;
let ramGuardSettings = { thresholdPercent: null, enabled: false };
let ramGuardSettingsLoaded = false;
let ramGuardTimer;
let ramGuardLatched = false;
let ramCleanupInProgress = false;
let lastRamGuardStatus;

function getQuickHardware() {
  const processors = os.cpus();
  const cpu = processors[0];
  return {
    name: cpu?.model?.trim() || "Bilgi alınamadı",
    vendor: "Bilgi yükleniyor…",
    family: "Bilgi alınamadı",
    model: "Bilgi alınamadı",
    stepping: "Bilgi alınamadı",
    speedGHz: cpu?.speed ? Number((cpu.speed / 1000).toFixed(2)) : null,
    minSpeedGHz: null,
    maxSpeedGHz: null,
    cores: null,
    threads: processors.length || null,
    socket: "Bilgi alınamadı",
    flags: [],
    cache: {
      l1DataKB: null,
      l1InstructionKB: null,
      l2KB: null,
      l3KB: null
    }
  };
}

async function collectWindowsHardware() {
  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", path.join(root, "windows-hardware.ps1")],
    { timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024 }
  );
  const data = JSON.parse(stdout);
  data.about.appVersion = app.getVersion();
  data.about.nodeVersion = process.version;
  return data;
}

async function collectPortableHardware() {
  const { default: si } = await import("systeminformation");
  const [cpu, board, bios, memory, memoryLayout, graphics, osInfo] =
    await Promise.all([
      si.cpu(),
      si.baseboard(),
      si.bios(),
      si.mem(),
      si.memLayout(),
      si.graphics(),
      si.osInfo()
    ]);

  return {
    cpu: {
      name: cpu.brand || cpu.manufacturer || "Unavailable",
      vendor: cpu.manufacturer || "Unavailable",
      family: cpu.family || "Unavailable",
      model: cpu.model || "Unavailable",
      stepping: cpu.stepping || "Unavailable",
      speedGHz: cpu.speed || null,
      minSpeedGHz: cpu.speedmin || null,
      maxSpeedGHz: cpu.speedmax || null,
      cores: cpu.physicalCores || cpu.cores || null,
      threads: cpu.cores || null,
      socket: cpu.socket || "Unavailable",
      flags: Array.isArray(cpu.flags) ? cpu.flags : [],
      cache: {
        l1DataKB: cpu.cache?.l1d || null,
        l1InstructionKB: cpu.cache?.l1i || null,
        l2KB: cpu.cache?.l2 || null,
        l3KB: cpu.cache?.l3 || null
      }
    },
    mainboard: {
      manufacturer: board.manufacturer || "Unavailable",
      model: board.model || "Unavailable",
      version: board.version || "Unavailable",
      chipset: board.chipset || "Unavailable",
      biosVendor: bios.vendor || "Unavailable",
      biosVersion: bios.version || "Unavailable",
      biosDate: bios.releaseDate || "Unavailable"
    },
    memory: {
      totalBytes: memory.total,
      availableBytes: memory.available,
      modules: memoryLayout.map((module) => ({
        sizeBytes: module.size || null,
        type: module.type || "Unavailable",
        speedMHz: module.clockSpeed || null,
        manufacturer: module.manufacturer || "Unavailable",
        partNumber: module.partNum || null,
        formFactor: module.formFactor || "Unavailable"
      }))
    },
    graphics: (graphics.controllers || []).map((gpu) => ({
      name: gpu.model || gpu.name || "Unavailable",
      vendor: gpu.vendor || "Unavailable",
      vramMB: gpu.vram || null,
      driverVersion: gpu.driverVersion || "Unavailable"
    })),
    about: {
      appVersion: app.getVersion(),
      operatingSystem: [osInfo.distro, osInfo.release].filter(Boolean).join(" "),
      architecture: osInfo.arch || process.arch,
      nodeVersion: process.version
    }
  };
}

async function collectWindowsStorage() {
  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", path.join(root, "windows-storage.ps1")],
    { timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024 }
  );
  return JSON.parse(stdout);
}

async function collectPortableStorage() {
  const { default: si } = await import("systeminformation");
  const [disks, volumes] = await Promise.all([si.diskLayout(), si.fsSize()]);
  return {
    disks: disks.map((disk) => ({
      model: disk.name || disk.device || "",
      sizeBytes: disk.size || null,
      mediaType: disk.type || "",
      busType: disk.interfaceType || "",
      healthStatus: disk.smartStatus || ""
    })),
    volumes: volumes.map((volume) => ({
      deviceId: volume.mount || volume.fs || "",
      label: volume.fs || "",
      fileSystem: volume.type || "",
      sizeBytes: volume.size || null,
      freeBytes: volume.available ?? null
    }))
  };
}

function getHardwareSnapshot(refresh = false) {
  if (refresh || !hardwareSnapshot) {
    hardwareSnapshot = (process.platform === "win32"
      ? collectWindowsHardware()
      : collectPortableHardware()
    ).catch((error) => {
      hardwareSnapshot = undefined;
      throw error;
    });
  }
  return hardwareSnapshot;
}

function getStorageSnapshot(refresh = false) {
  if (refresh || !storageSnapshot) {
    storageSnapshot = (process.platform === "win32"
      ? collectWindowsStorage()
      : collectPortableStorage()
    ).catch((error) => {
      storageSnapshot = undefined;
      throw error;
    });
  }
  return storageSnapshot;
}

function getGraphicsDetails() {
  if (!graphicsSnapshot) {
    graphicsSnapshot = (async () => {
      const { default: si } = await import("systeminformation");
      const { controllers } = await si.graphics();
      return (controllers || []).map((gpu) => ({
        name: gpu.model || gpu.name || "",
        vendor: gpu.vendor || "",
        vramMB: gpu.vram || null,
        driverVersion: gpu.driverVersion || ""
      }));
    })().catch((error) => {
      graphicsSnapshot = undefined;
      throw error;
    });
  }
  return graphicsSnapshot;
}

async function readWindowsGpuCounters() {
  if (process.platform !== "win32") return [];
  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", path.join(root, "windows-gpu-counters.ps1")],
      { timeout: 10_000, windowsHide: true, maxBuffer: 1024 * 1024 }
    );
    return parseGpuCounters(JSON.parse(stdout));
  } catch {
    return [];
  }
}

async function getGraphicsTelemetry() {
  const { default: si } = await import("systeminformation");
  const [{ controllers }, adapters] = await Promise.all([
    si.graphics(),
    readWindowsGpuCounters()
  ]);
  const telemetry = (controllers || []).map((gpu) => ({
    name: gpu.model || gpu.name || "",
    temperatureC: Number.isFinite(gpu.temperatureGpu) ? gpu.temperatureGpu : null,
    utilizationPercent: Number.isFinite(gpu.utilizationGpu) ? gpu.utilizationGpu : null,
    memoryUtilizationPercent: Number.isFinite(gpu.utilizationMemory) ? gpu.utilizationMemory : null,
    memoryUsedMB: Number.isFinite(gpu.memoryUsed) ? gpu.memoryUsed : null,
    memoryTotalMB: Number.isFinite(gpu.memoryTotal) ? gpu.memoryTotal : null,
    fanSpeedPercent: Number.isFinite(gpu.fanSpeed) ? gpu.fanSpeed : null
  }));
  return applyGpuCounters(telemetry, adapters);
}

function getResourceMetrics() {
  const cpus = os.cpus();
  const metrics = calculateResourceMetrics(
    cpus,
    previousCpuTimes,
    os.totalmem(),
    os.freemem()
  );
  previousCpuTimes = cpus.map(({ times }) => ({ ...times }));
  const taskManagerCpu = taskManagerCpuSampler.read();
  if (taskManagerCpu) {
    metrics.cpuUsagePercent = taskManagerCpu.totalPercent;
    metrics.cores = metrics.cores.map((core, index) => ({
      ...core,
      usagePercent: taskManagerCpu.corePercents[index] ?? core.usagePercent
    }));
  }
  const alerts = evaluateResourceAlerts(metrics);
  metrics.alerts = alerts;
  metrics.cpuTemperature = getLiveCpuTemperature();
  return metrics;
}

function getLiveCpuTemperature() {
  const sample = cpuTemperatureSampler.read();
  return sample
    ? { status: sample.status, mainCelsius: sample.mainCelsius, coreCelsius: sample.coreCelsius }
    : null;
}

function evaluateResourceAlerts(metrics) {
  if (!monitorSettingsLoaded) {
    monitorAlertLatches = { cpu: false, memory: false };
    return [];
  }

  const alerts = [];
  for (const [key, label, enabled, value, threshold] of [
    ["cpu", "CPU", monitorSettings.cpuAlertsEnabled, metrics.cpuUsagePercent, monitorSettings.cpuThresholdPercent],
    ["memory", "RAM", monitorSettings.memoryAlertsEnabled, metrics.memory.usagePercent, monitorSettings.memoryThresholdPercent]
  ]) {
    if (!enabled) {
      monitorAlertLatches[key] = false;
      continue;
    }
    const decision = evaluateMonitorThreshold(value, threshold, monitorAlertLatches[key]);
    monitorAlertLatches[key] = decision.latched;
    if (!decision.trigger) continue;

    const message = `${label} kullanımı %${value.toFixed(1)} seviyesine ulaştı (eşik: %${threshold}).`;
    alerts.push(message);
    showDesktopNotification(`PCSecure · ${label} uyarısı`, message);
  }
  return alerts;
}

async function resolveCpuTemperature(systemTemperature) {
  const cores = Array.isArray(systemTemperature.cores)
    ? systemTemperature.cores.filter(Number.isFinite)
    : [];
  if (Number.isFinite(systemTemperature.main) || cores.length) {
    return {
      status: "ok",
      mainCelsius: Number.isFinite(systemTemperature.main) ? systemTemperature.main : null,
      coreCelsius: cores
    };
  }
  if (process.platform !== "win32") {
    return { status: "unavailable", mainCelsius: null, coreCelsius: [] };
  }
  try {
    const sample = await cpuTemperatureSampler.readAsync(10_000);
    return sample
      ? { status: sample.status, mainCelsius: sample.mainCelsius, coreCelsius: sample.coreCelsius }
      : { status: "unavailable", mainCelsius: null, coreCelsius: [] };
  } catch {
    return { status: "unavailable", mainCelsius: null, coreCelsius: [] };
  }
}

function getActivitySnapshot() {
  if (activitySnapshotPromise) return activitySnapshotPromise;
  activitySnapshotPromise = (async () => {
    const { default: si } = await import("systeminformation");
    const results = await Promise.allSettled([
      si.processes(),
      si.networkStats(),
      si.networkInterfaces(),
      si.cpuTemperature(),
      si.battery(),
      si.time()
    ]);
    const [processResult, statsResult, interfacesResult, temperatureResult, batteryResult, timeResult] = results;
    const errors = {};
    const resultOr = (name, result, fallback) => {
      if (result.status === "fulfilled") return result.value;
      errors[name] = result.reason?.message || String(result.reason);
      return fallback;
    };
    const processes = resultOr("processes", processResult, { list: [] });
    const stats = resultOr("network", statsResult, []);
    const interfaces = resultOr("networkInterfaces", interfacesResult, []);
    const temperature = resultOr("temperature", temperatureResult, {});
    const battery = resultOr("battery", batteryResult, {});
    const time = resultOr("uptime", timeResult, {});
    const sampledAt = Date.now();
    const cpuTemperature = await resolveCpuTemperature(temperature);
    const pcsecurePids = new Set([
      process.pid,
      ...app.getAppMetrics().map((metric) => metric.pid)
    ]);
    const processByPid = new Map((processes.list || []).map((item) => [item.pid, item]));
    const visibleProcesses = (processes.list || [])
      .filter((item) =>
        Number.isInteger(item.pid) &&
        item.pid > 0 &&
        !pcsecurePids.has(item.pid)
      )
      .map((item) => ({
        pid: item.pid,
        parentPid: Number.isSafeInteger(item.parentPid) ? item.parentPid : null,
        name: item.name || "",
        state: item.state || "",
        cpuPercent: Number.isFinite(item.cpu) ? item.cpu : null,
        memoryBytes: Number.isFinite(item.memRss) ? item.memRss * 1024 : null,
        isSameExecutableChild: isSameExecutableChild(item, processByPid),
        canTerminate: !isProtectedProcess(item.pid, item.name, pcsecurePids)
      }));
    const interfaceByName = new Map(interfaces.map((item) => [item.iface, item]));
    const currentNetwork = stats.map((item) => ({
      iface: item.iface,
      operstate: item.operstate,
      rxBytes: item.rx_bytes,
      txBytes: item.tx_bytes,
      rxErrors: item.rx_errors,
      txErrors: item.tx_errors,
      rxDropped: item.rx_dropped,
      txDropped: item.tx_dropped,
      interfaceName: interfaceByName.get(item.iface)?.ifaceName || item.iface,
      speedMbps: interfaceByName.get(item.iface)?.speed || null,
      isDefault: interfaceByName.get(item.iface)?.default || false
    }));
    const network = calculateNetworkRates(
      currentNetwork,
      previousNetworkSnapshot,
      sampledAt
    );
    previousNetworkSnapshot = currentNetwork.map((item) => ({ ...item, sampledAt }));

    return {
      sampledAt,
      processes: visibleProcesses,
      processCount: visibleProcesses.length,
      canTerminateProcesses: process.platform === "win32",
      network,
      temperature: cpuTemperature,
      battery: {
        hasBattery: Boolean(battery.hasBattery),
        percent: battery.hasBattery && Number.isFinite(battery.percent) ? battery.percent : null,
        isCharging: battery.hasBattery ? Boolean(battery.isCharging) : null,
        acConnected: typeof battery.acConnected === "boolean" ? battery.acConnected : null,
        cycleCount: battery.hasBattery && Number.isFinite(battery.cycleCount) ? battery.cycleCount : null,
        designedCapacity: battery.hasBattery && Number.isFinite(battery.designedCapacity)
          ? battery.designedCapacity
          : null,
        maxCapacity: battery.hasBattery && Number.isFinite(battery.maxCapacity)
          ? battery.maxCapacity
          : null,
        timeRemaining: battery.hasBattery && Number.isFinite(battery.timeRemaining)
          ? battery.timeRemaining
          : null,
        model: battery.hasBattery ? battery.model || "" : ""
      },
      uptimeSeconds: Number.isFinite(time.uptime) ? time.uptime : null,
      errors
    };
  })().finally(() => {
    activitySnapshotPromise = undefined;
  });
  return activitySnapshotPromise;
}

async function terminateActivityProcess(candidate) {
  if (process.platform !== "win32") {
    throw new Error("Görev sonlandırma yalnızca Windows'ta desteklenir.");
  }
  const pcsecurePids = new Set([
    process.pid,
    ...app.getAppMetrics().map((metric) => metric.pid)
  ]);
  const requested = validateTerminationTarget(candidate, pcsecurePids);
  const { default: si } = await import("systeminformation");
  const { list } = await si.processes();
  const target = list.find((item) => item.pid === requested.pid);
  if (!target) {
    throw new Error("Süreç artık çalışmıyor. Listeyi yenileyip tekrar dene.");
  }
  if (
    typeof target.name !== "string" ||
    target.name.toLocaleLowerCase() !== requested.name.toLocaleLowerCase()
  ) {
    throw new Error("PID başka bir sürece geçmiş. Güvenlik için işlem yapılmadı; listeyi yenile.");
  }
  if (pcsecurePids.has(requested.pid) || isProtectedProcess(target.pid, target.name, pcsecurePids)) {
    throw new Error("Bu sistem veya PCSecure süreci korunuyor.");
  }

  try {
    await execFileAsync(
      path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"),
      ["/PID", String(requested.pid), "/F"],
      { timeout: 10_000, windowsHide: true, maxBuffer: 64 * 1024 }
    );
  } catch (error) {
    const detail = String(error.stderr || error.stdout || error.message).trim().slice(0, 240);
    throw new Error(`Görev sonlandırılamadı: ${detail}`, { cause: error });
  }
  const exitDeadline = Date.now() + 1500;
  while (Date.now() < exitDeadline) {
    try {
      process.kill(requested.pid, 0);
    } catch (error) {
      if (error.code === "ESRCH") {
        return { pid: target.pid, name: target.name };
      }
      if (error.code !== "EPERM") {
        throw new Error(`PID ${requested.pid} çıkış durumu doğrulanamadı: ${error.message}`, {
          cause: error
        });
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Windows başarı bildirdi ancak PID ${requested.pid} hâlâ çalışıyor.`);
}

function getMonitorSettingsPath() {
  return path.join(app.getPath("userData"), "monitor-settings.json");
}

async function loadMonitorSettings() {
  if (monitorSettingsLoaded) return { ...monitorSettings };
  try {
    const saved = await readFile(getMonitorSettingsPath(), "utf8");
    monitorSettings = validateMonitorSettings(JSON.parse(saved));
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw new Error(`İzleme ayarları okunamadı: ${error.message}`, { cause: error });
    }
    monitorSettings = { ...DEFAULT_MONITOR_SETTINGS };
  }
  monitorSettingsLoaded = true;
  return { ...monitorSettings };
}

async function saveMonitorSettings(candidate) {
  const next = validateMonitorSettings(candidate);
  const settingsPath = getMonitorSettingsPath();
  await mkdir(path.dirname(settingsPath), { recursive: true });
  await writeFile(settingsPath, JSON.stringify(next, null, 2), "utf8");
  monitorSettings = next;
  monitorSettingsLoaded = true;
  monitorAlertLatches = { cpu: false, memory: false };
  return { ...monitorSettings };
}

function getRamGuardSettingsPath() {
  return path.join(app.getPath("userData"), "ram-guard-settings.json");
}

function getBenchmarkHistoryPath() {
  return path.join(app.getPath("userData"), "benchmark-history.json");
}

async function loadBenchmarkHistory() {
  try {
    const saved = await readFile(getBenchmarkHistoryPath(), "utf8");
    return normalizeBenchmarkHistory(JSON.parse(saved));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw new Error(`Benchmark geçmişi okunamadı: ${error.message}`, { cause: error });
  }
}

async function saveBenchmarkResult(result) {
  const history = await loadBenchmarkHistory();
  const next = appendBenchmarkResult(history, result);
  const historyPath = getBenchmarkHistoryPath();
  await mkdir(path.dirname(historyPath), { recursive: true });
  await writeFile(historyPath, JSON.stringify(next, null, 2), "utf8");
  return next;
}

async function clearBenchmarkHistory() {
  const historyPath = getBenchmarkHistoryPath();
  await mkdir(path.dirname(historyPath), { recursive: true });
  await writeFile(historyPath, "[]", "utf8");
}

async function exportHardwareReport(ownerWindow, requestedFormat) {
  if (requestedFormat !== "html" && requestedFormat !== "json") {
    throw new TypeError("Report format must be 'html' or 'json'.");
  }
  const expectedExtension = requestedFormat === "json" ? ".json" : ".html";
  const options = {
    title: "Donanım raporunu dışa aktar",
    defaultPath: path.join(
      app.getPath("documents"),
      `PCSecure-Donanim-Raporu-${new Date().toISOString().slice(0, 10)}${expectedExtension}`
    ),
    filters: [
      {
        name: requestedFormat === "html" ? "HTML raporu" : "JSON verisi",
        extensions: [requestedFormat]
      }
    ]
  };
  const choice = ownerWindow
    ? await dialog.showSaveDialog(ownerWindow, options)
    : await dialog.showSaveDialog(options);
  if (choice.canceled) return { canceled: true };

  const requestedExtension = path.extname(choice.filePath).toLowerCase();
  let format = requestedFormat;
  if (requestedExtension === ".html" || requestedExtension === ".htm") {
    format = "html";
  } else if (requestedExtension === ".json") {
    format = "json";
  } else if (requestedExtension) {
    throw new Error("Raporu .html veya .json uzantısıyla kaydet.");
  }

  const extension = format === "json" ? ".json" : ".html";
  const filePath = requestedExtension ? choice.filePath : `${choice.filePath}${extension}`;
  const [hardware, storage] = await Promise.all([
    getHardwareSnapshot(),
    getStorageSnapshot()
  ]);
  await writeFile(filePath, createHardwareReport({ ...hardware, storage }, format), "utf8");
  return { canceled: false, fileName: path.basename(filePath), format };
}

async function exportMonitorCsv(ownerWindow, samples) {
  const contents = createMonitorCsv(samples);
  const options = {
    title: "Canlı izleme verisini dışa aktar",
    defaultPath: path.join(
      app.getPath("documents"),
      `PCSecure-Monitor-${new Date().toISOString().slice(0, 10)}.csv`
    ),
    filters: [{ name: "CSV dosyası", extensions: ["csv"] }]
  };
  const choice = ownerWindow
    ? await dialog.showSaveDialog(ownerWindow, options)
    : await dialog.showSaveDialog(options);
  if (choice.canceled) return { canceled: true };

  const requestedExtension = path.extname(choice.filePath).toLowerCase();
  if (requestedExtension && requestedExtension !== ".csv") {
    throw new Error("Canlı izleme verisini .csv uzantısıyla kaydet.");
  }
  const filePath = requestedExtension ? choice.filePath : `${choice.filePath}.csv`;
  await writeFile(filePath, contents, "utf8");
  return { canceled: false, fileName: path.basename(filePath) };
}

async function exportActivityCsv(ownerWindow, snapshot) {
  const contents = createActivityCsv(snapshot);
  const options = {
    title: "Süreç ve ağ tanılamasını dışa aktar",
    defaultPath: path.join(
      app.getPath("documents"),
      `PCSecure-Tanilama-${new Date().toISOString().slice(0, 10)}.csv`
    ),
    filters: [{ name: "CSV dosyası", extensions: ["csv"] }]
  };
  const choice = ownerWindow
    ? await dialog.showSaveDialog(ownerWindow, options)
    : await dialog.showSaveDialog(options);
  if (choice.canceled) return { canceled: true };

  const requestedExtension = path.extname(choice.filePath).toLowerCase();
  if (requestedExtension && requestedExtension !== ".csv") {
    throw new Error("Tanılama verisini .csv uzantısıyla kaydet.");
  }
  const filePath = requestedExtension ? choice.filePath : `${choice.filePath}.csv`;
  await writeFile(filePath, contents, "utf8");
  return { canceled: false, fileName: path.basename(filePath) };
}

async function exportBenchmarkCsv(ownerWindow) {
  const contents = createBenchmarkCsv(await loadBenchmarkHistory());
  const options = {
    title: "Benchmark geçmişini dışa aktar",
    defaultPath: path.join(
      app.getPath("documents"),
      `PCSecure-Benchmark-${new Date().toISOString().slice(0, 10)}.csv`
    ),
    filters: [{ name: "CSV dosyası", extensions: ["csv"] }]
  };
  const choice = ownerWindow
    ? await dialog.showSaveDialog(ownerWindow, options)
    : await dialog.showSaveDialog(options);
  if (choice.canceled) return { canceled: true };

  const requestedExtension = path.extname(choice.filePath).toLowerCase();
  if (requestedExtension && requestedExtension !== ".csv") {
    throw new Error("Benchmark geçmişini .csv uzantısıyla kaydet.");
  }
  const filePath = requestedExtension ? choice.filePath : `${choice.filePath}.csv`;
  await writeFile(filePath, contents, "utf8");
  return { canceled: false, fileName: path.basename(filePath) };
}

async function loadRamGuardSettings() {
  if (ramGuardSettingsLoaded) return ramGuardSettings;

  try {
    const saved = await readFile(getRamGuardSettingsPath(), "utf8");
    ramGuardSettings = validateRamGuardSettings(JSON.parse(saved));
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw new Error(`RAM koruyucu ayarları okunamadı: ${error.message}`, { cause: error });
    }
    ramGuardSettings = { thresholdPercent: null, enabled: false };
  }

  ramGuardSettingsLoaded = true;
  updateRamGuardMonitor();
  return ramGuardSettings;
}

function broadcastRamGuardStatus(status) {
  lastRamGuardStatus = { ...status, occurredAt: Date.now() };
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send("ram-guard:status", lastRamGuardStatus);
  }
}

function showDesktopNotification(title, body) {
  if (!Notification.isSupported()) {
    console.error("Desktop notifications are not supported:", title, body);
    return;
  }
  try {
    const notification = new Notification({ title, body });
    notification.show();
  } catch (error) {
    console.error("Could not display RAM guard desktop notification:", error);
  }
}

async function purgeWindowsStandbyCache() {
  if (process.platform !== "win32") {
    throw new Error("Windows bekleme önbelleği temizliği yalnızca Windows'ta kullanılabilir.");
  }

  const { stdout } = await execFileAsync(
    "powershell.exe",
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", path.join(root, "clear-standby-cache.ps1")],
    { timeout: 15_000, windowsHide: true, maxBuffer: 64 * 1024 }
  );
  const result = JSON.parse(stdout);
  if (!result.success) {
    throw new Error("Windows bekleme önbelleği temizleme isteğini onaylamadı.");
  }
}

function getRamCleanupErrorMessage(error) {
  const stderrLines = String(error.stderr || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const detail = stderrLines.find((line) =>
    /yönetici yetkisi|NTSTATUS|bekleme önbelleği temizlenemedi/i.test(line)
  );
  return (detail || error.message).slice(0, 240);
}

async function checkRamGuard() {
  if (
    !ramGuardSettings.enabled ||
    ramGuardSettings.thresholdPercent === null ||
    process.platform !== "win32" ||
    ramCleanupInProgress
  ) {
    return;
  }

  const totalBytes = os.totalmem();
  const usagePercent = totalBytes > 0
    ? Math.round((totalBytes - os.freemem()) / totalBytes * 1000) / 10
    : null;
  const decision = evaluateRamThreshold(
    usagePercent,
    ramGuardSettings.thresholdPercent,
    ramGuardLatched
  );
  ramGuardLatched = decision.latched;
  if (!decision.trigger) return;

  ramCleanupInProgress = true;
  try {
    await purgeWindowsStandbyCache();
    const message = `RAM kullanımı %${usagePercent.toFixed(1)} seviyesine ulaştı. Windows bekleme önbelleği temizleme isteği gönderildi.`;
    broadcastRamGuardStatus({ kind: "success", message });
    showDesktopNotification("PCSecure · RAM eşiğine ulaşıldı", message);
  } catch (error) {
    console.error("Automatic Windows standby-cache cleanup failed:", error);
    const message = `RAM kullanımı %${usagePercent.toFixed(1)} seviyesinde. Önbellek temizlenemedi: ${getRamCleanupErrorMessage(error)}`;
    broadcastRamGuardStatus({ kind: "error", message });
    showDesktopNotification("PCSecure · RAM temizliği başarısız", message);
  } finally {
    ramCleanupInProgress = false;
  }
}

function updateRamGuardMonitor() {
  if (ramGuardTimer) {
    clearInterval(ramGuardTimer);
    ramGuardTimer = undefined;
  }
  ramGuardLatched = false;

  if (ramGuardSettings.enabled && process.platform === "win32") {
    void checkRamGuard();
    ramGuardTimer = setInterval(checkRamGuard, RAM_GUARD_INTERVAL_MS);
  }
}

async function saveRamGuardSettings(candidate) {
  const nextSettings = validateRamGuardSettings(candidate);
  if (nextSettings.enabled && process.platform !== "win32") {
    throw new Error("Otomatik Windows önbellek temizliği yalnızca Windows'ta desteklenir.");
  }

  const settingsPath = getRamGuardSettingsPath();
  await mkdir(path.dirname(settingsPath), { recursive: true });
  await writeFile(settingsPath, JSON.stringify(nextSettings, null, 2), "utf8");
  ramGuardSettings = nextSettings;
  ramGuardSettingsLoaded = true;
  updateRamGuardMonitor();

  const message = nextSettings.enabled
    ? `RAM koruyucu etkin. Kullanım %${nextSettings.thresholdPercent} eşiğine gelince Windows bekleme önbelleği temizlenir.`
    : "RAM koruyucu kapatıldı.";
  broadcastRamGuardStatus({ kind: "info", message });
  return { ...nextSettings, supported: process.platform === "win32" };
}

function runWorker() {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./bench-worker.js", import.meta.url), {
      workerData: { durationMs: BENCH_DURATION_MS }
    });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (code !== 0) reject(new Error(`Benchmark worker exited with code ${code}`));
    });
  });
}

ipcMain.handle("hardware:quick", () => getQuickHardware());
ipcMain.handle("hardware:get", () => getHardwareSnapshot());
ipcMain.handle("hardware:refresh", () => {
  graphicsSnapshot = undefined;
  storageSnapshot = undefined;
  return getHardwareSnapshot(true);
});
ipcMain.handle("hardware:official-product-image", (_event, product) =>
  findOfficialProductImage(product || {})
);
ipcMain.handle("hardware:graphics-details", () => getGraphicsDetails());
ipcMain.handle("hardware:graphics-telemetry", () => getGraphicsTelemetry());
ipcMain.handle("storage:get", (_event, refresh) => getStorageSnapshot(Boolean(refresh)));
ipcMain.handle("cleanup:scan", async (_event, categories) => {
  if (process.platform !== "win32") throw new Error("Temizlik yalnızca Windows'ta kullanılabilir.");
  if (cleanupBusy) throw new Error("Bir temizlik işlemi zaten devam ediyor.");
  const allowed = ["user_temp", "system_temp", "recycle_bin"];
  if (!Array.isArray(categories) || !categories.length ||
      categories.some((category) => !allowed.includes(category)) ||
      new Set(categories).size !== categories.length) {
    throw new Error("Geçerli temizlik alanlarını seçin.");
  }
  cleanupBusy = true;
  cleanupPreview = undefined;
  try {
    const results = [];
    const seenRoots = new Set();
    for (const category of categories) {
      try {
        if (category === "recycle_bin") {
          const { stdout } = await execFileAsync("powershell.exe",
            ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", path.join(root, "recycle-bin.ps1"), "-Action", "scan"],
            { timeout: 15_000, windowsHide: true });
          const bin = JSON.parse(stdout);
          results.push({ category, count: bin.count, bytes: bin.bytes, files: bin.files, truncated: bin.truncated });
        } else {
          if (category === "system_temp" && !process.env.SystemRoot) {
            throw new Error("Windows sistem klasörü belirlenemedi.");
          }
          const directory = category === "user_temp"
            ? os.tmpdir()
            : path.join(process.env.SystemRoot, "Temp");
          const key = path.resolve(directory).toLowerCase();
          if (seenRoots.has(key)) {
            results.push({ category, count: 0, bytes: 0, files: [], note: "Bu klasör başka bir seçili alanla aynı." });
            continue;
          }
          seenRoots.add(key);
          const scan = await scanTempFiles(directory);
          results.push({ category, count: scan.files.length, bytes: scan.files.reduce((sum, file) => sum + file.size, 0), ...scan });
        }
      } catch (error) {
        results.push({ category, count: 0, bytes: 0, files: [], error: error.message });
      }
    }
    cleanupPreview = { id: randomUUID(), results, expires: Date.now() + 10 * 60 * 1000 };
    return {
      id: cleanupPreview.id,
      results: results.map(({ files, ...result }) => ({
        ...result,
        files: files.map(({ name, size }) => ({ name, size }))
      }))
    };
  } finally {
    cleanupBusy = false;
  }
});
ipcMain.handle("cleanup:run", async (event, id) => {
  if (cleanupBusy) throw new Error("Bir temizlik işlemi zaten devam ediyor.");
  if (!cleanupPreview || cleanupPreview.id !== id || cleanupPreview.expires < Date.now()) {
    throw new Error("Tarama süresi doldu; tekrar tarayın.");
  }
  cleanupBusy = true;
  const preview = cleanupPreview;
  cleanupPreview = undefined;
  try {
    const bin = preview.results.find((result) => result.category === "recycle_bin" && !result.error && result.count > 0);
    const options = {
      type: "warning",
      title: "Dosyaları kalıcı olarak sil",
      message: "Taranan dosyalar kalıcı olarak silinecek. Devam edilsin mi?",
      detail: bin
        ? "Geri Dönüşüm Kutusu da tamamen boşaltılacak; bu işlem geri alınamaz. Kutunun içeriği taramadan sonra değişmiş olabilir."
        : "Yalnızca taranan, değişmemiş geçici dosyalar silinir. Bu işlem geri alınamaz.",
      buttons: ["Vazgeç", "Kalıcı olarak sil"],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    };
    const owner = BrowserWindow.fromWebContents(event.sender);
    const answer = owner ? await dialog.showMessageBox(owner, options) : await dialog.showMessageBox(options);
    if (answer.response !== 1) return { canceled: true };
    const results = [];
    for (const entry of preview.results) {
      if (entry.error) {
        results.push({ category: entry.category, error: `Taranamadı: ${entry.error}` });
        continue;
      }
      if (entry.category === "recycle_bin") {
        if (!entry.count) continue;
        try {
          await execFileAsync("powershell.exe",
            ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", path.join(root, "recycle-bin.ps1"), "-Action", "empty"],
            { timeout: 60_000, windowsHide: true });
          results.push({ category: entry.category, emptied: true });
        } catch (error) {
          results.push({ category: entry.category, error: error.message });
        }
      } else {
        results.push({ category: entry.category, ...await deleteScannedFiles(entry.files) });
      }
    }
    return { canceled: false, results };
  } finally {
    cleanupBusy = false;
  }
});
ipcMain.handle("hardware:export-report", (event, format) =>
  exportHardwareReport(BrowserWindow.fromWebContents(event.sender), format)
);
ipcMain.handle("monitor:export-csv", (event, samples) =>
  exportMonitorCsv(BrowserWindow.fromWebContents(event.sender), samples)
);
ipcMain.handle("activity:export-csv", (event, snapshot) =>
  exportActivityCsv(BrowserWindow.fromWebContents(event.sender), snapshot)
);
ipcMain.handle("monitor:sample", () => getResourceMetrics());
ipcMain.handle("monitor:cpu-temperature", () => getLiveCpuTemperature());
ipcMain.handle("monitor:settings:get", () => loadMonitorSettings());
ipcMain.handle("monitor:settings:save", (_event, settings) => saveMonitorSettings(settings));
ipcMain.handle("activity:snapshot", () => getActivitySnapshot());
ipcMain.handle("activity:terminate-process", (_event, candidate) =>
  terminateActivityProcess(candidate)
);
ipcMain.handle("benchmark:history:get", () => loadBenchmarkHistory());
ipcMain.handle("benchmark:history:save", (_event, result) => saveBenchmarkResult(result));
ipcMain.handle("benchmark:history:clear", () => clearBenchmarkHistory());
ipcMain.handle("benchmark:history:export-csv", (event) =>
  exportBenchmarkCsv(BrowserWindow.fromWebContents(event.sender))
);
ipcMain.handle("ram-guard:get-settings", async () => {
  const settings = await loadRamGuardSettings();
  return {
    ...settings,
    supported: process.platform === "win32",
    status: lastRamGuardStatus
  };
});
ipcMain.handle("ram-guard:save-settings", (_event, settings) => saveRamGuardSettings(settings));
ipcMain.handle("benchmark:run", async (_event, mode) => {
  if (mode !== "single" && mode !== "multi") {
    throw new Error("Benchmark mode must be 'single' or 'multi'.");
  }

  const workerCount =
    mode === "single"
      ? 1
      : Math.max(1, Math.min(os.cpus().length, MAX_BENCH_WORKERS));
  const results = await Promise.all(
    Array.from({ length: workerCount }, () => runWorker())
  );
  const operations = results.reduce((sum, result) => sum + result.operations, 0);

  return {
    mode,
    workers: workerCount,
    durationMs: BENCH_DURATION_MS,
    score: Math.round(operations / (BENCH_DURATION_MS / 1000))
  };
});

function createWindow() {
  const window = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 700,
    minHeight: 560,
    backgroundColor: "#0c0f13",
    title: "PCSecure Donanım İzleyicisi",
    webPreferences: {
      preload: path.join(root, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: !runningElevated
    }
  });

  window.loadFile(path.resolve(root, "..", "frontend", "index.html"));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  if (process.platform === "win32") {
    app.setAppUserModelId("com.pcsecure.hardwaremonitor");
  }
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}).catch((error) => {
  console.error("Could not start PCSecure Hardware Monitor:", error);
  app.quit();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  taskManagerCpuSampler.stop();
  cpuTemperatureSampler.stop();
  if (ramGuardTimer) clearInterval(ramGuardTimer);
});
