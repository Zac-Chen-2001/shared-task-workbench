@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -File scripts\stop-trial.ps1
if errorlevel 1 pause
