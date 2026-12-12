const content = document.querySelector("#content");
const tabs = [...document.querySelectorAll(".tab")];
const updated = document.querySelector("#last-updated");
const refreshButton = document.querySelector("#refresh");
const exportButtons = [...document.querySelectorAll("[data-report-format]")];

let hardware;
const officialProductImages = new Map();
const officialProductImageRequests = new Set();
let activeTab = "cpu";
let graphicsDetailsLoading = false;
let graphicsDetailsLoaded = false;
let graphicsDetailsError = "";
let graphicsTelemetry = [];
let graphicsTelemetryLoading = false;
let graphicsTelemetryLoaded = false;
let graphicsTelemetryError = "";
let gpuTestStarting = false;
let gpuTestCancellationMessage = "";
let activeGpuTest;
let gpuTestDurationSeconds = 10;
let gpuTestStatus = {
  kind: "idle",
  message: "3B GPU model testi hazır.",
  progress: 0,
  renderer: "",
  fps: null
};
let storageInfo;
let storageLoading = false;
let storageLoaded = false;
let storageError = "";
let storageTimer;
const STORAGE_POLL_MS = 5000;
const cleanupLabels = { user_temp: "Kullanıcı geçici dosyaları", system_temp: "Windows geçici dosyaları", recycle_bin: "Geri Dönüşüm Kutusu" };
let cleanupSelected = ["user_temp", "system_temp", "recycle_bin"];
let cleanupPreview;
let cleanupBusy = false;
let cleanupMessage = "";
let monitorTimer;
let monitorRequestPending = false;
let monitorPaused = false;
let monitorSettings = {
  intervalMs: 1200,
  cpuAlertsEnabled: false,
  memoryAlertsEnabled: false,
  cpuThresholdPercent: 85,
  memoryThresholdPercent: 85
};
let monitorSettingsLoading = true;
let monitorSettingsSaving = false;
let monitorSettingsError = "";
let monitorSettingsExpanded = false;
let activitySnapshot;
let activityLoading = false;
let activityExporting = false;
let activityTerminationInProgress = false;
let activityLoaded = false;
let activityError = "";
let activityActionStatus;
let activitySearch = "";
let activitySort = "cpu";
const MONITOR_HISTORY_LIMIT = 60;
const monitorState = { samples: [], latest: null, error: "", lastAlert: "" };
let ramGuardSettings = {
  thresholdPercent: null,
  enabled: false,
  supported: false
};
let ramGuardSettingsLoading = true;
let ramGuardSettingsError = "";
let ramGuardSaving = false;
let ramGuardStatus;
let benchmarkHistory = [];
let benchmarkHistoryLoaded = false;
let benchmarkHistoryLoading = false;
let benchmarkHistoryError = "";

const unavailable = "Bilgi alınamadı";
const GPU_TEST_DURATIONS = [10, 20, 30];
const GPU_TEST_MAX_TEMPERATURE_C = 85;
const GPU_TEST_MAX_FPS = 60;
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
})[character]);
const text = (value) => value === null || value === undefined || value === ""
  ? unavailable
  : escapeHtml(value);
const bytes = (value) => value
  ? `${(value / 1024 ** 3).toFixed(1)} GB`
  : unavailable;
const storageBytes = (value) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return unavailable;
  const units = ["B", "KB", "MB", "GB", "TB"];
  let amount = value;
  let unitIndex = 0;
  while (amount >= 1024 && unitIndex < units.length - 1) {
    amount /= 1024;
    unitIndex += 1;
  }
  return `${amount.toFixed(unitIndex > 0 ? 1 : 0)} ${units[unitIndex]}`;
};
const formatRate = (value) => Number.isFinite(value)
  ? `${storageBytes(value)}/s`
  : "İkinci ölçüm bekleniyor";
const formatCounter = (value) => Number.isFinite(value)
  ? value.toLocaleString("tr-TR")
  : unavailable;
const formatUptime = (seconds) => {
  if (!Number.isFinite(seconds)) return unavailable;
  const totalHours = Math.floor(seconds / 3600);
  const days = Math.floor(totalHours / 24);
  return `${days} gün ${totalHours % 24} saat`;
};
const formatDuration = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return unavailable;
  const totalMinutes = Math.floor(seconds / 60);
  return `${Math.floor(totalMinutes / 60)} sa ${totalMinutes % 60} dk`;
};
const rows = (items) => items.map(([label, value]) =>
  `<div class="row"><span>${label}</span><span>${text(value)}</span></div>`
).join("");
const card = (title, items) =>
  `<article class="info-card"><h3>${title}</h3>${rows(items)}</article>`;
const section = (title, body) => {
  const category = {
    "İşlemci": "DONANIM",
    "Anakart": "DONANIM",
    "Bellek": "DONANIM",
    "Ekran kartı": "DONANIM",
    "Depolama": "DEPOLAMA",
    "Süreçler ve ağ": "SİSTEM ETKİNLİĞİ",
    "İşlemci performans testi": "PERFORMANS",
    "Canlı sistem izleme": "CANLI İZLEME",
    "Hakkında": "UYGULAMA"
  }[title] || "SİSTEM";
  return `<div class="page-heading"><div><p class="eyebrow">${category}</p><h2>${title}</h2></div><span class="heading-line"></span></div>${body}`;
};

function productImageKey(kind, name, vendor) {
  return `${kind}:${vendor || ""}:${name || ""}`.toLowerCase();
}

function manufacturerBrand(name, vendor) {
  const identity = `${vendor || ""} ${name || ""}`.toLowerCase();
  if (identity.includes("nvidia") || identity.includes("geforce")) return { label: "NVIDIA", color: "#91d64a", mark: "nvidia" };
  if (identity.includes("amd") || identity.includes("advanced micro devices") || identity.includes("radeon")) return { label: "AMD", color: "#ff766c", mark: "amd" };
  if (identity.includes("intel")) return { label: "INTEL", color: "#6daeff", mark: "intel" };
  if (identity.includes("asrock")) return { label: "ASROCK", color: "#e5e5e5", mark: "asrock" };
  if (identity.includes("asus")) return { label: "ASUS", color: "#f0f0f0", mark: "asus" };
  if (identity.includes("msi")) return { label: "MSI", color: "#ff6d75", mark: "msi" };
  if (identity.includes("gigabyte")) return { label: "GIGABYTE", color: "#63b6ff", mark: "gigabyte" };
  if (identity.includes("corsair")) return { label: "CORSAIR", color: "#f2c94c", mark: "corsair" };
  if (identity.includes("kingston")) return { label: "KINGSTON", color: "#ff786e", mark: "kingston" };
  if (identity.includes("samsung")) return { label: "SAMSUNG", color: "#72a8ff", mark: "samsung" };
  if (identity.includes("seagate")) return { label: "SEAGATE", color: "#5ec7ed", mark: "seagate" };
  if (identity.includes("western digital") || identity.includes("wd ")) return { label: "WD", color: "#6dc5ff", mark: "wd" };
  if (identity.includes("crucial")) return { label: "CRUCIAL", color: "#65c7ff", mark: "crucial" };
  if (identity.includes("lexar") || /\bld4bu008g-3200xg\b/i.test(identity)) return { label: "LEXAR", color: "#f0c84b", mark: "lexar" };
  return { label: vendor && vendor !== "Unknown" ? text(vendor).toUpperCase() : "DONANIM", color: "#7dd6bf", mark: "generic" };
}

function manufacturerLogo(brand) {
  const logoText = brand.mark === "generic" ? brand.label.slice(0, 4) : brand.label;
  return `<span class="manufacturer-logo manufacturer-logo-${brand.mark}" aria-label="${brand.label} üretici logosu">
    <svg viewBox="0 0 124 30" role="img" aria-hidden="true">
      ${brand.mark === "nvidia" ? '<path d="M3 15c13-12 30-12 43 0-13 12-30 12-43 0Z" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="23" cy="15" r="5" fill="currentColor"/>' : ""}
      ${brand.mark === "amd" ? '<path d="M4 5h14l10 10-10 10H4l10-10Z" fill="currentColor"/>' : ""}
      ${brand.mark === "intel" ? '<ellipse cx="16" cy="15" rx="13" ry="10" fill="none" stroke="currentColor" stroke-width="2"/>' : ""}
      ${brand.mark === "asrock" ? '<path d="M4 15 12 7l8 8-8 8Z" fill="currentColor"/>' : ""}
      ${brand.mark === "lexar" ? '<rect x="4" y="6" width="18" height="18" rx="3" fill="currentColor"/>' : ""}
      <text x="${["nvidia", "amd", "intel", "asrock", "lexar"].includes(brand.mark) ? 29 : 4}" y="20" fill="currentColor">${logoText}</text>
    </svg>
  </span>`;
}

function modelArtwork(kind, name, vendor) {
  const brand = manufacturerBrand(name, vendor);
  const art = {
    cpu: `<rect x="38" y="12" width="104" height="104" rx="13" fill="#222b33" stroke="var(--art-accent)" stroke-width="2"/>
      <rect x="50" y="24" width="80" height="80" rx="9" fill="#13191f" stroke="#54616c"/>
      <rect x="62" y="36" width="56" height="56" rx="5" fill="#202830" stroke="var(--art-accent)"/>
      <path d="M70 45h40M70 53h40M70 75h40M70 83h40M48 4v8m18-8v8m18-8v8m18-8v8m18-8v8m18-8v8M48 116v8m18-8v8m18-8v8m18-8v8m18-8v8m18-8v8M30 30h8m-8 18h8m-8 18h8m-8 18h8m-8 18h8m104-72h8m-8 18h8m-8 18h8m-8 18h8m-8 18h8" stroke="var(--art-accent)" stroke-width="2" opacity=".8"/>
      <circle cx="90" cy="64" r="13" fill="var(--art-accent)" opacity=".15"/>`,
    board: `<path d="M24 13h132l10 12v83l-12 9H24l-8-10V24z" fill="#182229" stroke="var(--art-accent)" stroke-width="2"/>
      <rect x="39" y="28" width="43" height="43" rx="5" fill="#11171c" stroke="#56646d"/>
      <rect x="48" y="37" width="25" height="25" rx="3" fill="var(--art-accent)" opacity=".23"/>
      <rect x="104" y="28" width="32" height="7" rx="2" fill="#40505a"/><rect x="104" y="41" width="32" height="7" rx="2" fill="#40505a"/>
      <rect x="39" y="85" width="99" height="7" rx="2" fill="#46535c"/><rect x="39" y="99" width="74" height="5" rx="2" fill="var(--art-accent)" opacity=".65"/>
      <path d="M82 50h14v22H82m0-11h-8m40 0h22M90 72v13m-29-14v14" fill="none" stroke="var(--art-accent)" stroke-width="2" opacity=".75"/>
      <circle cx="147" cy="32" r="4" fill="var(--art-accent)"/>`,
    memory: `<rect x="17" y="28" width="150" height="62" rx="8" fill="#1b252c" stroke="var(--art-accent)" stroke-width="2"/>
      <rect x="27" y="38" width="29" height="38" rx="4" fill="#11171c" stroke="#48565f"/>
      <rect x="63" y="38" width="29" height="38" rx="4" fill="#11171c" stroke="#48565f"/>
      <rect x="99" y="38" width="29" height="38" rx="4" fill="#11171c" stroke="#48565f"/>
      <rect x="135" y="38" width="22" height="38" rx="4" fill="#11171c" stroke="#48565f"/>
      <path d="M28 92v14m12-14v14m12-14v14m12-14v14m12-14v14m12-14v14m12-14v14m12-14v14m12-14v14m12-14v14m12-14v14m12-14v14" stroke="var(--art-accent)" stroke-width="3"/>
      <path d="M35 48h13m-13 8h13m-13 8h13m22-16h13m-13 8h13m-13 8h13m22-16h13m-13 8h13m-13 8h13" stroke="var(--art-accent)" stroke-width="2" opacity=".72"/>`,
    gpu: `<path d="M16 33q0-12 13-12h124q12 0 12 12v54q0 12-12 12H29Q16 99 16 87z" fill="#1c252c" stroke="var(--art-accent)" stroke-width="2"/>
      <path d="M28 28h108v8H28z" fill="var(--art-accent)" opacity=".25"/>
      <circle cx="66" cy="61" r="25" fill="#11171c" stroke="#59656d" stroke-width="2"/><circle cx="66" cy="61" r="6" fill="var(--art-accent)"/>
      <circle cx="119" cy="61" r="25" fill="#11171c" stroke="#59656d" stroke-width="2"/><circle cx="119" cy="61" r="6" fill="var(--art-accent)"/>
      <path d="M66 39v16m0 12v16m-22-22h16m12 0h16m31-22v16m0 12v16m-22-22h16m12 0h16" stroke="var(--art-accent)" stroke-width="3" opacity=".65"/>
      <path d="M26 104h118l-8 9H34z" fill="#78848c"/>`
  }[kind];

  const imageUrl = officialProductImages.get(productImageKey(kind, name, vendor));
  const officialLogo = kind === "board" && brand.mark === "asrock"
    ? "https://www.asrock.com/images/logo.png"
    : kind === "memory" && brand.mark === "lexar"
      ? "https://www-oss.lexar.com/Lexar30.png"
      : null;
  const visual = officialLogo
    ? `<div class="official-logo-container"><img class="official-manufacturer-logo" src="${officialLogo}" alt="${brand.label} üretici logosu"><span class="official-logo-error" hidden>Üretici logosu yüklenemedi</span></div>`
    : imageUrl
    ? `<img src="${text(imageUrl)}" alt="${text(name)} üretici görseli" loading="lazy">`
    : `<svg viewBox="0 0 180 128" aria-hidden="true">${art}</svg>`;
  return `<figure class="model-art ${kind}-art" style="--art-accent:${brand.color}" role="img" aria-label="${text(name)}">
    ${officialLogo ? "" : `<div class="manufacturer-logo-badge">${manufacturerLogo(brand)}</div>`}
    ${visual}
    <figcaption><span>${brand.label}</span>${text(name)}</figcaption>
  </figure>`;
}

