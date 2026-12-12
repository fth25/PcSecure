const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pcsecure", {
  getQuickHardware: () => ipcRenderer.invoke("hardware:quick"),
  getHardware: () => ipcRenderer.invoke("hardware:get"),
  refreshHardware: () => ipcRenderer.invoke("hardware:refresh"),
  getOfficialProductImage: (product) => ipcRenderer.invoke("hardware:official-product-image", product),
  getGraphicsDetails: () => ipcRenderer.invoke("hardware:graphics-details"),
  getGraphicsTelemetry: () => ipcRenderer.invoke("hardware:graphics-telemetry"),
  getStorage: (refresh = false) => ipcRenderer.invoke("storage:get", refresh),
  scanCleanup: (categories) => ipcRenderer.invoke("cleanup:scan", categories),
  runCleanup: (id) => ipcRenderer.invoke("cleanup:run", id),
  getResourceMetrics: () => ipcRenderer.invoke("monitor:sample"),
  getCpuTemperature: () => ipcRenderer.invoke("monitor:cpu-temperature"),
  getMonitorSettings: () => ipcRenderer.invoke("monitor:settings:get"),
  saveMonitorSettings: (settings) => ipcRenderer.invoke("monitor:settings:save", settings),
  exportMonitorCsv: (samples) => ipcRenderer.invoke("monitor:export-csv", samples),
  getActivitySnapshot: () => ipcRenderer.invoke("activity:snapshot"),
  exportActivityCsv: (snapshot) => ipcRenderer.invoke("activity:export-csv", snapshot),
  terminateActivityProcess: (processIdentity) =>
    ipcRenderer.invoke("activity:terminate-process", processIdentity),
  runBenchmark: (mode) => ipcRenderer.invoke("benchmark:run", mode),
  exportHardwareReport: (format) => ipcRenderer.invoke("hardware:export-report", format),
  getBenchmarkHistory: () => ipcRenderer.invoke("benchmark:history:get"),
  saveBenchmarkResult: (result) => ipcRenderer.invoke("benchmark:history:save", result),
  clearBenchmarkHistory: () => ipcRenderer.invoke("benchmark:history:clear"),
  exportBenchmarkCsv: () => ipcRenderer.invoke("benchmark:history:export-csv"),
  getRamGuardSettings: () => ipcRenderer.invoke("ram-guard:get-settings"),
  saveRamGuardSettings: (settings) => ipcRenderer.invoke("ram-guard:save-settings", settings),
  onRamGuardStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on("ram-guard:status", listener);
    return () => ipcRenderer.removeListener("ram-guard:status", listener);
  }
});
