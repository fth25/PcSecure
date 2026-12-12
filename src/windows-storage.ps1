$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()

$physicalDisks = @(Get-PhysicalDisk)
$volumes = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType = 2 OR DriveType = 3")

[ordered]@{
    disks = @($physicalDisks | ForEach-Object {
        [ordered]@{
            model = ([string]$_.FriendlyName).Trim()
            sizeBytes = if ($_.Size -gt 0) { [uint64]$_.Size } else { $null }
            mediaType = [string]$_.MediaType
            busType = [string]$_.BusType
            healthStatus = [string]$_.HealthStatus
        }
    })
    volumes = @($volumes | ForEach-Object {
        [ordered]@{
            deviceId = [string]$_.DeviceID
            driveType = [int]$_.DriveType
            label = ([string]$_.VolumeName).Trim()
            fileSystem = [string]$_.FileSystem
            sizeBytes = if ($_.Size -gt 0) { [uint64]$_.Size } else { $null }
            freeBytes = if ($_.FreeSpace -ge 0) { [uint64]$_.FreeSpace } else { $null }
        }
    })
} | ConvertTo-Json -Depth 4 -Compress