async function loadOfficialProductImages() {
  const tab = activeTab;
  const products = tab === "cpu"
    ? [{ kind: "cpu", vendor: hardware?.cpu?.vendor, name: hardware?.cpu?.name }]
    : tab === "graphics"
      ? (hardware?.graphics || []).map((gpu) => ({ kind: "gpu", vendor: gpu.vendor, name: gpu.name }))
      : [];
  const changed = await Promise.all(products.map(async ({ kind, vendor, name }) => {
    const key = productImageKey(kind, name, vendor);
    if (!name || officialProductImages.has(key) || officialProductImageRequests.has(key)) return false;
    officialProductImageRequests.add(key);
    try {
      const imageUrl = await window.pcsecure.getOfficialProductImage({ vendor, name });
      if (imageUrl) {
        officialProductImages.set(key, imageUrl);
        return true;
      }
    } catch (error) {
      console.error("Ürün görseli alınamadı:", error);
    } finally {
      officialProductImageRequests.delete(key);
    }
    return false;
  }));
  if (changed.some(Boolean) && activeTab === tab && !gpuTestStarting && !activeGpuTest) render();
}

function renderCpu(cpu) {
  const cache = cpu.cache || {};
  const formatCache = (kb) => {
    if (!kb) return unavailable;
    return kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`;
  };
  const flags = cpu.flags || [];
  const coreCount = cpu.cores ?? "—";
  const threadCount = cpu.threads ?? "—";
  const speed = cpu.speedGHz ? `${cpu.speedGHz} GHz` : "—";

  return section("İşlemci", `
    <article class="hero-card">
      <div class="hero-layout">
        <div class="hero-copy">
          <div class="hero-topline">
            <span class="hero-label"><span class="live-dot"></span>İŞLEMCİ ÖZETİ</span>
            <span class="hero-tag">CPU</span>
          </div>
          <div class="hero-value">${text(cpu.name)}</div>
          <div class="hero-sub">${text(cpu.vendor)} <span class="dot-separator">•</span> ${text(cpu.socket)}</div>
        </div>
        ${modelArtwork("cpu", cpu.name, cpu.vendor)}
      </div>
      <div class="hero-stats">
        <div><span>ÇEKİRDEK</span><strong>${coreCount}</strong></div>
        <div><span>İŞ PARÇACIĞI</span><strong>${threadCount}</strong></div>
        <div><span>ANLIK HIZ</span><strong>${speed}</strong></div>
      </div>
    </article>
    <div class="grid">
      ${card("İşlemci kimliği", [
        ["Üretici", cpu.vendor],
        ["Aile", cpu.family],
        ["Model", cpu.model],
        ["Stepping", cpu.stepping],
        ["Soket", cpu.socket]
      ])}
      ${card("Saat hızı ve çekirdekler", [
        ["Anlık hız", cpu.speedGHz ? `${cpu.speedGHz} GHz` : null],
        ["Anlık çarpan", cpu.multiplier ? `×${cpu.multiplier}` : null],
        ["Maksimum hız", cpu.maxSpeedGHz ? `${cpu.maxSpeedGHz} GHz` : null],
        ["Fiziksel çekirdek", cpu.cores],
        ["Mantıksal iş parçacığı", cpu.threads]
      ])}
      ${card("Önbellek", [
        ["L1 veri", formatCache(cache.l1DataKB)],
        ["L1 komut", formatCache(cache.l1InstructionKB)],
        ["L2", formatCache(cache.l2KB)],
        ["L3", formatCache(cache.l3KB)]
      ])}
      <article class="info-card instruction-card">
        <h3>Komut kümesi</h3>
        ${flags.length
          ? `<div class="chip-list">${flags.map((flag) => `<span class="chip">${escapeHtml(flag)}</span>`).join("")}</div>`
          : `<p class="empty">${unavailable} <span>Bu bilgi işletim sistemi arayüzünde sunulmuyor.</span></p>`}
      </article>
    </div>
  `);
}

function renderMainboard(board) {
  return section("Anakart", `
    <article class="component-hero">
      ${modelArtwork("board", board.model, board.manufacturer)}
      <div><p class="eyebrow">ANAKART MODELİ</p><h3>${text(board.model)}</h3><p class="hero-sub">${text(board.manufacturer)} <span class="dot-separator">•</span> ${text(board.chipset)}</p></div>
    </article>
    <div class="grid">
      ${card("Kart bilgisi", [
        ["Üretici", board.manufacturer],
        ["Model", board.model],
        ["Sürüm", board.version],
        ["Yonga seti", board.chipset]
      ])}
      ${card("BIOS", [
        ["Üretici", board.biosVendor],
        ["Sürüm", board.biosVersion],
        ["Yayın tarihi", board.biosDate]
      ])}
    </div>
  `);
}

function renderMemory(memory) {
  const modules = memory.modules || [];
  const moduleCards = modules.length
    ? modules.map((module, index) => `<article class="info-card component-card">
      ${modelArtwork("memory", module.partNumber || module.model || module.type, module.manufacturer)}
      <div class="component-info">
        <h3>Bellek modülü ${index + 1}</h3>
        ${rows([
          ["Model", module.model],
          ["Parça numarası", module.partNumber],
          ["Kapasite", bytes(module.sizeBytes)],
          ["Tür", module.type],
          ["Hız", module.speedMHz ? `${module.speedMHz} MHz` : null],
          ["Üretici", module.manufacturer],
          ["Form faktörü", module.formFactor]
        ])}
      </div>
    </article>`).join("")
    : `<article class="info-card"><p class="empty">İşletim sistemi bellek modülü ayrıntısı bildirmedi.</p></article>`;

  return section("Bellek", `
    <article class="hero-card memory-hero">
      <div class="hero-layout">
        <div class="hero-copy">
          <div class="hero-topline"><span class="hero-label">TAKILI BELLEK</span><span class="hero-tag">RAM</span></div>
          <div class="hero-value">${bytes(memory.totalBytes)}</div>
          <div class="hero-sub">${bytes(memory.availableBytes)} kullanılabilir <span class="dot-separator">•</span> ${modules.length} modül</div>
        </div>
        ${modelArtwork("memory", modules[0]?.partNumber || modules[0]?.model || modules[0]?.type || "RAM", modules[0]?.manufacturer)}
      </div>
    </article>
    <div class="grid">
      ${moduleCards}
      ${card("Bellek yapılandırması", [
        ["Kanal", "İşletim sistemi arayüzünden alınamıyor"],
        ["Zamanlamalar", "İşletim sistemi arayüzünden alınamıyor"]
      ])}
    </div>
    ${renderRamGuard()}
  `);
}

function renderRamGuard() {
  const threshold = ramGuardSettings.thresholdPercent ?? 85;
  const disabled = ramGuardSettingsLoading || ramGuardSaving ||
    (!ramGuardSettings.supported && !ramGuardSettingsError);
  let statusMessage = "Henüz bir eşik kaydedilmedi.";
  let statusKind = "info";

  if (ramGuardSettingsLoading) {
    statusMessage = "RAM koruyucu ayarları yükleniyor…";
  } else if (ramGuardSettingsError) {
    statusMessage = ramGuardSettingsError;
    statusKind = "error";
  } else if (ramGuardSaving) {
    statusMessage = "Ayarlar kaydediliyor…";
  } else if (ramGuardStatus) {
    statusMessage = ramGuardStatus.message;
    statusKind = ramGuardStatus.kind;
  } else if (ramGuardSettings.enabled) {
    statusMessage = `Etkin · eşik %${ramGuardSettings.thresholdPercent}. PCSecure açık olduğu sürece izlenir.`;
  } else if (ramGuardSettings.thresholdPercent !== null) {
    statusMessage = `Kapalı · kaydedilmiş eşik %${ramGuardSettings.thresholdPercent}.`;
  }
  const statusClass = statusKind === "error" ? "error-message" : statusKind;

  return `<form id="ram-guard-form" class="info-card ram-guard-card">
    <div class="ram-guard-heading">
      <div><p class="eyebrow">OTOMATİK BELLEK YÖNETİMİ</p><h3>RAM kullanım eşiği</h3></div>
      <span class="guard-badge ${ramGuardSettings.enabled ? "enabled" : ""}">${ramGuardSettings.enabled ? "ETKİN" : "KAPALI"}</span>
    </div>
    <p class="guard-description">Bu bir RAM kotası değildir. Sistem RAM kullanımı seçtiğin seviyeye ulaştığında Windows bekleme listesini temizlemeyi dene ve masaüstü bildirimi göster.</p>
    <div class="guard-controls">
      <label class="threshold-control" for="ram-threshold">
        <span>Eşik seviyesi</span>
        <span class="threshold-value"><output id="ram-threshold-value">${threshold}%</output></span>
        <input id="ram-threshold" name="threshold" type="range" min="50" max="99" step="1" value="${threshold}" ${disabled ? "disabled" : ""}>
        <span class="threshold-range"><span>%50</span><span>%99</span></span>
      </label>
      <label class="guard-toggle">
        <input name="enabled" type="checkbox" ${ramGuardSettings.enabled ? "checked" : ""} ${disabled ? "disabled" : ""}>
        <span class="toggle-track" aria-hidden="true"></span>
        <span class="toggle-copy"><strong>Otomatik temizleme</strong><small>Eşik aşılınca çalıştır</small></span>
      </label>
    </div>
    <div class="guard-notice"><strong>Not:</strong> Windows bekleme listesi temizlenir; PCSecure uygulama önbelleği silinmez. İşlem yönetici izni gerektirebilir ve önbellek tekrar oluşturulurken performansı geçici etkileyebilir. Uygulama izni otomatik yükseltmez.</div>
    <div class="guard-footer">
      <p class="guard-status ${statusClass}" role="status">${escapeHtml(statusMessage)}</p>
      <button class="bench-button primary" type="submit" ${disabled || ramGuardSaving ? "disabled" : ""}>${ramGuardSaving ? "Kaydediliyor…" : "Ayarları kaydet"}</button>
    </div>
    ${!ramGuardSettingsLoading && !ramGuardSettings.supported && !ramGuardSettingsError
      ? `<p class="guard-platform-note">Windows bekleme listesi temizliği yalnızca Windows'ta kullanılabilir.</p>`
      : ""}
  </form>`;
}

function renderGraphics(graphics) {
  const cards = graphics.length
    ? graphics.map((gpu, index) => `<article class="info-card device-card">
      ${modelArtwork("gpu", gpu.name, gpu.vendor)}
      <div class="device-card-info">
        <h3>Ekran kartı ${index + 1}</h3>
        ${rows([
          ["Model", gpu.name],
          ["Üretici", gpu.vendor],
          ["VRAM", gpu.vramMB ? `${gpu.vramMB} MB` : graphicsDetailsLoading ? "Bellek kapasitesi ölçülüyor…" : null],
          ["Sürücü sürümü", gpu.driverVersion],
          ["GPU kullanımı", formatGpuTelemetryValue(getGraphicsTelemetryFor(gpu, index)?.utilizationPercent, (value) => `%${value.toFixed(0)}`)],
          ["Sıcaklık", formatGpuTelemetryValue(getGraphicsTelemetryFor(gpu, index)?.temperatureC, (value) => `${value.toFixed(0)} °C`)],
          ["VRAM kullanımı", formatGpuMemory(getGraphicsTelemetryFor(gpu, index))],
          ["Fan hızı", formatGpuTelemetryValue(getGraphicsTelemetryFor(gpu, index)?.fanSpeedPercent, (value) => `%${value.toFixed(0)}`)]
        ])}
      </div>
    </article>`).join("")
    : `<article class="info-card"><p class="empty">İşletim sistemi ekran kartı bildirmedi.</p></article>`;
  const error = graphicsDetailsError
    ? `<div class="error">VRAM bilgisi alınamadı: ${escapeHtml(graphicsDetailsError)}</div>`
    : "";
  const telemetryError = graphicsTelemetryError
    ? `<div class="error">GPU telemetrisi alınamadı: ${escapeHtml(graphicsTelemetryError)}</div>`
    : "";
  return section("Ekran kartı", `${error}${telemetryError}<div class="grid graphics-grid ${graphics.length <= 1 ? "single" : ""}">${cards}</div>${renderGpuTestPanel()}`);
}

function getGraphicsTelemetryFor(gpu, index) {
  const name = gpu.name?.toLocaleLowerCase();
  return graphicsTelemetry.find((item) =>
    item.name && item.name.toLocaleLowerCase() === name
  ) || graphicsTelemetry[index];
}

function formatGpuTelemetryValue(value, formatter) {
  if (Number.isFinite(value)) return formatter(value);
  return graphicsTelemetryLoading ? "Okunuyor…" : "Sensör yok";
}

function formatGpuMemory(telemetry) {
  if (Number.isFinite(telemetry?.memoryUsedMB) && Number.isFinite(telemetry?.memoryTotalMB)) {
    return `${telemetry.memoryUsedMB.toLocaleString("tr-TR")} / ${telemetry.memoryTotalMB.toLocaleString("tr-TR")} MB`;
  }
  return graphicsTelemetryLoading ? "Okunuyor…" : "Sensör yok";
}

function getMaximumGpuTelemetryValue(field) {
  const values = graphicsTelemetry
    .map((gpu) => gpu[field])
    .filter(Number.isFinite);
  return values.length ? Math.max(...values) : null;
}

function getGpuMemoryTelemetry() {
  return graphicsTelemetry.find((gpu) =>
    Number.isFinite(gpu.memoryUsedMB) && Number.isFinite(gpu.memoryTotalMB)
  );
}

function updateGpuTestMetrics() {
  const fps = document.querySelector("#gpu-test-live-fps");
  if (fps) fps.textContent = Number.isFinite(gpuTestStatus.fps) ? `${gpuTestStatus.fps.toFixed(0)} FPS` : "—";

  const temperature = document.querySelector("#gpu-test-live-temperature");
  const hottestTemperature = getHottestGpuTemperature(graphicsTelemetry);
  if (temperature) temperature.textContent = hottestTemperature === null ? "Sensör yok" : `${hottestTemperature.toFixed(0)} °C`;

  const load = document.querySelector("#gpu-test-live-load");
  const gpuLoad = getMaximumGpuTelemetryValue("utilizationPercent");
  if (load) load.textContent = gpuLoad === null ? "Sensör yok" : `%${gpuLoad.toFixed(0)}`;

  const memoryElement = document.querySelector("#gpu-test-live-memory");
  const memory = getGpuMemoryTelemetry();
  if (memoryElement) {
    memoryElement.textContent = memory
      ? `${memory.memoryUsedMB.toLocaleString("tr-TR")} / ${memory.memoryTotalMB.toLocaleString("tr-TR")} MB`
      : "Sensör yok";
  }

  const fan = document.querySelector("#gpu-test-live-fan");
  const fanSpeed = getMaximumGpuTelemetryValue("fanSpeedPercent");
  if (fan) fan.textContent = fanSpeed === null ? "Sensör yok" : `%${fanSpeed.toFixed(0)}`;
}

function renderGpuTestPanel() {
  const busy = gpuTestStarting || Boolean(activeGpuTest);
  const temperature = getHottestGpuTemperature(graphicsTelemetry);
  const gpuLoad = getMaximumGpuTelemetryValue("utilizationPercent");
  const memory = getGpuMemoryTelemetry();
  const fanSpeed = getMaximumGpuTelemetryValue("fanSpeedPercent");
  const overlayTitle = gpuTestStatus.kind === "idle"
    ? "Teste hazır"
    : gpuTestStatus.kind === "error"
      ? gpuTestStatus.progress > 0 ? "Test güvenlik için durduruldu" : "Test çalıştırılamadı"
      : gpuTestStatus.kind === "stopped"
        ? "Test durduruldu"
        : "Test tamamlandı";
  return `<article class="info-card gpu-test-card">
    <div class="gpu-test-heading">
      <div>
        <p class="eyebrow">GPU TANILAMA</p>
        <h3>3B GPU model testi</h3>
        <p class="gpu-test-description">Dönen, aydınlatmalı ekran kartı modeliyle FPS ve donanım telemetrisini canlı izle.</p>
      </div>
      <span class="guard-badge">SINIRLI TEST</span>
    </div>
    <div class="gpu-test-layout">
      <div class="gpu-test-stage">
        <canvas id="gpu-test-canvas" width="960" height="540" aria-label="Dönen 3B ekran kartı modeli ve GPU testi"></canvas>
        <div class="gpu-test-overlay ${busy ? "hidden" : ""}">
          <span>WEBGL 2</span>
          <strong>${overlayTitle}</strong>
          <small>3B soğutucu modeli ve dönen fanlar</small>
        </div>
      </div>
      <div class="gpu-test-controls">
        <label for="gpu-test-duration">Test süresi</label>
        <select id="gpu-test-duration" ${busy ? "disabled" : ""}>
          ${GPU_TEST_DURATIONS.map((seconds) => `<option value="${seconds}" ${gpuTestDurationSeconds === seconds ? "selected" : ""}>${seconds} saniye</option>`).join("")}
        </select>
        <button class="bench-button primary" data-gpu-test-start type="button" ${busy ? "disabled" : ""}>${gpuTestStarting ? "Hazırlanıyor…" : "GPU testini başlat"}</button>
        <button class="bench-button gpu-stop-button" data-gpu-test-stop type="button" ${busy ? "" : "disabled"}>Testi durdur</button>
        <button class="text-button gpu-refresh-button" data-gpu-telemetry-refresh type="button" ${graphicsTelemetryLoading || busy ? "disabled" : ""}>Telemetriyi yenile</button>
      </div>
    </div>
    <div class="gpu-test-metrics" aria-label="Canlı GPU test değerleri">
      <div class="gpu-test-metric"><span>FPS</span><strong id="gpu-test-live-fps">${Number.isFinite(gpuTestStatus.fps) ? `${gpuTestStatus.fps.toFixed(0)} FPS` : "—"}</strong><small>Canlı · test sonrası ortalama</small></div>
      <div class="gpu-test-metric"><span>GPU SICAKLIĞI</span><strong id="gpu-test-live-temperature">${temperature === null ? "Sensör yok" : `${temperature.toFixed(0)} °C`}</strong><small>En yüksek algılanan GPU</small></div>
      <div class="gpu-test-metric"><span>GPU YÜKÜ</span><strong id="gpu-test-live-load">${gpuLoad === null ? "Sensör yok" : `%${gpuLoad.toFixed(0)}`}</strong><small>Son telemetri örneği</small></div>
      <div class="gpu-test-metric"><span>VRAM</span><strong id="gpu-test-live-memory">${memory ? `${memory.memoryUsedMB.toLocaleString("tr-TR")} / ${memory.memoryTotalMB.toLocaleString("tr-TR")} MB` : "Sensör yok"}</strong><small>Kullanılan / toplam</small></div>
      <div class="gpu-test-metric"><span>FAN</span><strong id="gpu-test-live-fan">${fanSpeed === null ? "Sensör yok" : `%${fanSpeed.toFixed(0)}`}</strong><small>Donanım bildiriyorsa</small></div>
    </div>
    <div class="gpu-test-feedback">
      <div class="gpu-test-progress" role="progressbar" aria-label="GPU testi ilerlemesi" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${gpuTestStatus.progress}">
        <span style="width:${gpuTestStatus.progress}%"></span>
      </div>
      <p class="gpu-test-status ${gpuTestStatus.kind}" id="gpu-test-status" role="status">${escapeHtml(gpuTestStatus.message)}</p>
      <p class="gpu-renderer" id="gpu-test-renderer">${gpuTestStatus.renderer ? `WebGL aygıtı: ${escapeHtml(gpuTestStatus.renderer)}` : "WebGL aygıtı test başladığında belirlenir."}</p>
    </div>
    <p class="gpu-safety-note"><strong>Güvenlik sınırları:</strong> 960 × 540 çözünürlük, en fazla ${GPU_TEST_MAX_FPS} FPS ve 30 saniye. GPU sıcaklığı ${GPU_TEST_MAX_TEMPERATURE_C} °C'ye ulaşırsa test durur (sensör desteği varsa). Hız aşırtma, voltaj, fan veya güç ayarı değiştirilmez. Sensör yoksa sıcaklığı kendin takip et ve gerekirse testi durdur.</p>
  </article>`;
}
function renderActivityProcesses() {
  const container = document.querySelector("#activity-processes");
  if (!container || !activitySnapshot) return;
  const query = activitySearch.trim().toLocaleLowerCase();
  const filtered = (activitySnapshot.processes || [])
    .filter((process) =>
      !query ||
      process.name.toLocaleLowerCase().includes(query) ||
      String(process.pid).includes(query)
    )
    .slice()
    .sort((left, right) => {
      const metric = activitySort === "memory" ? "memoryBytes" : "cpuPercent";
      return (right[metric] ?? -1) - (left[metric] ?? -1) ||
        left.name.localeCompare(right.name);
    })
    .slice(0, 25);
  const processError = activitySnapshot.errors?.processes;
  if (processError) {
    container.innerHTML = `<p class="activity-error">Süreç listesi alınamadı: ${escapeHtml(processError)}</p>`;
    return;
  }
  if (!filtered.length) {
    container.innerHTML = `<p class="empty">${query ? "Aramayla eşleşen süreç yok." : "Süreç bilgisi sunulmadı."}</p>`;
    return;
  }
  container.innerHTML = `<div class="process-table-wrap"><table class="process-table">
    <thead><tr><th>Süreç</th><th>PID</th><th>Rol</th><th>CPU</th><th>Bellek</th><th>Durum</th><th>İşlem</th></tr></thead>
    <tbody>${filtered.map((process) => `<tr>
      <td title="${text(process.name)}">${text(process.name)}</td>
      <td>${process.pid}</td>
      <td>${process.isSameExecutableChild ? `Yardımcı · ${process.parentPid}` : "Ana/bağımsız"}</td>
      <td>${Number.isFinite(process.cpuPercent) ? `%${process.cpuPercent.toFixed(1)}` : unavailable}</td>
      <td>${storageBytes(process.memoryBytes)}</td>
      <td>${process.state === "unknown" ? "Bilinmiyor" : text(process.state)}</td>
      <td>${activitySnapshot.canTerminateProcesses
        ? process.canTerminate
          ? `<button class="process-end-button" data-terminate-process data-pid="${process.pid}" data-process-name="${escapeHtml(process.name)}" type="button" aria-label="${escapeHtml(`PID ${process.pid} görevini sonlandır`)}" ${activityLoading || activityTerminationInProgress ? "disabled" : ""}>Görevi sonlandır</button>`
          : `<span class="process-protected">Korunuyor</span>`
        : `<span class="process-protected">Windows gerekli</span>`}</td>
    </tr>`).join("")}</tbody>
  </table></div><p class="activity-footnote">Zorla sonlandırma kaydedilmemiş verileri kaybettirebilir. PCSecure ve kritik Windows süreçleri korunur; yalnızca seçilen PID sonlandırılır. Yardımcı süreç sonlandırılırsa ana uygulama açık kalabilir.</p>`;
}

function renderActivityActionStatus() {
  const container = document.querySelector("#activity-action-status");
  if (!container) return;
  container.innerHTML = activityActionStatus
    ? `<p class="activity-action-status ${activityActionStatus.kind}" role="status">${escapeHtml(activityActionStatus.message)}</p>`
    : "";
}

function cpuTemperatureNote(status, hasTemperature) {
  if (hasTemperature) {
    return "CPU sıcaklıkları donanım sensörlerinden okunur. GPU sıcaklığı Ekran kartı sekmesinde gösterilir.";
  }
  if (status === "needs-admin") {
    return "CPU sıcaklığı için PCSecure'ün yönetici olarak çalışması gerekir. Uygulamayı sağ tıklayıp “Yönetici olarak çalıştır” ile aç.";
  }
  if (status === "needs-pawnio") {
    return "CPU sıcaklığını okumak için PawnIO sürücüsü gerekir (HWiNFO benzeri donanım erişimi). PawnIO'yu resmi kaynaktan (pawnio.eu) kur, ardından ölçümleri yenile. PCSecure sürücü yüklemez.";
  }
  return "Bu işlemci için sıcaklık sensörü okunamadı. GPU sıcaklığı Ekran kartı sekmesinde gösterilir.";
}

function cpuThermalView(snapshot) {
  const temperature = snapshot.temperature;
  const hasTemperature = Number.isFinite(temperature.mainCelsius) || temperature.coreCelsius.length > 0;
  const noSensorText = snapshot.errors?.temperature ? unavailable : "Sensör yok";
  return {
    mainText: Number.isFinite(temperature.mainCelsius)
      ? `${temperature.mainCelsius.toFixed(1)} °C`
      : noSensorText,
    maxCoreText: temperature.coreCelsius.length
      ? `${Math.max(...temperature.coreCelsius).toFixed(1)} °C`
      : noSensorText,
    coreCount: temperature.coreCelsius.length,
    note: snapshot.errors?.temperature
      ? `Sensör sorgusu başarısız: ${snapshot.errors.temperature}`
      : cpuTemperatureNote(temperature.status, hasTemperature)
  };
}

function renderThermalCardBody(view) {
  return `${rows([
    ["CPU paketi", view.mainText],
    ["En yüksek çekirdek", view.maxCoreText],
    ["Okunan çekirdek sensörü", view.coreCount]
  ])}
    <p class="activity-footnote">${escapeHtml(view.note)}</p>`;
}

function applyLiveCpuTemperature(temperature) {
  if (!temperature || !activitySnapshot || activeTab !== "activity") return;
  activitySnapshot.temperature = temperature;
  const view = cpuThermalView(activitySnapshot);
  const setText = (selector, value) => {
    const element = document.querySelector(selector);
    if (element) element.textContent = value;
  };
  setText("[data-cpu-temp-main]", view.mainText);
  setText("[data-cpu-temp-max]", view.maxCoreText);
  const card = document.querySelector("[data-thermal-card]");
  if (card) card.innerHTML = renderThermalCardBody(view);
}

function renderActivity() {
  if (activityLoading && !activitySnapshot) {
    return section("Süreçler ve ağ", `<div class="loading"><span class="spinner"></span> Yerel sistem ölçümleri alınıyor…</div>`);
  }
  if (activityError && !activitySnapshot) {
    return section("Süreçler ve ağ", `<div class="error">Sistem ölçümleri alınamadı: ${escapeHtml(activityError)}</div>
      <button class="bench-button" data-activity-refresh type="button">Yeniden dene</button>`);
  }
  if (!activitySnapshot) {
    return section("Süreçler ve ağ", `<div class="loading"><span class="spinner"></span> Ölçüm bekleniyor…</div>`);
  }

  const snapshot = activitySnapshot;
  const battery = snapshot.battery;
  const batteryHealth = battery.designedCapacity > 0 && battery.maxCapacity > 0
    ? `${Math.min(100, battery.maxCapacity / battery.designedCapacity * 100).toFixed(1)}%`
    : unavailable;
  const providerErrors = Object.entries(snapshot.errors || {})
    .map(([source, message]) => `${source}: ${message}`)
    .join(" · ");
  const thermalView = cpuThermalView(snapshot);
  const networkCards = snapshot.network.length
    ? snapshot.network.map((item) => `<article class="info-card activity-network-card">
        <div class="activity-card-heading"><div><p class="eyebrow">${item.isDefault ? "VARSAYILAN AĞ" : "AĞ BAĞDAŞTIRICISI"}</p><h3>${text(item.interfaceName)}</h3></div><span class="activity-state ${item.operstate === "up" ? "up" : ""}">${text(item.operstate)}</span></div>
        ${rows([
          ["Hız", item.speedMbps ? `${item.speedMbps} Mbps` : null],
          ["Alınan", formatRate(item.rxBytesPerSecond)],
          ["Gönderilen", formatRate(item.txBytesPerSecond)],
          ["Alınan hata / düşen paket", `${formatCounter(item.rxErrors)} / ${formatCounter(item.rxDropped)}`],
          ["Gönderilen hata / düşen paket", `${formatCounter(item.txErrors)} / ${formatCounter(item.txDropped)}`]
        ])}
      </article>`).join("")
    : `<article class="info-card"><p class="empty">${snapshot.errors?.network || "Etkin ağ bağdaştırıcısı bulunamadı."}</p></article>`;
  let batteryText = "Pil bulunamadı";
  if (snapshot.errors?.battery || battery.hasBattery) {
    batteryText = battery.hasBattery && Number.isFinite(battery.percent)
      ? `%${battery.percent.toFixed(0)}`
      : unavailable;
  }
  const refreshLabel = activityLoading ? "Ölçülüyor…" : "Ölçümleri yenile";
  const refreshError = activityError
    ? `<div class="error">Son yenileme başarısız: ${escapeHtml(activityError)} · Önceki ölçümler gösteriliyor.</div>`
    : "";

  return section("Süreçler ve ağ", `
    <div class="activity-toolbar">
      <p class="page-intro">Süreç, ağ, sıcaklık ve güç verileri yalnızca bu sayfa açıldığında veya elle yenilendiğinde okunur.</p>
      <div class="activity-toolbar-actions">
        <button class="bench-button" data-activity-export type="button" ${activityLoading || activityExporting ? "disabled" : ""}>${activityExporting ? "CSV hazırlanıyor…" : "Tanılama CSV'si"}</button>
        <button class="bench-button" data-activity-refresh type="button" ${activityLoading ? "disabled" : ""}>${refreshLabel}</button>
      </div>
    </div>
    ${refreshError}
    ${providerErrors ? `<div class="activity-error activity-source-errors">Bazı ölçümler alınamadı: ${escapeHtml(providerErrors)}</div>` : ""}
    <div class="activity-summary">
      <article class="info-card"><span>ÇALIŞAN SÜREÇ</span><strong>${snapshot.processCount ?? snapshot.processes.length}</strong></article>
      <article class="info-card"><span>CPU SICAKLIĞI</span><strong data-cpu-temp-main>${thermalView.mainText}</strong></article>
      <article class="info-card"><span>ÇEKİRDEKTE EN YÜKSEK</span><strong data-cpu-temp-max>${thermalView.maxCoreText}</strong></article>
      <article class="info-card"><span>SİSTEM AÇIK KALMA</span><strong>${formatUptime(snapshot.uptimeSeconds)}</strong></article>
    </div>
    <div class="grid activity-details">
      <article class="info-card">
        <h3>Pil ve güç</h3>
        ${rows([
          ["Pil seviyesi", batteryText],
          ["Pil sağlığı (tahmini)", batteryHealth],
          ["Şarj durumu", snapshot.errors?.battery ? unavailable : battery.hasBattery ? battery.isCharging ? "Şarj oluyor" : "Şarj olmuyor" : "Masaüstü / pil yok"],
          ["AC güç", snapshot.errors?.battery || battery.acConnected === null ? unavailable : battery.acConnected ? "Bağlı" : "Bağlı değil"],
          ["Şarj döngüsü", battery.cycleCount ?? null],
          ["Tahmini kalan süre", formatDuration(battery.timeRemaining)],
          ["Model", battery.model]
        ])}
      </article>
      <article class="info-card" data-thermal-card>
        <h3>Termal sensörler</h3>
        ${renderThermalCardBody(thermalView)}
      </article>
    </div>
    <h3 class="activity-section-title">Ağ trafiği</h3>
    ${snapshot.errors?.network
      ? `<div class="activity-error">Ağ sayaçları alınamadı: ${escapeHtml(snapshot.errors.network)}</div>`
      : `<div class="grid">${networkCards}</div>`}
    <h3 class="activity-section-title">Süreçler</h3>
    <article class="info-card process-card">
      <div class="process-toolbar">
        <label><span class="sr-only">Süreç ara</span><input id="process-search" type="search" placeholder="Süreç adı veya PID ara…" value="${escapeHtml(activitySearch)}"></label>
        <label class="process-sort-label">Sırala
          <select id="process-sort">
            <option value="cpu" ${activitySort === "cpu" ? "selected" : ""}>CPU kullanımı</option>
            <option value="memory" ${activitySort === "memory" ? "selected" : ""}>Bellek kullanımı</option>
          </select>
        </label>
      </div>
      <div id="activity-action-status"></div>
      <div id="activity-processes"></div>
    </article>
    <p class="activity-footnote">Ağ hızları iki yenileme arasındaki sayaç farkından hesaplanır; ilk ölçümde hız henüz gösterilmez. Görev sonlandırma yalnızca Windows'ta, açık onayla ve tek süreç için yapılır.</p>
  `);
}

function renderStorage() {
  if (storageLoading && !storageInfo) {
    return section("Depolama", `<div class="loading"><span class="spinner"></span> Disk bilgileri okunuyor…</div>`);
  }
  if (storageError && !storageInfo) {
    return section("Depolama", `<div class="error">Depolama bilgileri alınamadı: ${escapeHtml(storageError)}</div>
      <button class="bench-button" data-storage-refresh type="button">Yeniden dene</button>`);
  }
  if (!storageInfo) {
    return section("Depolama", `<div class="loading"><span class="spinner"></span> Disk bilgileri yükleniyor…</div>`);
  }

  const disks = storageInfo.disks || [];
  const volumes = storageInfo.volumes || [];
  const totalFreeBytes = volumes.reduce((sum, volume) => sum + (volume.freeBytes || 0), 0);
  const hasFreeSpace = volumes.some((volume) => Number.isFinite(volume.freeBytes));
  const diskCards = disks.length
    ? disks.map((disk, index) => `<article class="info-card storage-device">
        <div class="storage-device-heading"><span class="storage-icon" aria-hidden="true">▰</span>${manufacturerLogo(manufacturerBrand(disk.model, disk.model))}<div><p class="eyebrow">FİZİKSEL SÜRÜCÜ ${index + 1}</p><h3>${text(disk.model)}</h3></div></div>
        ${rows([
          ["Kapasite", storageBytes(disk.sizeBytes)],
          ["Tür", disk.mediaType],
          ["Bağlantı", disk.busType],
          ["Sağlık durumu", disk.healthStatus]
        ])}
      </article>`).join("")
    : `<article class="info-card"><p class="empty">Fiziksel disk bilgisi işletim sistemi tarafından sunulmadı.</p></article>`;
  const volumeCards = volumes.length
    ? volumes.map((volume) => {
      const size = Number.isFinite(volume.sizeBytes) ? volume.sizeBytes : null;
      const free = Number.isFinite(volume.freeBytes) ? volume.freeBytes : null;
      const used = size !== null && free !== null ? Math.max(0, size - free) : null;
      const percent = size > 0 && used !== null ? Math.min(100, used / size * 100) : null;
      const name = volume.label ? `${volume.deviceId} · ${volume.label}` : volume.deviceId;
      return `<article class="info-card storage-volume">
        <div class="storage-volume-heading"><div><p class="eyebrow">${volume.driveType === 2 ? "ÇIKARILABİLİR SÜRÜCÜ" : "SÜRÜCÜ BÖLÜMÜ"}</p><h3>${text(name)}</h3></div><strong>${percent === null ? unavailable : `%${percent.toFixed(1)} dolu`}</strong></div>
        <div class="meter-track large storage-meter"><span style="width:${percent ?? 0}%"></span></div>
        ${rows([
          ["Dosya sistemi", volume.fileSystem],
          ["Kullanılan alan", storageBytes(used)],
          ["Boş alan", storageBytes(free)],
          ["Toplam kapasite", storageBytes(size)]
        ])}
      </article>`;
    }).join("")
    : `<article class="info-card"><p class="empty">Kullanılabilir disk bölümü bulunamadı.</p></article>`;

  return section("Depolama", `
    <div class="storage-toolbar">
      <p class="page-intro">Diskler ve USB bellekler bu sekme açıkken yaklaşık 5 saniyede bir yenilenir.</p>
      <button class="bench-button" data-storage-refresh type="button">Yenile</button>
    </div>
    ${storageError ? `<div class="error" role="status">Depolama bilgileri yenilenemedi: ${escapeHtml(storageError)}. Son başarılı ölçüm gösteriliyor.</div>` : ""}
    <div class="storage-summary">
      <div><span>FİZİKSEL SÜRÜCÜ</span><strong>${disks.length}</strong></div>
      <div><span>BÖLÜM</span><strong>${volumes.length}</strong></div>
      <div><span>TOPLAM BOŞ ALAN</span><strong>${hasFreeSpace ? storageBytes(totalFreeBytes) : unavailable}</strong></div>
    </div>
    ${renderCleanup()}
    <h3 class="storage-section-title">Fiziksel sürücüler</h3>
    <div class="grid">${diskCards}</div>
    <h3 class="storage-section-title">Disk bölümleri</h3>
    <div class="grid">${volumeCards}</div>
    <p class="storage-footnote">Sağlık bilgisi işletim sistemi sağlayıcısının sunduğu temel durumdur; SMART tanılaması veya arıza garantisi değildir.</p>
  `);
}

function renderCleanup() {
  const results = cleanupPreview?.results || [];
  const canClean = results.some((result) => !result.error && result.count > 0);
  return `<article class="info-card cleanup-card">
    <h3>Gereksiz dosyaları temizle</h3>
    <p>Geçici klasörlerin yalnızca üst düzeyindeki 24 saatten eski dosyalar taranır; alt klasörler silinmez. Geri Dönüşüm Kutusu tamamen ve kalıcı olarak boşaltılır.</p>
    <div class="cleanup-options">
      ${Object.entries(cleanupLabels).map(([key, label]) => `<label><input type="checkbox" data-cleanup-category="${key}" ${cleanupSelected.includes(key) ? "checked" : ""} ${cleanupBusy ? "disabled" : ""}> ${label}</label>`).join("")}
    </div>
    <div class="cleanup-actions">
      <button class="bench-button" data-cleanup-scan type="button" ${cleanupBusy || !cleanupSelected.length ? "disabled" : ""}>${cleanupBusy ? "İşleniyor…" : "Dosyaları tara"}</button>
      <button class="bench-button primary" data-cleanup-run type="button" ${cleanupBusy || !canClean ? "disabled" : ""}>Seçilenleri temizle</button>
    </div>
    ${cleanupMessage ? `<p class="cleanup-message" role="status">${escapeHtml(cleanupMessage)}</p>` : ""}
    ${results.map((result) => `<div class="cleanup-result">
      <strong>${cleanupLabels[result.category]}</strong>
      ${result.error
        ? `<p class="cleanup-error">Taranamadı: ${escapeHtml(result.error)}</p>`
        : `<p>${result.count} öğe · ${storageBytes(result.bytes)}${result.skipped ? ` · ${result.skipped} öğe okunamadı` : ""}${result.truncated ? " · Liste eksik olabilir (en fazla 2000 öğe)" : ""}${result.note ? ` · ${escapeHtml(result.note)}` : ""}</p>
          ${result.category === "recycle_bin" ? "<p>Kutunun tamamı silinir; içerik taramadan sonra değişebilir.</p>" : ""}
          ${result.files.length ? `<details><summary>Dosya listesini göster</summary><ul>${result.files.map((file) => `<li>${escapeHtml(file.name)} · ${storageBytes(file.size)}</li>`).join("")}</ul></details>` : ""}`}
    </div>`).join("")}
  </article>`;
}

async function scanCleanup() {
  if (cleanupBusy || !cleanupSelected.length) return;
  cleanupBusy = true;
  cleanupPreview = undefined;
  cleanupMessage = "";
  if (activeTab === "storage") render();
  try {
    cleanupPreview = await window.pcsecure.scanCleanup(cleanupSelected);
  } catch (error) {
    cleanupMessage = `Tarama başarısız: ${error.message}`;
  } finally {
    cleanupBusy = false;
    if (activeTab === "storage") render();
  }
}

async function runCleanup() {
  if (cleanupBusy || !cleanupPreview) return;
  cleanupBusy = true;
  if (activeTab === "storage") render();
  try {
    const outcome = await window.pcsecure.runCleanup(cleanupPreview.id);
    cleanupPreview = undefined;
    cleanupMessage = outcome.canceled ? "Temizlik iptal edildi." : outcome.results.map((result) =>
      result.error ? `${cleanupLabels[result.category]}: ${result.error}` :
      result.emptied ? `${cleanupLabels[result.category]} boşaltıldı.` :
      `${cleanupLabels[result.category]}: ${result.deleted} dosya silindi (${storageBytes(result.bytes)}), ${result.skipped} dosya atlandı.`
    ).join(" ");
    if (!outcome.canceled) void loadStorage(true);
  } catch (error) {
    cleanupPreview = undefined;
    cleanupMessage = `Temizlik başarısız: ${error.message}`;
  } finally {
    cleanupBusy = false;
    if (activeTab === "storage") render();
  }
}

function renderBench() {
  return section("İşlemci performans testi", `
    <p class="page-intro">Kısa bir asal sayı hesaplama testi. Puanlar en sağlıklı şekilde aynı bilgisayarda karşılaştırılır.</p>
    <div class="bench-actions">
      <button class="bench-button primary" data-bench="single" type="button">Tek çekirdek testi</button>
      <button class="bench-button" data-bench="multi" type="button">Çok çekirdek testi</button>
    </div>
    <div id="bench-result"></div>
    <div id="benchmark-history">${renderBenchmarkHistory()}</div>
  `);
}

function renderBenchmarkHistory() {
  if (benchmarkHistoryLoading) {
    return `<article class="info-card bench-history"><div class="loading"><span class="spinner"></span> Test geçmişi yükleniyor…</div></article>`;
  }
  if (benchmarkHistoryError) {
    return `<article class="info-card bench-history"><div class="history-header"><h3>Test geçmişi</h3><button class="text-button" data-clear-history type="button">Geçmişi sıfırla</button></div><p class="history-error">${escapeHtml(benchmarkHistoryError)}</p></article>`;
  }
  if (!benchmarkHistory.length) {
    return `<article class="info-card bench-history"><div class="history-header"><h3>Benchmark geçmişi</h3><span>Son 20 test saklanır</span></div><p class="history-empty">Henüz test sonucu yok. İlk testi çalıştırdığında sonuçların burada karşılaştırılabilir.</p></article>`;
  }

  const best = (mode) => benchmarkHistory
    .filter((entry) => entry.mode === mode)
    .reduce((highest, entry) => Math.max(highest, entry.score), 0);
  const entries = benchmarkHistory.slice().reverse();

  return `<article class="info-card bench-history">
    <div class="history-header"><div><h3>Benchmark geçmişi</h3><span>Son ${benchmarkHistory.length} test · Bu bilgisayarda saklanır</span></div><div class="history-actions"><button class="text-button" data-export-history type="button">CSV aktar</button><button class="text-button" data-clear-history type="button">Temizle</button></div></div>
    <div class="history-best">
      <div><span>EN İYİ TEK ÇEKİRDEK</span><strong>${best("single") ? best("single").toLocaleString() : "—"}</strong></div>
      <div><span>EN İYİ ÇOK ÇEKİRDEK</span><strong>${best("multi") ? best("multi").toLocaleString() : "—"}</strong></div>
    </div>
    <div class="history-list">${entries.map((entry) => `<div class="history-item">
      <span class="history-mode ${entry.mode}">${entry.mode === "single" ? "TEK ÇEKİRDEK" : "ÇOK ÇEKİRDEK"}</span>
      <span class="history-date">${new Date(entry.recordedAt).toLocaleString("tr-TR")}</span>
      <span class="history-workers">${entry.workers} iş parçacığı</span>
      <strong>${entry.score.toLocaleString()} <small>işlem/sn</small></strong>
    </div>`).join("")}</div>
  </article>`;
}

function renderAbout(about) {
  return section("Hakkında", `<div class="grid">
    ${card("Uygulama", [
      ["Ad", "PCSecure Donanım İzleyicisi"],
      ["Sürüm", about.appVersion]
    ])}
    ${card("Sistem", [
      ["İşletim sistemi", about.operatingSystem],
      ["Mimari", about.architecture],
      ["Çalışma zamanı", `Node.js ${about.nodeVersion}`]
    ])}
  </div>`);
}

function formatPercent(value) {
  return value === null || value === undefined ? "Ölçülüyor…" : `%${value.toFixed(1)}`;
}

function renderChart(values, color, label) {
  const width = 620;
  const height = 112;
  const usableHeight = height - 12;
  let drawing = false;
  const path = values.map((value, index) => {
    if (value === null || value === undefined) {
      drawing = false;
      return "";
    }
    const x = values.length < 2 ? width : index / (values.length - 1) * width;
    const y = height - 6 - value / 100 * usableHeight;
    const segment = `${drawing ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    drawing = true;
    return segment;
  }).filter(Boolean).join(" ");

  return `<svg class="history-chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${label}">
    <path d="M0 6H${width}M0 ${height / 2}H${width}M0 ${height - 6}H${width}" class="chart-grid"/>
    ${path ? `<path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>` : ""}
  </svg>`;
}

