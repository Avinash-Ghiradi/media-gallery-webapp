@echo off
powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0launch-idle-kiosk.ps1"
echo Started MySuccess Live Display idle watcher (opens after 30 seconds of inactivity).
pause
