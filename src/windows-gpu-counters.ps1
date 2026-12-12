$ErrorActionPreference = "Stop"
$engines = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine |
  Where-Object { $_.UtilizationPercentage -gt 0 } |
  ForEach-Object { [pscustomobject]@{ name = $_.Name; utilization = [double]$_.UtilizationPercentage } })
$memory = @(Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory |
  ForEach-Object { [pscustomobject]@{ name = $_.Name; dedicatedUsage = [double]$_.DedicatedUsage } })
ConvertTo-Json -InputObject ([pscustomobject]@{ engines = $engines; memory = $memory }) -Compress -Depth 4
