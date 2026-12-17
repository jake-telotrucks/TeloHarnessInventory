@echo off
setlocal
title TELO Harness Inventory: updates from GitHub
rem One-time: makes this live folder follow GitHub and turns on auto-update, like TELO Parts and TELO PM.
rem Double-click it and approve the administrator prompt. It makes a read-only deploy key if there isn't one,
rem waits until that key is added on GitHub, then makes this folder a clone of main and turns on auto-update.
rem The data, .env, Google files, logs and installers are not in Git and stay as they are. Log: logs\setup-github.log
net session >nul 2>&1
if errorlevel 1 (
  echo Asking Windows for administrator rights...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
cd /d "%~dp0..\.."
powershell -NoProfile -ExecutionPolicy Bypass -File "server\windows\setup-github.ps1"
if errorlevel 1 (
  echo.
  echo Setup stopped. logs\setup-github.log says why.
) else (
  echo.
  echo Done. Every push to main now goes live within about 2 minutes.
)
timeout /t 30
