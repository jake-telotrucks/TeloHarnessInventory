@echo off
setlocal
title TELO Harness Inventory: building the Windows app
rem Builds the Windows installer for the TELO Harness Inventory desktop app on this PC and puts it on the download page:
rem the same as "npm run dist:win" (as for TELO Parts), then a copy into the server's downloads folder.
rem Double-click it. No administrator rights are needed. What happened is written to build-log.txt next to this file.
cd /d "%~dp0"
set LOG=%~dp0build-log.txt
echo Build started %date% %time% > "%LOG%"
where npm >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed. >> "%LOG%"
  goto failed
)
echo Getting the build tools. The first time this downloads about 200 MB...
call npm ci --no-audit --no-fund >> "%LOG%" 2>&1
if errorlevel 1 goto failed
echo Building the installer. This takes a few minutes...
call npm run dist:win >> "%LOG%" 2>&1
if errorlevel 1 goto failed
if not exist "..\downloads" mkdir "..\downloads"
copy /y "dist\TELO-Harness-Setup-*.exe" "..\downloads\" >> "%LOG%" 2>&1
if errorlevel 1 goto failed
echo BUILD OK %date% %time% >> "%LOG%"
echo.
echo Done. The installer is in the downloads folder and on the download page.
timeout /t 8 >nul
exit /b 0
:failed
echo BUILD FAILED %date% %time% >> "%LOG%"
echo.
echo The build stopped. See build-log.txt in this folder.
timeout /t 20 >nul
exit /b 1