function monitorSummary(metric) {
  const values = monitorState.samples
    .map((sample) => sample[metric])
    .filter(Number.isFinite);
  if (!values.length) return null;
  return {
    minimum: Math.min(...values),
    maximum: Math.max(...values),
    average: values.reduce((sum, value) => sum + value, 0) / values.length
  };
}

function renderMonitorStats(metric) {
  const summary = monitorSummary(metric);
  return `<div class="monitor-stats">
    ${[
      ["EN DÜŞÜK", summary?.minimum],
      ["ORTALAMA", summary?.average],
      ["EN YÜKSEK", summary?.maximum]
    ].map(([label, value]) => `<div><span>${label}</span><strong>${formatPercent(value ?? null)}</strong></div>`).join("")}
  </div>`;
}

function renderMonitorSettings() {
  const disabled = monitorSettingsLoading || monitorSettingsSaving;
  const alertStatus = monitorSettings.cpuAlertsEnabled && monitorSettings.memoryAlertsEnabled
    ? "CPU + RAM"
    : monitorSettings.cpuAlertsEnabled
      ? "CPU"
      : monitorSettings.memoryAlertsEnabled
        ? "RAM"
        : "Kapalı";
  return `<details class="monitor-settings" ${monitorSettingsExpanded ? "open" : ""}>
    <summary>Uyarı tercihleri <span>${alertStatus}</span></summary>
    <form id="monitor-settings-form">
      <div class="monitor-alert-options">
        <label class="monitor-alert-toggle"><input name="cpuAlertsEnabled" type="checkbox" ${monitorSettings.cpuAlertsEnabled ? "checked" : ""} ${disabled ? "disabled" : ""}> CPU uyarıları</label>
        <label class="monitor-alert-toggle"><input name="memoryAlertsEnabled" type="checkbox" ${monitorSettings.memoryAlertsEnabled ? "checked" : ""} ${disabled ? "disabled" : ""}> RAM uyarıları</label>
      </div>
      <label>CPU eşiği
        <input name="cpuThresholdPercent" type="number" min="50" max="99" step="1" value="${monitorSettings.cpuThresholdPercent}" ${disabled ? "disabled" : ""}>
      </label>
      <label>RAM eşiği
        <input name="memoryThresholdPercent" type="number" min="50" max="99" step="1" value="${monitorSettings.memoryThresholdPercent}" ${disabled ? "disabled" : ""}>
      </label>
      ${monitorSettingsError ? `<p class="activity-error" role="status">${escapeHtml(monitorSettingsError)}</p>` : ""}
      <button class="bench-button primary" type="submit" ${disabled ? "disabled" : ""}>${monitorSettingsSaving ? "Kaydediliyor…" : "Tercihleri kaydet"}</button>
    </form>
    <p class="activity-footnote">Uyarılar yalnızca canlı izleme açıkken kontrol edilir; eşik aşıldığında bir kez bildirim gönderilir ve yeniden kurulması için değer eşikten 5 puan düşmelidir.</p>
  </details>`;
}

