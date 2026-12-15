@echo off
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\benchmark.ps1"
set "rc=%errorlevel%"
pause
exit /b %rc%
