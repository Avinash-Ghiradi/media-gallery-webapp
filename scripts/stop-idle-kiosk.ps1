# Stop any running MySuccess idle kiosk watcher
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" -ErrorAction SilentlyContinue | Where-Object {
  $_.CommandLine -like "*launch-idle-kiosk.ps1*"
} | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

# Close any open MySuccess kiosk browser window
Get-CimInstance Win32_Process -Filter "Name = 'chrome.exe' OR Name = 'msedge.exe'" -ErrorAction SilentlyContinue | Where-Object {
  $_.CommandLine -like "*MySuccessKioskProfile*"
} | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

# Remove the logon scheduled task so it stays stopped
schtasks.exe /Delete /TN "MySuccessLiveKioskIdle" /F 2>$null | Out-Null

Write-Host "Stopped MySuccess Live Kiosk idle watcher and closed kiosk display."