function renderLiveMonitor() {
  const latest = monitorState.latest;
  const cpu = latest?.cpuUsagePercent ?? null;
  const memory = latest?.memory;
  const memoryPercent = memory?.usagePercent ?? null;
  const cpuHistory = monitorState.samples.map((sample) => sample.cpu);
  const memoryHistory = monitorState.samples.map((sample) => sample.memory);
  const cores = latest?.cores || [];
  const liveTemperature = latest?.cpuTemperature;
  const temperatureText = Number.isFinite(liveTemperature?.mainCelsius)
    ? `${liveTemperature.mainCelsius.toFixed(1)} °C`
    : liveTemperature ? "Sensör yok" : "Okunuyor…";
  const error = monitorState.error
    ? `<div class="error">Canlı sistem bilgisi alınamadı: ${escapeHtml(monitorState.error)}</div>`
    : "";
  const alert = monitorState.lastAlert
    ? `<div class="monitor-alert-message" role="status">${escapeHtml(monitorState.lastAlert)}</div>`
    : "";
  const perCore = cores.length
    ? `<article class="info-card core-card">
        <div class="card-title-row"><h3>Çekirdek başına yük</h3><span>${cores.length} mantıksal işlemci</span></div>
        <div class="core-grid">${cores.map((core) => `<div class="core-item">
          <div class="core-label"><span>CPU ${String(core.id).padStart(2, "0")}</span><strong>${formatPercent(core.usagePercent)}</strong></div>
          <div class="meter-track"><span style="width:${core.usagePercent ?? 0}%"></span></div>
        </div>`).join("")}</div>
      </article>`
    : `<article class="info-card core-card"><h3>Çekirdek başına yük</h3><p class="empty">Ölçüm için ilk örnek bekleniyor.</p></article>`;

  return section("Canlı sistem izleme", `
    <div class="monitor-toolbar">
      <p class="page-intro">İşlemci ve bellek kullanımını izle; örnekleri dışa aktar ve eşik uyarılarını ayarla.</p>
      <span class="monitor-live"><span class="live-dot"></span>${monitorPaused ? "DURAKLATILDI" : monitorRequestPending ? "GÜNCELLENİYOR" : `CANLI · ${(monitorSettings.intervalMs / 1000).toLocaleString("tr-TR")} SN`}</span>
    </div>
    ${error}
    ${alert}
    <div class="monitor-actions">
      <label>Örnek aralığı
        <select id="monitor-interval" ${monitorSettingsLoading || monitorSettingsSaving ? "disabled" : ""}>
          <option value="1200" ${monitorSettings.intervalMs === 1200 ? "selected" : ""}>1,2 saniye</option>
          <option value="2000" ${monitorSettings.intervalMs === 2000 ? "selected" : ""}>2 saniye</option>
          <option value="5000" ${monitorSettings.intervalMs === 5000 ? "selected" : ""}>5 saniye</option>
        </select>
      </label>
      <button class="bench-button" data-monitor-pause type="button">${monitorPaused ? "Devam et" : "Duraklat"}</button>
      <button class="bench-button" data-monitor-clear type="button" ${monitorState.samples.length ? "" : "disabled"}>Geçmişi temizle</button>
      <button class="bench-button" data-monitor-export type="button" ${monitorState.samples.length ? "" : "disabled"}>CSV dışa aktar</button>
    </div>
    <div class="monitor-grid">
      <article class="info-card monitor-card cpu-monitor">
        <div class="card-title-row"><h3>İşlemci kullanımı</h3><span>TOPLAM</span></div>
        <div class="metric-reading"><strong>${formatPercent(cpu)}</strong><span>${cores.length ? `${cores.length} mantıksal işlemci` : "Sistem işlemcisi"}</span></div>
        <div class="meter-track large"><span style="width:${cpu ?? 0}%"></span></div>
        <div class="monitor-temperature"><span>CPU SICAKLIĞI</span><strong>${temperatureText}</strong></div>
        <div class="chart-wrap">${renderChart(cpuHistory, "#b7ee69", "Son işlemci kullanım değerleri")}</div>
        <div class="chart-caption"><span>GEÇMİŞ</span><span>${monitorState.samples.length} örnek · yaklaşık ${Math.round(monitorState.samples.length * monitorSettings.intervalMs / 1000)} sn</span></div>
        ${renderMonitorStats("cpu")}
      </article>
      <article class="info-card monitor-card memory-monitor">
        <div class="card-title-row"><h3>Bellek kullanımı</h3><span>RAM</span></div>
        <div class="metric-reading"><strong>${formatPercent(memoryPercent)}</strong><span>${memory ? `${(memory.usedBytes / 1024 ** 3).toFixed(1)} / ${(memory.totalBytes / 1024 ** 3).toFixed(1)} GB kullanılıyor` : "Bellek ölçülüyor…"}</span></div>
        <div class="meter-track large memory-meter"><span style="width:${memoryPercent ?? 0}%"></span></div>
        <div class="chart-wrap">${renderChart(memoryHistory, "#71b9ff", "Son bellek kullanım değerleri")}</div>
        <div class="chart-caption"><span>KULLANILABİLİR</span><span>${memory ? `${(memory.freeBytes / 1024 ** 3).toFixed(1)} GB` : "Ölçülüyor…"}</span></div>
        ${renderMonitorStats("memory")}
      </article>
    </div>
    ${perCore}
    ${renderMonitorSettings()}
    <p class="monitor-footnote">CPU kullanımı işletim sistemi sayaçlarından hesaplanır. İzleme yalnızca bu sekme açıkken çalışır. Ayarlar bu bilgisayarda saklanır.</p>
  `);
}

