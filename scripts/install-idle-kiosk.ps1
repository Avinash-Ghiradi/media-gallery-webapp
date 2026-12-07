$scriptPath = Join-Path $PSScriptRoot "launch-idle-kiosk.ps1"
$actionCmd = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$scriptPath`""

# Stop any older watcher instance
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue | Where-Object {
  $_.CommandLine -like "*launch-idle-kiosk.ps1*"
} | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

# Register to auto-start on Windows login
schtasks.exe /Create /TN "MySuccessLiveKioskIdle" /SC ONLOGON /TR $actionCmd /F | Out-Null

# Start immediately in the background
Start-Process -FilePath "powershell.exe" -WindowStyle Hidden -ArgumentList '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', "`"$scriptPath`""
Write-Host "Installed & started MySuccess 30-second idle watcher!"
