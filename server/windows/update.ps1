# Updates the live site on the host computer to the latest version from Git, then restarts it.
# Run in PowerShell as Administrator, from the project folder:
#   powershell -ExecutionPolicy Bypass -File server\windows\update.ps1
# Your data (data\db.json) and settings (.env) are not touched. If the new version fails its checks, the old one keeps running.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $root
$before = (git rev-parse HEAD).Trim()
Write-Host 'Getting the latest version...'
git pull --ff-only
Write-Host 'Checking and testing...'
npm run check
if ($LASTEXITCODE -ne 0) { git reset --quiet --hard $before; throw 'Syntax check failed. Nothing was changed on the live site.' }
npm test
if ($LASTEXITCODE -ne 0) { git reset --quiet --hard $before; throw 'Tests failed. Nothing was changed on the live site.' }
npm install --omit=dev --no-audit --no-fund
Write-Host 'Backing up the data first...'
node scripts\backup.js
Write-Host 'Restarting TELO Harness...'
Stop-ScheduledTask -TaskName 'TELO Harness' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 2
Start-ScheduledTask -TaskName 'TELO Harness'
Write-Host 'Done. The new version is live.'
