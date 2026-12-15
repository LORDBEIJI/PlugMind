@echo off
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\launch.ps1"
set "rc=%errorlevel%"
if not "%rc%"=="0" pause
exit /b %rc%
