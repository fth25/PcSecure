$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()

$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$board = Get-CimInstance Win32_BaseBoard | Select-Object -First 1
$bios = Get-CimInstance Win32_BIOS | Select-Object -First 1
$memory = @(Get-CimInstance Win32_PhysicalMemory)
$caches = @(Get-CimInstance Win32_CacheMemory)
$graphics = @(Get-CimInstance Win32_VideoController)
$osInfo = Get-CimInstance Win32_OperatingSystem | Select-Object -First 1

$processorId = [string]$cpu.ProcessorId
$cpuSignature = 0
$featureMask = 0
if ($processorId.Length -ge 16) {
    $featureMask = [Convert]::ToUInt32($processorId.Substring(0, 8), 16)
    $cpuSignature = [Convert]::ToUInt32($processorId.Substring($processorId.Length - 8), 16)
}

$baseFamily = ($cpuSignature -shr 8) -band 0xF
$extendedFamily = ($cpuSignature -shr 20) -band 0xFF
$family = if ($baseFamily -eq 0xF) { $baseFamily + $extendedFamily } else { $baseFamily }
$baseModel = ($cpuSignature -shr 4) -band 0xF
$extendedModel = ($cpuSignature -shr 16) -band 0xF
$model = if ($baseFamily -eq 6 -or $baseFamily -eq 0xF) {
    ($extendedModel -shl 4) -bor $baseModel
} else {
    $baseModel
}
$stepping = $cpuSignature -band 0xF

$instructionSets = @(
    @{ Bit = 0; Name = "FPU" }, @{ Bit = 1; Name = "VME" },
    @{ Bit = 2; Name = "DE" }, @{ Bit = 3; Name = "PSE" },
    @{ Bit = 4; Name = "TSC" }, @{ Bit = 5; Name = "MSR" },
    @{ Bit = 6; Name = "PAE" }, @{ Bit = 7; Name = "MCE" },
    @{ Bit = 8; Name = "CX8" }, @{ Bit = 9; Name = "APIC" },
    @{ Bit = 11; Name = "SEP" }, @{ Bit = 12; Name = "MTRR" },
    @{ Bit = 13; Name = "PGE" }, @{ Bit = 14; Name = "MCA" },
    @{ Bit = 15; Name = "CMOV" }, @{ Bit = 16; Name = "PAT" },
    @{ Bit = 17; Name = "PSE36" }, @{ Bit = 19; Name = "CLFSH" },
    @{ Bit = 23; Name = "MMX" }, @{ Bit = 24; Name = "FXSR" },
    @{ Bit = 25; Name = "SSE" }, @{ Bit = 26; Name = "SSE2" },
    @{ Bit = 28; Name = "HTT" }
)
$cpuFlags = @($instructionSets | Where-Object {
    ($featureMask -band (1 -shl $_.Bit)) -ne 0
} | ForEach-Object { $_.Name })

$l1DataKB = 0
$l1InstructionKB = 0
foreach ($cache in $caches) {
    if ($cache.Level -eq 3) {
        switch ($cache.CacheType) {
            3 { $l1InstructionKB += [int]$cache.InstalledSize }
            4 { $l1DataKB += [int]$cache.InstalledSize }
            5 {
                $l1DataKB += [math]::Floor($cache.InstalledSize / 2)
                $l1InstructionKB += [math]::Floor($cache.InstalledSize / 2)
            }
        }
    }
}

$chipset = ""
if ([string]$board.Product -match "\b([ABHXZ]\d{3})(?:\b|[A-Z])") {
    $chipset = $Matches[1].ToUpperInvariant()
}

