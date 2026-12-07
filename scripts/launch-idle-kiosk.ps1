Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class IdleTimeHelper {
  [StructLayout(LayoutKind.Sequential)]
  public struct LASTINPUTINFO {
    public uint cbSize;
    public uint dwTime;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }
  [DllImport("user32.dll")]
  public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")]
  public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")]
  public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")]
  public static extern int GetSystemMetrics(int nIndex);
  public static uint GetIdleMs() {
    LASTINPUTINFO lii = new LASTINPUTINFO();
    lii.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
    if (!GetLastInputInfo(ref lii)) return 0;
    return unchecked((uint)Environment.TickCount - lii.dwTime);
  }
  public static bool IsCoveringFullScreen(IntPtr hWnd) {
    RECT r;
    if (!GetWindowRect(hWnd, out r)) return false;
    int sw = GetSystemMetrics(0);
    int sh = GetSystemMetrics(1);
    return (r.Right - r.Left) >= sw && (r.Bottom - r.Top) >= sh;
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
$f11Hwnd = [IntPtr]::Zero
$wsh = New-Object -ComObject WScript.Shell

function Get-KioskBrowserProcs {
  Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe' OR Name = 'msedge.exe'" -ErrorAction SilentlyContinue | Where-Object {
    $_.CommandLine -like "*MySuccessKioskProfile*"
  }
}

function Get-VisibleMySuccessWindow {
  $wins = Get-Process chrome, msedge -ErrorAction SilentlyContinue | Where-Object {
    $_.MainWindowHandle -ne [IntPtr]::Zero -and
    $_.MainWindowTitle -match "MySuccess|SUCCESS SCHOOL|Live Class" -and
    -not [IdleTimeHelper]::IsIconic($_.MainWindowHandle)
  }
  return ($wins | Select-Object -First 1)
}

while ($true) {
  $idleMs = [IdleTimeHelper]::GetIdleMs()

  if ($idleMs -lt 2000) {
    if ($launchedForThisIdle -and ([DateTime]::UtcNow - $kioskLaunchedAt).TotalSeconds -ge 3) {
      if ($f11Hwnd -ne [IntPtr]::Zero) {
        if ([IdleTimeHelper]::IsCoveringFullScreen($f11Hwnd)) {
          [IdleTimeHelper]::SetForegroundWindow($f11Hwnd) | Out-Null
          Start-Sleep -Milliseconds 100
          $wsh.SendKeys("{F11}")
        }
        $f11Hwnd = [IntPtr]::Zero
      }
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
    $visWin = Get-VisibleMySuccessWindow
    if ($visWin) {
      $h = $visWin.MainWindowHandle
      [IdleTimeHelper]::ShowWindowAsync($h, 3) | Out-Null
      [IdleTimeHelper]::SetForegroundWindow($h) | Out-Null
      Start-Sleep -Milliseconds 250
      if (-not [IdleTimeHelper]::IsCoveringFullScreen($h)) {
        $wsh.SendKeys("{F11}")
        $f11Hwnd = $h
      }
    } else {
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
