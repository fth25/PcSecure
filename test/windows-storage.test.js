import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("Windows storage inventory returns physical disks and volumes", {
  skip: process.platform !== "win32"
}, async () => {
  const { stdout } = await promisify(execFile)(
    "powershell.exe",
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", path.join(root, "src", "windows-storage.ps1")],
    { timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024 }
  );
  const storage = JSON.parse(stdout);

  assert.ok(Array.isArray(storage.disks));
  assert.ok(Array.isArray(storage.volumes));
  assert.ok(storage.disks.every((disk) => typeof disk.model === "string"));
  assert.ok(storage.volumes.every((volume) => typeof volume.deviceId === "string"));
  assert.ok(storage.disks.length > 0 || storage.volumes.length > 0);
});

test("Windows storage inventory includes removable and fixed volumes", {
  skip: process.platform !== "win32"
}, async () => {
  const script = path.join(root, "src", "windows-storage.ps1").replaceAll("'", "''");
  const command = `
    function Get-PhysicalDisk { @() }
    function Get-CimInstance {
      param($ClassName, $Filter)
      $drives = @(
        [pscustomobject]@{ DeviceID='C:'; DriveType=3; VolumeName='System'; FileSystem='NTFS'; Size=100; FreeSpace=40 },
        [pscustomobject]@{ DeviceID='E:'; DriveType=2; VolumeName='USB'; FileSystem='exFAT'; Size=50; FreeSpace=20 }
      )
      if ($Filter -match 'DriveType\\s*=\\s*2') { $drives } else { $drives | Where-Object DriveType -eq 3 }
    }
    & '${script}'
  `;
  const { stdout } = await promisify(execFile)(
    "powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", command],
    { timeout: 15_000, windowsHide: true }
  );
  const { volumes } = JSON.parse(stdout);
  assert.deepEqual(volumes.map(({ deviceId, driveType }) => [deviceId, driveType]), [
    ["C:", 3], ["E:", 2]
  ]);
});