function render() {
  if (!hardware) return;
  const pages = {
    cpu: () => renderCpu(hardware.cpu),
    mainboard: () => renderMainboard(hardware.mainboard),
    memory: () => renderMemory(hardware.memory),
    graphics: () => renderGraphics(hardware.graphics),
    storage: renderStorage,
    activity: renderActivity,
    bench: renderBench,
    live: renderLiveMonitor,
    about: () => renderAbout(hardware.about)
  };

  if (!hardware[activeTab] && activeTab !== "bench" && activeTab !== "live" &&
      activeTab !== "storage" && activeTab !== "activity") {
    content.innerHTML = `<div class="loading"><span class="spinner"></span> Donanım bilgileri yükleniyor…</div>`;
    return;
  }

  content.innerHTML = pages[activeTab]();
  content.querySelectorAll(".official-manufacturer-logo").forEach((image) => {
    image.addEventListener("error", () => {
      image.hidden = true;
      image.nextElementSibling.hidden = false;
    }, { once: true });
  });
  content.querySelectorAll("[data-bench]").forEach((button) => {
    button.addEventListener("click", () => runBenchmark(button));
  });
  if (activeTab === "memory") bindRamGuardForm();
  if (activeTab === "bench") {
    bindBenchmarkHistoryClear();
    if (!benchmarkHistoryLoaded && !benchmarkHistoryLoading) {
      void loadBenchmarkHistory();
    }
  }
  if (activeTab === "graphics" && !graphicsDetailsLoaded && !graphicsDetailsLoading && !graphicsDetailsError) {
    void loadGraphicsDetails();
  }
  if (activeTab === "graphics") {
    content.querySelector("[data-gpu-telemetry-refresh]")?.addEventListener("click", () => {
      void loadGraphicsTelemetry(true);
    });
    content.querySelector("#gpu-test-duration")?.addEventListener("change", (event) => {
      gpuTestDurationSeconds = Number(event.currentTarget.value);
    });
    content.querySelector("[data-gpu-test-start]")?.addEventListener("click", () => {
      void startGpuTest();
    });
    content.querySelector("[data-gpu-test-stop]")?.addEventListener("click", () => {
      stopGpuTest("Test kullanıcı tarafından durduruldu.");
    });
    if (!graphicsTelemetryLoaded && !graphicsTelemetryLoading && !graphicsTelemetryError) {
      void loadGraphicsTelemetry();
    }
  }
  if (activeTab === "storage") {
    content.querySelector("[data-storage-refresh]")?.addEventListener("click", () => {
      void loadStorage(true);
    });
    content.querySelectorAll("[data-cleanup-category]").forEach((input) => {
      input.addEventListener("change", () => {
        cleanupSelected = [...content.querySelectorAll("[data-cleanup-category]:checked")].map((item) => item.dataset.cleanupCategory);
        cleanupPreview = undefined;
        cleanupMessage = "";
        render();
      });
    });
    content.querySelector("[data-cleanup-scan]")?.addEventListener("click", () => void scanCleanup());
    content.querySelector("[data-cleanup-run]")?.addEventListener("click", () => void runCleanup());
    if (!storageLoaded && !storageLoading) void loadStorage();
  }
  if (activeTab === "activity") {
    content.querySelector("[data-activity-refresh]")?.addEventListener("click", () => {
      void loadActivity();
    });
    content.querySelector("[data-activity-export]")?.addEventListener("click", (event) => {
      void exportActivitySnapshot(event.currentTarget);
    });
    const search = content.querySelector("#process-search");
    search?.addEventListener("input", () => {
      activitySearch = search.value;
      renderActivityProcesses();
    });
    content.querySelector("#process-sort")?.addEventListener("change", (event) => {
      activitySort = event.currentTarget.value;
      renderActivityProcesses();
    });
    renderActivityProcesses();
    renderActivityActionStatus();
    content.querySelector("#activity-processes")?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-terminate-process]");
      if (button) void terminateActivityProcess(button);
    });
    if (!activityLoaded && !activityLoading) void loadActivity();
  }
  if (activeTab === "live") bindLiveMonitorControls();
}

