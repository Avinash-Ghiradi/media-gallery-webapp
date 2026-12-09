@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop-idle-kiosk.ps1"
echo.
echo Stopped! MySuccess Live Display idle watcher has been turned off.
pause
