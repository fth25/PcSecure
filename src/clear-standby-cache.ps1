param([switch]$DryRun)

$ErrorActionPreference = "Stop"

# SystemMemoryListInformation (80) with MemoryPurgeStandbyList (4).
Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;

public static class PcSecureMemoryList
{
    [DllImport("ntdll.dll")]
    public static extern int NtSetSystemInformation(
        int systemInformationClass,
        ref int command,
        int informationLength
    );
}
'@

if ($DryRun) {
    [ordered]@{
        supported = $true
        operation = "PurgeWindowsStandbyList"
        systemInformationClass = 80
        command = 4
    } | ConvertTo-Json -Compress
    exit 0
}

$systemMemoryListInformation = 80
$memoryPurgeStandbyList = 4
$status = [PcSecureMemoryList]::NtSetSystemInformation(
    $systemMemoryListInformation,
    [ref]$memoryPurgeStandbyList,
    4
)
$statusUnsigned = [BitConverter]::ToUInt32(
    [BitConverter]::GetBytes([int]$status),
    0
)

if ($status -lt 0) {
    $statusHex = "{0:X8}" -f $statusUnsigned
    if ($statusUnsigned -eq 0xC0000061) {
        throw "Windows bekleme önbelleğini temizlemek için yönetici yetkisi gerekiyor."
    }
    throw "Windows bekleme önbelleği temizlenemedi (NTSTATUS 0x$statusHex)."
}

[ordered]@{
    success = $true
    operation = "PurgeWindowsStandbyList"
} | ConvertTo-Json -Compress