async function exportActivitySnapshot(button) {
  button.disabled = true;
  button.textContent = "CSV hazırlanıyor…";
  activityExporting = true;
  try {
    const outcome = await window.pcsecure.exportActivityCsv(activitySnapshot);
    if (outcome.canceled) return;
    activityActionStatus = {
      kind: "success",
      message: `Tanılama CSV'si kaydedildi · ${outcome.fileName}`
    };
  } catch (error) {
    activityActionStatus = {
      kind: "error",
      message: `Tanılama CSV'si dışa aktarılamadı: ${error.message}`
    };
  } finally {
    activityExporting = false;
    button.disabled = false;
    button.textContent = "Tanılama CSV'si";
    renderActivityActionStatus();
  }
}

async function terminateActivityProcess(button) {
  const pid = Number(button.dataset.pid);
  const name = button.dataset.processName;
  const targetProcess = activitySnapshot?.processes.find((process) => process.pid === pid);
  const helperNotice = targetProcess?.isSameExecutableChild
    ? "Bu, uygulamanın yardımcı sürecidir; ana süreç ve uygulama penceresi açık kalabilir. "
    : "";
  const confirmed = window.confirm(
    `${helperNotice}"${name}" (PID ${pid}) süreci zorla sonlandırılacak. Kaydedilmemiş veriler kaybolabilir. ` +
    "Yalnızca bu süreç hedeflenir; alt süreçler sonlandırılmaz. Devam edilsin mi?"
  );
  if (!confirmed) return;

  activityActionStatus = { kind: "pending", message: `${name} (PID ${pid}) doğrulanıyor…` };
  activityTerminationInProgress = true;
  renderActivityProcesses();
  renderActivityActionStatus();
  try {
    const result = await window.pcsecure.terminateActivityProcess({ pid, name });
    await loadActivity();
    const remainingInstances = (activitySnapshot?.processes || [])
      .filter((process) =>
        process.pid !== result.pid &&
        process.name.toLocaleLowerCase() === result.name.toLocaleLowerCase()
      );
    activityActionStatus = {
      kind: "success",
      message: remainingInstances.length
        ? `${result.name} (PID ${result.pid}) sonlandırıldı; aynı adlı ${remainingInstances.length} başka süreç hâlâ çalışıyor. Uygulama açık kalabilir veya yeniden başlayabilir.`
        : `${result.name} (PID ${result.pid}) sonlandırıldı.`
    };
  } catch (error) {
    activityActionStatus = {
      kind: "error",
      message: `Görev sonlandırılamadı: ${error.message}`
    };
  } finally {
    activityTerminationInProgress = false;
    renderActivityActionStatus();
    if (activeTab === "activity") renderActivityProcesses();
  }
}

