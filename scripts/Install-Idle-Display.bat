@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-idle-kiosk.ps1"
echo.
echo Done! MySuccess Live Display will now auto-open after 30 seconds of inactivity.
pause
