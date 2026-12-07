Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class IdleTimeHelper {
  [StructLayout(LayoutKind.Sequential)]
  public struct LASTINPUTINFO {
    public uint cbSize;
    public uint dwTime;
  }
  [DllImport("user32.dll")]
  public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr hWnd);
  public static uint GetIdleMs() {
    LASTINPUTINFO lii = new LASTINPUTINFO();
    lii.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
    if (!GetLastInputInfo(ref lii)) return 0;
    return unchecked((uint)Environment.TickCount - lii.dwTime);
  }
}
"@

$chromePath = "C:\Program Files\Google\Chrome\Application\chrome.exe"
if (-not (Test-Path $chromePath)) {
  $chromePath = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
}
if (-not (Test-Path $chromePath)) { exit 0 }

$kioskProfile = Join-Path $env:LOCALAPPDATA "MySuccessKioskProfile"
$idleThresholdMs = 60000 # 1 minute
$launchedForThisIdle = $false
$kioskLaunchedAt = [DateTime]::MinValue

function Get-KioskBrowserProcs {
  Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe' OR Name = 'msedge.exe'" -ErrorAction SilentlyContinue | Where-Object {
    $_.CommandLine -like "*MySuccessKioskProfile*"
  }
}

function Test-MySuccessAppVisible {
  $wins = Get-Process chrome, msedge -ErrorAction SilentlyContinue | Where-Object {
    $_.MainWindowHandle -ne [IntPtr]::Zero -and
    $_.MainWindowTitle -match "MySuccess|SUCCESS SCHOOL|Live Class" -and
    -not [IdleTimeHelper]::IsIconic($_.MainWindowHandle)
  }
  return ($null -ne $wins -and @($wins).Count -gt 0)
}

while ($true) {
  $idleMs = [IdleTimeHelper]::GetIdleMs()

  if ($idleMs -lt 2000) {
    if ($launchedForThisIdle -and ([DateTime]::UtcNow - $kioskLaunchedAt).TotalSeconds -ge 3) {
      Get-KioskBrowserProcs | ForEach-Object {
        Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
      }
      $launchedForThisIdle = $false
    } elseif (-not $launchedForThisIdle) {
      $launchedForThisIdle = $false
    }
  } elseif ($idleMs -ge $idleThresholdMs -and -not $launchedForThisIdle) {
    $launchedForThisIdle = $true
    $kioskLaunchedAt = [DateTime]::UtcNow
    # If MySuccess web app / PWA is already open and visible, let its own 1-minute idle handler switch it to Full Screen
    if (-not (Test-MySuccessAppVisible)) {
      $existing = Get-KioskBrowserProcs
      if (-not $existing) {
        Start-Process -FilePath $chromePath -WindowStyle Maximized -ArgumentList @(
          "--user-data-dir=$kioskProfile",
          "--no-first-run",
          "--no-default-browser-check",
          "--start-maximized",
          "--app=https://successschoolindi.live/?kiosk=1",
          "--kiosk"
        )
      }
    }
  }

  Start-Sleep -Seconds 2
}