async function loadStorage(refresh = false) {
  if (storageLoading) return;
  storageLoading = true;
  if (!storageInfo && activeTab === "storage") render();
  let changed = false;
  try {
    const snapshot = await window.pcsecure.getStorage(refresh);
    changed = JSON.stringify(storageInfo) !== JSON.stringify(snapshot) || Boolean(storageError);
    storageInfo = snapshot;
    storageError = "";
    storageLoaded = true;
  } catch (error) {
    changed = storageError !== error.message || !storageLoaded;
    storageError = error.message;
    storageLoaded = true;
  } finally {
    storageLoading = false;
    if (changed && activeTab === "storage") render();
  }
}

function syncStoragePolling() {
  if (activeTab === "storage" && !document.hidden) {
    if (!storageTimer) {
      if (storageLoaded) void loadStorage(true);
      storageTimer = setInterval(() => void loadStorage(true), STORAGE_POLL_MS);
    }
  } else if (storageTimer) {
    clearInterval(storageTimer);
    storageTimer = undefined;
  }
}

async function loadActivity() {
  if (activityLoading) return;
  activityLoading = true;
  activityError = "";
  if (activeTab === "activity") render();
  try {
    activitySnapshot = await window.pcsecure.getActivitySnapshot();
    activityLoaded = true;
  } catch (error) {
    activityError = error.message;
    activityLoaded = true;
  } finally {
    activityLoading = false;
    if (activeTab === "activity") render();
    syncTemperaturePolling();
  }
}

const TEMPERATURE_POLL_MS = 1500;
let temperatureTimer;
let temperaturePollPending = false;

async function pollCpuTemperature() {
  if (temperaturePollPending) return;
  temperaturePollPending = true;
  try {
    applyLiveCpuTemperature(await window.pcsecure.getCpuTemperature());
  } catch {
    // The next poll retries; the last shown value stays on screen.
  } finally {
    temperaturePollPending = false;
  }
}

function syncTemperaturePolling() {
  const shouldPoll = activeTab === "activity" && !document.hidden && Boolean(activitySnapshot);
  if (shouldPoll && !temperatureTimer) {
    void pollCpuTemperature();
    temperatureTimer = setInterval(pollCpuTemperature, TEMPERATURE_POLL_MS);
  } else if (!shouldPoll && temperatureTimer) {
    clearInterval(temperatureTimer);
    temperatureTimer = undefined;
  }
}

function updateBenchmarkHistory() {
  const container = document.querySelector("#benchmark-history");
  if (!container) return;
  container.innerHTML = renderBenchmarkHistory();
  bindBenchmarkHistoryClear();
}

function bindBenchmarkHistoryClear() {
  document.querySelector("[data-clear-history]")?.addEventListener("click", () => {
    void clearBenchmarkHistory();
  });
  document.querySelector("[data-export-history]")?.addEventListener("click", (event) => {
    void exportBenchmarkHistory(event.currentTarget);
  });
}

async function exportBenchmarkHistory(button) {
  button.disabled = true;
  try {
    const outcome = await window.pcsecure.exportBenchmarkCsv();
    if (!outcome.canceled) updated.textContent = `CSV KAYDEDİLDİ · ${outcome.fileName}`;
  } catch (error) {
    benchmarkHistoryError = `Test geçmişi dışa aktarılamadı: ${error.message}`;
    updateBenchmarkHistory();
  } finally {
    button.disabled = false;
  }
}

async function loadBenchmarkHistory() {
  benchmarkHistoryLoading = true;
  updateBenchmarkHistory();
  try {
    benchmarkHistory = await window.pcsecure.getBenchmarkHistory();
    benchmarkHistoryError = "";
  } catch (error) {
    benchmarkHistoryError = `Test geçmişi yüklenemedi: ${error.message}`;
  } finally {
    benchmarkHistoryLoaded = true;
    benchmarkHistoryLoading = false;
    updateBenchmarkHistory();
  }
}

async function clearBenchmarkHistory() {
  if (!window.confirm("Saklanan benchmark geçmişi silinsin mi?")) return;
  try {
    await window.pcsecure.clearBenchmarkHistory();
    benchmarkHistory = [];
    benchmarkHistoryError = "";
  } catch (error) {
    benchmarkHistoryError = `Test geçmişi temizlenemedi: ${error.message}`;
  }
  updateBenchmarkHistory();
}

function bindRamGuardForm() {
  const form = document.querySelector("#ram-guard-form");
  if (!form) return;

  const threshold = form.elements.threshold;
  const output = form.querySelector("#ram-threshold-value");
  threshold.addEventListener("input", () => {
    output.value = `${threshold.value}%`;
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void saveRamGuardForm(form);
  });
}

async function loadRamGuardSettings() {
  try {
    const settings = await window.pcsecure.getRamGuardSettings();
    ramGuardSettings = {
      thresholdPercent: settings.thresholdPercent,
      enabled: settings.enabled,
      supported: settings.supported
    };
    ramGuardStatus = settings.status;
    ramGuardSettingsError = "";
  } catch (error) {
    ramGuardSettingsError = `RAM koruyucu ayarları yüklenemedi: ${error.message}`;
  } finally {
    ramGuardSettingsLoading = false;
    if (activeTab === "memory" && hardware?.memory) render();
  }
}

async function saveRamGuardForm(form) {
  const candidate = {
    thresholdPercent: Number(form.elements.threshold.value),
    enabled: form.elements.enabled.checked
  };
  ramGuardSettings = { ...ramGuardSettings, ...candidate };
  ramGuardSettingsError = "";
  ramGuardSaving = true;
  render();

  try {
    const saved = await window.pcsecure.saveRamGuardSettings(candidate);
    ramGuardSettings = saved;
    ramGuardSettingsError = "";
  } catch (error) {
    ramGuardSettingsError = `Ayarlar kaydedilemedi: ${error.message}`;
  } finally {
    ramGuardSaving = false;
    if (activeTab === "memory" && hardware?.memory) render();
  }
}

async function loadGraphicsDetails() {
  graphicsDetailsLoading = true;
  render();
  try {
    const details = await window.pcsecure.getGraphicsDetails();
    hardware.graphics = hardware.graphics.map((gpu, index) => {
      const match = details.find((item) =>
        item.name && item.name.toLowerCase() === gpu.name?.toLowerCase()
      ) || details[index];
      return {
        ...gpu,
        vendor: gpu.vendor || match?.vendor,
        vramMB: match?.vramMB || gpu.vramMB,
        driverVersion: match?.driverVersion || gpu.driverVersion
      };
    });
    graphicsDetailsLoaded = true;
  } catch (error) {
    graphicsDetailsError = error.message;
  } finally {
    graphicsDetailsLoading = false;
    if (activeTab === "graphics") render();
  }
}

async function loadGraphicsTelemetry(refresh = false) {
  graphicsTelemetryLoading = true;
  graphicsTelemetryError = "";
  if (activeTab === "graphics" && !gpuTestStarting && !activeGpuTest) render();
  try {
    graphicsTelemetry = await window.pcsecure.getGraphicsTelemetry();
    graphicsTelemetryLoaded = true;
  } catch (error) {
    graphicsTelemetryError = error.message;
    graphicsTelemetryLoaded = false;
  } finally {
    graphicsTelemetryLoading = false;
    if (activeTab === "graphics" && !gpuTestStarting && !activeGpuTest) render();
  }
}

function getHottestGpuTemperature(telemetry) {
  const temperatures = telemetry
    .map((gpu) => gpu.temperatureC)
    .filter(Number.isFinite);
  return temperatures.length ? Math.max(...temperatures) : null;
}

function updateGpuTestUi(message, kind, progress, renderer = gpuTestStatus.renderer) {
  gpuTestStatus = { ...gpuTestStatus, message, kind, progress, renderer };
  const status = document.querySelector("#gpu-test-status");
  if (status) {
    status.textContent = message;
    status.className = `gpu-test-status ${kind}`;
  }
  const progressBar = document.querySelector(".gpu-test-progress");
  if (progressBar) {
    progressBar.setAttribute("aria-valuenow", String(progress));
    const fill = progressBar.querySelector("span");
    if (fill) fill.style.width = `${progress}%`;
  }
  const rendererLabel = document.querySelector("#gpu-test-renderer");
  if (rendererLabel) {
    rendererLabel.textContent = renderer
      ? `WebGL aygıtı: ${renderer}`
      : "WebGL aygıtı test başladığında belirlenir.";
  }
  const overlay = document.querySelector(".gpu-test-overlay");
  overlay?.classList.toggle("hidden", gpuTestStarting || Boolean(activeGpuTest));
  const startButton = document.querySelector("[data-gpu-test-start]");
  const stopButton = document.querySelector("[data-gpu-test-stop]");
  const durationSelect = document.querySelector("#gpu-test-duration");
  const busy = gpuTestStarting || Boolean(activeGpuTest);
  if (startButton) startButton.disabled = busy;
  if (stopButton) stopButton.disabled = !busy;
  if (durationSelect) durationSelect.disabled = busy;
  updateGpuTestMetrics();
}

function startGpuRenderTest(canvas, durationSeconds) {
  const { promise, session } = window.pcsecureGpuScene.startGpuRenderTest(
    canvas,
    durationSeconds,
    GPU_TEST_MAX_FPS,
    GPU_TEST_MAX_TEMPERATURE_C,
    (fps, telemetry) => {
      if (Number.isFinite(fps)) gpuTestStatus = { ...gpuTestStatus, fps };
      if (Array.isArray(telemetry)) {
        graphicsTelemetry = telemetry;
        graphicsTelemetryLoaded = true;
      }
      updateGpuTestMetrics();
    }
  );
  activeGpuTest = session;
  return promise.finally(() => {
    if (activeGpuTest === session) activeGpuTest = undefined;
  });
}

function stopGpuTest(message) {
  if (gpuTestStarting) {
    gpuTestCancellationMessage = message;
    updateGpuTestUi(message, "stopped", 0);
    return;
  }
  activeGpuTest?.stop(message);
}

