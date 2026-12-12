$ErrorActionPreference = "Stop"
while ($true) {
  $rows = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation |
    ForEach-Object { [pscustomobject]@{ name = $_.Name; utility = [double]$_.PercentProcessorUtility } }
  [Console]::Out.WriteLine((ConvertTo-Json -InputObject @($rows) -Compress))
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 500
}