$modules = @($memory | ForEach-Object {
    $typeName = switch ([int]$_.SMBIOSMemoryType) {
        20 { "DDR" }
        21 { "DDR2" }
        24 { "DDR3" }
        26 { "DDR4" }
        27 { "LPDDR" }
        30 { "LPDDR4" }
        34 { "DDR5" }
        35 { "LPDDR5" }
        default { "" }
    }
    $formFactorName = switch ([int]$_.FormFactor) {
        8 { "DIMM" }
        12 { "SODIMM" }
        default { "" }
    }
    $moduleManufacturer = ([string]$_.Manufacturer).Trim()
    $moduleModel = ([string]$_.PartNumber).Trim()
    if ($moduleManufacturer -match "^(Unknown|Not Specified)$") { $moduleManufacturer = "" }
    if ($moduleModel -match "^(Unknown|Not Specified)$") { $moduleModel = "" }

    [ordered]@{
        sizeBytes = [uint64]$_.Capacity
        type = $typeName
        speedMHz = if ($_.ConfiguredClockSpeed) { [int]$_.ConfiguredClockSpeed } else { [int]$_.Speed }
        manufacturer = $moduleManufacturer
        model = $moduleModel
        formFactor = $formFactorName
    }
})

$videoDevices = @($graphics | ForEach-Object {
    $vramMB = $null
    if ($_.AdapterRAM -gt 0 -and $_.AdapterRAM -lt 4227858432) {
        $vramMB = [math]::Round($_.AdapterRAM / 1MB)
    }

    [ordered]@{
        name = ([string]$_.Name).Trim()
        vendor = ([string]$_.AdapterCompatibility).Trim()
        vramMB = $vramMB
        driverVersion = ([string]$_.DriverVersion).Trim()
    }
})

[ordered]@{
    cpu = [ordered]@{
        name = ([string]$cpu.Name).Trim()
        vendor = ([string]$cpu.Manufacturer).Trim()
        family = [string]$(if ($cpuSignature) { $family } else { $cpu.Family })
        model = [string]$(if ($cpuSignature) { $model } else { $cpu.Model })
        stepping = [string]$(if ($cpuSignature) { $stepping } else { $cpu.Stepping })
        speedGHz = [math]::Round($cpu.CurrentClockSpeed / 1000, 2)
        minSpeedGHz = $null
        maxSpeedGHz = [math]::Round($cpu.MaxClockSpeed / 1000, 2)
        multiplier = if ($cpu.ExtClock -gt 0) { [math]::Round($cpu.CurrentClockSpeed / $cpu.ExtClock, 1) } else { $null }
        cores = [int]$cpu.NumberOfCores
        threads = [int]$cpu.NumberOfLogicalProcessors
        socket = ([string]$cpu.SocketDesignation).Trim()
        flags = $cpuFlags
        cache = [ordered]@{
            l1DataKB = if ($l1DataKB) { $l1DataKB } else { $null }
            l1InstructionKB = if ($l1InstructionKB) { $l1InstructionKB } else { $null }
            l2KB = [int]$cpu.L2CacheSize
            l3KB = [int]$cpu.L3CacheSize
        }
    }
    mainboard = [ordered]@{
        manufacturer = ([string]$board.Manufacturer).Trim()
        model = ([string]$board.Product).Trim()
        version = ([string]$board.Version).Trim()
        chipset = $chipset
        biosVendor = ([string]$bios.Manufacturer).Trim()
        biosVersion = ([string]$bios.SMBIOSBIOSVersion).Trim()
        biosDate = if ($bios.ReleaseDate) { $bios.ReleaseDate.ToString("yyyy-MM-dd") } else { "" }
    }
    memory = [ordered]@{
        totalBytes = [uint64]$osInfo.TotalVisibleMemorySize * 1KB
        availableBytes = [uint64]$osInfo.FreePhysicalMemory * 1KB
        modules = $modules
    }
    graphics = $videoDevices
    about = [ordered]@{
        operatingSystem = "$($osInfo.Caption) $($osInfo.Version)".Trim()
        architecture = [string]$osInfo.OSArchitecture
    }
} | ConvertTo-Json -Depth 5 -Compress
