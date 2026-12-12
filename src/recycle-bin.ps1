param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("scan", "empty")]
    [string]$Action
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class PCSecureRecycleBin {
    [StructLayout(LayoutKind.Sequential, Pack = 8)]
    public struct Info {
        public int Size;
        public long Bytes;
        public long Items;
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    public static extern int SHQueryRecycleBin(string root, ref Info info);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    public static extern int SHEmptyRecycleBin(IntPtr window, string root, uint flags);
}
'@
if ($Action -eq "scan") {
    $info = New-Object PCSecureRecycleBin+Info
    $info.Size = [System.Runtime.InteropServices.Marshal]::SizeOf($info)
    $result = [PCSecureRecycleBin]::SHQueryRecycleBin($null, [ref]$info)
    if ($result -ne 0) { throw "Geri Dönüşüm Kutusu sorgulanamadı (HRESULT: $result)." }
    $folder = (New-Object -ComObject Shell.Application).NameSpace(10)
    if ($null -eq $folder) { throw "Geri Dönüşüm Kutusu listelenemedi." }
    $items = @($folder.Items() | Select-Object -First 2000 | ForEach-Object {
        [ordered]@{ name = [string]$_.Name; size = [long]$_.Size }
    })
    [ordered]@{ count = $info.Items; bytes = $info.Bytes; files = $items; truncated = $info.Items -gt $items.Count } | ConvertTo-Json -Depth 4 -Compress
} else {
    $result = [PCSecureRecycleBin]::SHEmptyRecycleBin([IntPtr]::Zero, $null, 7)
    if ($result -ne 0) { throw "Geri Dönüşüm Kutusu boşaltılamadı (HRESULT: $result)." }
    [ordered]@{ emptied = $true } | ConvertTo-Json -Compress
}
