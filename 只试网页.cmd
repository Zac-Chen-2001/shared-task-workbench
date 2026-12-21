@echo off
cd /d "%~dp0"
node "%~dp0scripts\trial.mjs" --board-only --open
if errorlevel 1 pause
