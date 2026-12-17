@echo off
setlocal
title TELO Harness setup
rem Sets up TELO Harness on this computer: double-click this file.
rem It asks for administrator rights, which Windows needs to install the service, the nightly backup
rem and the firewall rule (server\windows\install-service.ps1). Safe to run again after an update.
net session >nul 2>&1
if errorlevel 1 (
  echo Asking Windows for administrator rights...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
cd /d "%~dp0..\.."
if not exist "server\server.js" (
  echo This file must stay inside the TELO Harness folder, in server\windows.
  pause
  exit /b 1
)
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this again.
  pause
  exit /b 1
)
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo A settings file was made: .env
  echo Set TEAM_PASSWORD and ADMIN_EMAILS in it, save it, close Notepad, then run this file again.
  notepad ".env"
  pause
  exit /b 0
)
echo Checking the app...
node scripts\check.js
if errorlevel 1 goto failed
echo Installing the service, the nightly backup and the firewall rule...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Stop-ScheduledTask -TaskName 'TELO Harness' -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2"
powershell -NoProfile -ExecutionPolicy Bypass -File "server\windows\install-service.ps1"
if errorlevel 1 goto failed
echo Waiting for TELO Harness to answer...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$p=8100; $m=Select-String -Path '.env' -Pattern '^\s*PORT\s*=\s*(\d+)' | Select-Object -First 1; if($m){$p=[int]$m.Matches[0].Groups[1].Value}; $ok=$false; for($i=0;$i -lt 25;$i++){ try { $r=Invoke-RestMethod ('http://localhost:'+$p+'/health') -TimeoutSec 3; if($r.app -eq 'telo-harness'){$ok=$true; break} } catch {}; Start-Sleep -Seconds 1 }; if($ok){ Write-Host ''; Write-Host ('TELO Harness is running. From any computer on the network, open  http://' + $env:COMPUTERNAME + ':' + $p) } else { Write-Host 'TELO Harness has not answered yet. Run server\windows\start.bat to see why.' }"
echo.
pause
exit /b 0
:failed
echo.
echo Setup stopped. Nothing else was changed. The message above says why.
pause
exit /b 1
