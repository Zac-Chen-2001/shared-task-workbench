@echo off
cd /d "%~dp0"
node scripts/trial.mjs --open
if errorlevel 1 pause