async function startGpuTest() {
  if (gpuTestStarting || activeGpuTest) return;
  const canvas = document.querySelector("#gpu-test-canvas");
  const duration = Number(document.querySelector("#gpu-test-duration")?.value);
  if (!canvas || !GPU_TEST_DURATIONS.includes(duration)) {
    updateGpuTestUi("Test başlatılamadı: test süresi veya görüntü alanı geçersiz.", "error", 0);
    return;
  }

  gpuTestStarting = true;
  gpuTestCancellationMessage = "";
  gpuTestStatus = { ...gpuTestStatus, fps: null };
  updateGpuTestUi("GPU telemetrisi ve sıcaklık kontrol ediliyor…", "running", 0);
  try {
    graphicsTelemetry = await window.pcsecure.getGraphicsTelemetry();
    graphicsTelemetryLoaded = true;
    graphicsTelemetryError = "";
    updateGpuTestMetrics();
    if (gpuTestCancellationMessage || activeTab !== "graphics" || document.hidden) {
      updateGpuTestUi(
        gpuTestCancellationMessage || "Sayfa görünür olmadığı için test başlatılmadı.",
        "stopped",
        0
      );
      return;
    }
    const currentTemperature = getHottestGpuTemperature(graphicsTelemetry);
    if (currentTemperature !== null && currentTemperature >= GPU_TEST_MAX_TEMPERATURE_C) {
      throw new Error(`GPU sıcaklığı ${currentTemperature.toFixed(0)} °C; ${GPU_TEST_MAX_TEMPERATURE_C} °C sınırının altına düşmeden test başlatılamaz.`);
    }
    gpuTestStarting = false;
    updateGpuTestUi("3B GPU modeli oluşturuluyor…", "running", 0);
    const result = await startGpuRenderTest(canvas, duration);
    gpuTestStatus = { ...gpuTestStatus, fps: result.averageFps };
    updateGpuTestMetrics();
    const progress = result.reason === "completed" ? 100 : Math.min(99, Math.floor(result.elapsedMs / (duration * 10)));
    if (result.reason === "temperature") {
      updateGpuTestUi(
        `Güvenlik nedeniyle durduruldu · GPU ${result.hottestTemperature.toFixed(0)} °C (sınır ${GPU_TEST_MAX_TEMPERATURE_C} °C).`,
        "error",
        progress,
        result.renderer
      );
    } else if (result.reason === "telemetry-error") {
      graphicsTelemetryError = result.error;
      updateGpuTestUi(
        `GPU sıcaklık telemetrisi okunamadığı için test durduruldu: ${result.error}`,
        "error",
        progress,
        result.renderer
      );
    } else if (result.reason === "context-lost") {
      updateGpuTestUi(
        "WebGL bağlamı kayboldu; sürücü veya GPU kararsızlığı ihtimaline karşı test durduruldu.",
        "error",
        progress,
        result.renderer
      );
    } else if (result.reason === "stopped") {
      updateGpuTestUi(
        `${result.stopMessage || "Test durduruldu"} · ${result.frames} kare · ortalama ${result.averageFps.toFixed(1)} FPS · ${result.averageFrameMs.toFixed(1)} ms/kare.`,
        "stopped",
        progress,
        result.renderer
      );
    } else {
      const temperatureText = result.hottestTemperature === null
        ? "GPU sıcaklık sensörü bu testte kullanılamadı."
        : `En yüksek GPU sıcaklığı ${result.hottestTemperature.toFixed(0)} °C.`;
      gpuTestStatus.message = `Test tamamlandı · ${result.frames} kare · ${result.averageFps.toFixed(1)} FPS · ${result.averageFrameMs.toFixed(1)} ms/kare. ${temperatureText}`;
      updateGpuTestUi(gpuTestStatus.message, "success", 100, result.renderer);
    }
  } catch (error) {
    updateGpuTestUi(`GPU testi başlatılamadı: ${error.message}`, "error", 0);
  } finally {
    gpuTestStarting = false;
    if (activeTab === "graphics") render();
  }
}

async function loadHardware(refresh = false) {
  if (gpuTestStarting || activeGpuTest) stopGpuTest("Donanım yenilendiği için GPU testi durduruldu.");
  refreshButton.disabled = true;
  updated.textContent = "SİSTEM BİLGİLERİ YENİLENİYOR";
  if (refresh) {
    graphicsDetailsLoaded = false;
    graphicsDetailsError = "";
  }

  try {
    hardware = refresh
      ? await window.pcsecure.refreshHardware()
      : await window.pcsecure.getHardware();
    if (refresh) {
      storageLoaded = false;
      storageInfo = undefined;
      storageError = "";
    }
    updated.textContent = `GÜNCELLENDİ ${new Date().toLocaleTimeString()}`;
    render();
    void loadOfficialProductImages();
  } catch (error) {
    updated.textContent = "GÜNCELLEME BAŞARISIZ";
    if (hardware) render();
    content.insertAdjacentHTML(
      "afterbegin",
      `<div class="error">Donanım bilgileri alınamadı: ${escapeHtml(error.message)}</div>`
    );
  } finally {
    refreshButton.disabled = false;
  }
}

async function runBenchmark(button) {
  const mode = button.dataset.bench;
  const buttons = [...content.querySelectorAll("[data-bench]")];
  const result = document.querySelector("#bench-result");
  buttons.forEach((item) => { item.disabled = true; });
  result.innerHTML = `<div class="loading"><span class="spinner"></span> ${mode === "single" ? "Tek" : "Çok"} çekirdek testi çalışıyor…</div>`;

  try {
    const data = await window.pcsecure.runBenchmark(mode);
    result.innerHTML = `<article class="info-card score-card">
      <p class="eyebrow">${mode === "single" ? "TEK" : "ÇOK"} ÇEKİRDEK SONUCU · ${data.workers} İŞ PARÇACIĞI</p>
      <div class="score">${data.score.toLocaleString()} <span>işlem / sn</span></div>
      <p class="hero-sub">${data.durationMs} ms ölçüm · Standart benchmark puanlarıyla karşılaştırılamaz.</p>
    </article>`;
    try {
      benchmarkHistory = await window.pcsecure.saveBenchmarkResult(data);
      benchmarkHistoryLoaded = true;
      benchmarkHistoryError = "";
    } catch (error) {
      benchmarkHistoryError = `Test sonucu gösterildi ancak geçmişe kaydedilemedi: ${error.message}`;
    }
    updateBenchmarkHistory();
  } catch (error) {
    result.innerHTML = `<div class="error">${escapeHtml(error.message)}</div>`;
  } finally {
    buttons.forEach((item) => { item.disabled = false; });
  }
}

async function exportHardwareReport(button) {
  exportButtons.forEach((item) => { item.disabled = true; });
  try {
    const outcome = await window.pcsecure.exportHardwareReport(button.dataset.reportFormat);
    if (outcome.canceled) return;
    updated.textContent = `RAPOR KAYDEDİLDİ · ${outcome.fileName}`;
  } catch (error) {
    updated.textContent = "RAPOR DIŞA AKTARILAMADI";
    content.insertAdjacentHTML(
      "afterbegin",
      `<div class="error">Rapor oluşturulamadı: ${escapeHtml(error.message)}</div>`
    );
  } finally {
    exportButtons.forEach((item) => { item.disabled = false; });
  }
}

async function loadMonitorSettings() {
  try {
    monitorSettings = await window.pcsecure.getMonitorSettings();
    monitorSettingsError = "";
  } catch (error) {
    monitorSettingsError = `İzleme tercihleri yüklenemedi: ${error.message}`;
  } finally {
    monitorSettingsLoading = false;
    if (activeTab === "live") {
      stopMonitor();
      render();
      startMonitor();
    }
  }
}

async function persistMonitorSettings(candidate) {
  monitorSettingsSaving = true;
  monitorSettingsError = "";
  if (activeTab === "live") render();
  try {
    monitorSettings = await window.pcsecure.saveMonitorSettings(candidate);
  } catch (error) {
    monitorSettingsError = `İzleme tercihleri kaydedilemedi: ${error.message}`;
  } finally {
    monitorSettingsSaving = false;
    if (activeTab === "live") {
      stopMonitor();
      render();
      startMonitor();
    }
  }
}

function bindLiveMonitorControls() {
  content.querySelector(".monitor-settings")?.addEventListener("toggle", (event) => {
    monitorSettingsExpanded = event.currentTarget.open;
  });
  content.querySelector("#monitor-interval")?.addEventListener("change", (event) => {
    void persistMonitorSettings({
      ...monitorSettings,
      intervalMs: Number(event.currentTarget.value)
    });
  });
  content.querySelector("[data-monitor-pause]")?.addEventListener("click", () => {
    monitorPaused = !monitorPaused;
    if (monitorPaused) stopMonitor();
    else startMonitor();
    render();
  });
  content.querySelector("[data-monitor-clear]")?.addEventListener("click", () => {
    if (!window.confirm("Bu oturumdaki canlı izleme geçmişi temizlensin mi?")) return;
    monitorState.samples = [];
    monitorState.latest = null;
    monitorState.lastAlert = "";
    render();
  });
  content.querySelector("[data-monitor-export]")?.addEventListener("click", (event) => {
    void exportMonitorHistory(event.currentTarget);
  });
  content.querySelector("#monitor-settings-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    void persistMonitorSettings({
      ...monitorSettings,
      cpuAlertsEnabled: form.elements.cpuAlertsEnabled.checked,
      memoryAlertsEnabled: form.elements.memoryAlertsEnabled.checked,
      cpuThresholdPercent: Number(form.elements.cpuThresholdPercent.value),
      memoryThresholdPercent: Number(form.elements.memoryThresholdPercent.value)
    });
  });
}

async function exportMonitorHistory(button) {
  button.disabled = true;
  try {
    const outcome = await window.pcsecure.exportMonitorCsv(monitorState.samples);
    if (!outcome.canceled) updated.textContent = `CSV KAYDEDİLDİ · ${outcome.fileName}`;
  } catch (error) {
    monitorState.error = `CSV dışa aktarılamadı: ${error.message}`;
  } finally {
    if (activeTab === "live") render();
  }
}

async function sampleMonitor() {
  if (monitorRequestPending || monitorPaused || activeTab !== "live" || document.hidden) return;
  monitorRequestPending = true;
  monitorState.error = "";

  try {
    const metrics = await window.pcsecure.getResourceMetrics();
    monitorState.latest = metrics;
    if (metrics.alerts?.length) monitorState.lastAlert = metrics.alerts.join(" ");
    monitorState.samples.push({
      cpu: metrics.cpuUsagePercent,
      memory: metrics.memory.usagePercent,
      timestamp: metrics.sampledAt
    });
    if (monitorState.samples.length > MONITOR_HISTORY_LIMIT) {
      monitorState.samples.shift();
    }
  } catch (error) {
    monitorState.error = error.message;
  } finally {
    monitorRequestPending = false;
    if (
      activeTab === "live" &&
      !document.hidden &&
      !document.activeElement?.closest(".monitor-actions, #monitor-settings-form")
    ) {
      render();
    }
  }
}

function startMonitor() {
  if (monitorTimer || monitorPaused || document.hidden) return;
  void sampleMonitor();
  monitorTimer = setInterval(sampleMonitor, monitorSettings.intervalMs);
}

function stopMonitor() {
  if (!monitorTimer) return;
  clearInterval(monitorTimer);
  monitorTimer = undefined;
}

tabs.forEach((tab) => tab.addEventListener("click", () => {
  if (activeTab === "graphics" && tab.dataset.tab !== "graphics") {
    stopGpuTest("Başka bir sekmeye geçildiği için GPU testi durduruldu.");
  }
  tabs.forEach((item) => {
    item.classList.toggle("active", item === tab);
    if (item === tab) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  activeTab = tab.dataset.tab;
  render();
  if (hardware?.about && (activeTab === "cpu" || activeTab === "graphics")) void loadOfficialProductImages();
  syncStoragePolling();
  syncTemperaturePolling();
  if (activeTab === "live") startMonitor();
  else stopMonitor();
}));

tabs.forEach((tab, index) => {
  tab.title = `Alt+${index + 1}`;
});

document.addEventListener("keydown", (event) => {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const tab = tabs[Number(event.key) - 1];
  if (!tab) return;
  event.preventDefault();
  tab.click();
  tab.focus();
});

refreshButton.addEventListener("click", () => loadHardware(true));
exportButtons.forEach((button) => {
  button.addEventListener("click", () => exportHardwareReport(button));
});
window.pcsecure.onRamGuardStatus((status) => {
  ramGuardStatus = status;
  if (activeTab === "memory" && hardware?.memory) render();
});
document.addEventListener("visibilitychange", () => {
  syncStoragePolling();
  syncTemperaturePolling();
  if (document.hidden) {
    stopMonitor();
    stopGpuTest("Uygulama gizlendiği için GPU testi durduruldu.");
  }
  else if (activeTab === "live" && !monitorPaused) startMonitor();
});

async function start() {
  try {
    hardware = { cpu: await window.pcsecure.getQuickHardware() };
    render();
    void loadHardware();
    void loadRamGuardSettings();
    void loadMonitorSettings();
  } catch (error) {
    content.innerHTML = `<div class="error">Uygulama başlatılamadı: ${escapeHtml(error.message)}</div>`;
    updated.textContent = "BAĞLANTI KURULAMADI";
  }
}

start();
