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
  public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")]
  public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr ProcessId);
  [DllImport("user32.dll")]
  public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")]
  public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  public static void BringToTopMost(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return;
    IntPtr fg = GetForegroundWindow();
    uint fgThread = (fg != IntPtr.Zero) ? GetWindowThreadProcessId(fg, IntPtr.Zero) : 0;
    uint targetThread = GetWindowThreadProcessId(hWnd, IntPtr.Zero);
    bool attached = false;
    if (fgThread != 0 && targetThread != 0 && fgThread != targetThread) {
      attached = AttachThreadInput(fgThread, targetThread, true);
    }
    ShowWindowAsync(hWnd, 3);
    SetWindowPos(hWnd, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040);
    BringWindowToTop(hWnd);
    SetForegroundWindow(hWnd);
    if (attached) {
      AttachThreadInput(fgThread, targetThread, false);
    }
  }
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
$idleThresholdMs = 30000 # 30 seconds
$launchedForThisIdle = $false
$kioskLaunchedAt = [DateTime]::MinValue

function Get-KioskBrowserProcs {
  Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe' OR Name = 'msedge.exe'" -ErrorAction SilentlyContinue | Where-Object {
    $_.CommandLine -like "*MySuccessKioskProfile*"
  }
}

function Focus-KioskWindow {
  $kioskProcs = Get-KioskBrowserProcs
  foreach ($kp in $kioskProcs) {
    try {
      $p = Get-Process -Id $kp.ProcessId -ErrorAction SilentlyContinue
      if ($p -and $p.MainWindowHandle -ne [IntPtr]::Zero) {
        [IdleTimeHelper]::BringToTopMost($p.MainWindowHandle)
      }
    } catch {}
  }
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
  } elseif ($idleMs -ge $idleThresholdMs) {
    if (-not $launchedForThisIdle) {
      $launchedForThisIdle = $true
      $kioskLaunchedAt = [DateTime]::UtcNow
      $existing = Get-KioskBrowserProcs
      if (-not $existing) {
        $argStr = "`"--user-data-dir=$kioskProfile`" --no-first-run --no-default-browser-check --kiosk `"https://successschoolindi.live/?kiosk=1`""
        Start-Process -FilePath $chromePath -WindowStyle Maximized -ArgumentList $argStr
        Start-Sleep -Milliseconds 1500
      }
    }
    Focus-KioskWindow
  }

  Start-Sleep -Seconds 2
}
