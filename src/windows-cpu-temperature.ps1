$ErrorActionPreference = "Stop"
$libraries = Join-Path $PSScriptRoot "vendor\librehardwaremonitor"

function New-Result {
  [ordered]@{ isAdmin = $false; pawnIoInstalled = $false; sensors = @(); error = $null }
}

# Prints one JSON line per second until the parent stops this process.
$result = New-Result
$computer = $null
try {
  $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  $result.isAdmin = $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

  foreach ($name in @(
    "System.Runtime.CompilerServices.Unsafe", "System.Buffers", "System.Numerics.Vectors",
    "System.Memory", "System.Security.Principal.Windows", "System.Security.AccessControl",
    "System.Threading.AccessControl", "System.CodeDom", "BlackSharp.Core", "HidSharp",
    "DiskInfoToolkit", "RAMSPDToolkit-NDD", "LibreHardwareMonitorLib"
  )) {
    [void][Reflection.Assembly]::LoadFrom((Join-Path $libraries "$name.dll"))
  }

  $result.pawnIoInstalled = [bool][LibreHardwareMonitor.PawnIo.PawnIo]::IsInstalled
  $computer = New-Object LibreHardwareMonitor.Hardware.Computer
  $computer.IsCpuEnabled = $true
  $computer.Open()
} catch {
  $result.error = $_.Exception.Message
}

while ($true) {
  if ($computer) {
    try {
      $sensors = New-Object System.Collections.Generic.List[object]
      foreach ($hardware in $computer.Hardware) {
        $hardware.Update()
        foreach ($sensor in $hardware.Sensors) {
          if ($sensor.SensorType -eq "Temperature" -and $null -ne $sensor.Value) {
            $sensors.Add([pscustomobject]@{ name = [string]$sensor.Name; value = [double]$sensor.Value })
          }
        }
      }
      $result.sensors = $sensors.ToArray()
    } catch {
      $result.error = $_.Exception.Message
    }
  }
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject ([pscustomobject]$result) -Compress -Depth 4))
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 1000
}
