function escapeHtml(value) {
  return String(value ?? "Bilgi alınamadı").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function rows(entries) {
  return entries.map(([label, value]) => `
    <div class="row"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>
  `).join("");
}

function card(title, entries) {
  return `<section class="card"><h2>${escapeHtml(title)}</h2><dl>${rows(entries)}</dl></section>`;
}

function formatBytes(value) {
  if (!Number.isFinite(value)) return "Bilgi alınamadı";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let amount = value;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount.toFixed(index ? 1 : 0)} ${units[index]}`;
}

export function createHardwareReport(hardware, format, generatedAt = new Date().toISOString()) {
  if (format !== "json" && format !== "html") {
    throw new TypeError("Report format must be 'json' or 'html'.");
  }

  const report = {
    application: "PCSecure Donanım İzleyicisi",
    generatedAt,
    ...hardware
  };

  if (format === "json") {
    return JSON.stringify(report, null, 2);
  }

  const cpu = hardware.cpu || {};
  const board = hardware.mainboard || {};
  const memory = hardware.memory || {};
  const storage = hardware.storage || {};
  const about = hardware.about || {};
  const cpuRows = [
    ["Model", cpu.name],
    ["Üretici", cpu.vendor],
    ["Aile / model / stepping", [cpu.family, cpu.model, cpu.stepping].filter(Boolean).join(" / ")],
    ["Hız", cpu.speedGHz ? `${cpu.speedGHz} GHz` : null],
    ["Çekirdek / iş parçacığı", `${cpu.cores ?? "—"} / ${cpu.threads ?? "—"}`],
    ["Soket", cpu.socket],
    ...Object.entries(cpu.cache || {}).map(([level, size]) => [level, size ? `${size} KB` : null])
  ];
  const boardRows = [
    ["Üretici", board.manufacturer],
    ["Model", board.model],
    ["Yonga seti", board.chipset],
    ["BIOS", [board.biosVendor, board.biosVersion].filter(Boolean).join(" ")]
  ];
  const memoryRows = [
    ["Toplam", memory.totalBytes ? `${(memory.totalBytes / 1024 ** 3).toFixed(1)} GB` : null],
    ["Kullanılabilir", memory.availableBytes ? `${(memory.availableBytes / 1024 ** 3).toFixed(1)} GB` : null],
    ["Modül sayısı", memory.modules?.length ?? 0]
  ];
  const moduleCards = (memory.modules || []).map((module, index) => card(
    `Bellek modülü ${index + 1}`,
    [
      ["Model", module.model],
      ["Tür", module.type],
      ["Kapasite", module.sizeBytes ? `${(module.sizeBytes / 1024 ** 3).toFixed(1)} GB` : null],
      ["Hız", module.speedMHz ? `${module.speedMHz} MHz` : null],
      ["Üretici", module.manufacturer]
    ]
  )).join("");
  const graphicsCards = (hardware.graphics || []).map((gpu, index) => card(
    `Ekran kartı ${index + 1}`,
    [
      ["Model", gpu.name],
      ["Üretici", gpu.vendor],
      ["VRAM", gpu.vramMB ? `${gpu.vramMB} MB` : null],
      ["Sürücü", gpu.driverVersion]
    ]
  )).join("");
  const storageCards = [
    ...(storage.disks || []).map((disk, index) => card(
      `Fiziksel sürücü ${index + 1}`,
      [
        ["Model", disk.model],
        ["Kapasite", formatBytes(disk.sizeBytes)],
        ["Tür", disk.mediaType],
        ["Bağlantı", disk.busType],
        ["Sağlık durumu", disk.healthStatus]
      ]
    )),
    ...(storage.volumes || []).map((volume) => card(
      `Disk bölümü ${volume.deviceId || ""}`,
      [
        ["Etiket", volume.label],
        ["Dosya sistemi", volume.fileSystem],
        ["Kapasite", formatBytes(volume.sizeBytes)],
        ["Boş alan", formatBytes(volume.freeBytes)]
      ]
    ))
  ].join("");
  const features = (cpu.flags || []).map((feature) => `<span>${escapeHtml(feature)}</span>`).join("");

  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>PCSecure Donanım Raporu</title>
  <style>
    :root{color-scheme:light;font-family:Segoe UI,Arial,sans-serif;color:#17212b;background:#f2f5f7}
    *{box-sizing:border-box}body{max-width:1000px;margin:0 auto;padding:40px 28px}
    header{padding:24px 28px;border-radius:14px;background:#14202b;color:#f3f6f7}
    header p{margin:0 0 8px;color:#b7ee69;font:11px Consolas,monospace;letter-spacing:.14em}
    h1{margin:0;font-size:26px}header small{display:block;margin-top:8px;color:#aab7c1}
    main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:18px}
    .card{padding:18px;border:1px solid #dfe5e9;border-radius:11px;background:white}
    h2{margin:0 0 12px;font-size:13px;color:#31404b}
    dl{margin:0}.row{display:flex;justify-content:space-between;gap:14px;padding:8px 0;border-top:1px solid #edf0f2;font-size:11px}
    .row:first-child{border-top:0}.row dt{color:#667580}.row dd{margin:0;text-align:right;font-weight:600;overflow-wrap:anywhere}
    .features{grid-column:1/-1}.chips{display:flex;flex-wrap:wrap;gap:6px}.chips span{padding:5px 8px;border-radius:5px;background:#edf3e6;color:#415c2e;font:10px Consolas,monospace}
    footer{margin-top:18px;color:#71808a;font-size:10px}
    @media(max-width:640px){body{padding:20px 14px}main{grid-template-columns:1fr}.features{grid-column:auto}}
    @media print{body{padding:0;background:white}header,.card{break-inside:avoid}header{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
  </style>
</head>
<body>
  <header><p>PCSECURE · SİSTEM RAPORU</p><h1>${escapeHtml(cpu.name || "Donanım raporu")}</h1><small>Oluşturulma: ${escapeHtml(generatedAt)} · ${escapeHtml(about.operatingSystem)}</small></header>
  <main>
    ${card("İşlemci", cpuRows)}
    ${card("Anakart ve BIOS", boardRows)}
    ${card("Bellek özeti", memoryRows)}
    ${card("Sistem", [["İşletim sistemi", about.operatingSystem], ["Mimari", about.architecture], ["Uygulama sürümü", about.appVersion]])}
    ${moduleCards}
    ${graphicsCards}
    ${storageCards}
    <section class="card features"><h2>İşlemci komut kümeleri</h2><div class="chips">${features || "Bilgi alınamadı"}</div></section>
  </main>
  <footer>PCSecure Donanım İzleyicisi · Bu rapor yerel olarak oluşturuldu.</footer>
</body>
</html>`;
}
