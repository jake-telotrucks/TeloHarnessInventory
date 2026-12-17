# Run in PowerShell as Administrator, from the project folder:
#   powershell -ExecutionPolicy Bypass -File server\windows\install-service.ps1
# Starts TELO Harness whenever the computer starts (even before anyone logs in), restarts it if it stops,
# opens the firewall port for the network/VPN, and backs up the data every night at 2:00.
$ErrorActionPreference = 'Stop'
$dir  = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$node = (Get-Command node).Source
$port = 8100
$envFile = Join-Path $dir '.env'
if (Test-Path $envFile) { $m = Select-String -Path $envFile -Pattern '^\s*PORT\s*=\s*(\d+)' | Select-Object -First 1; if ($m) { $port = [int]$m.Matches[0].Groups[1].Value } }

# 1) the server, as a task that runs at startup under the SYSTEM account and restarts on failure
$action   = New-ScheduledTaskAction -Execute $node -Argument 'server\server.js' -WorkingDirectory $dir
$trigger  = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'TELO Harness' -Action $action -Trigger $trigger -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null

# 2) nightly backup at 2:00
$bAction  = New-ScheduledTaskAction -Execute $node -Argument 'scripts\backup.js' -WorkingDirectory $dir
$bTrigger = New-ScheduledTaskTrigger -Daily -At 2am
Register-ScheduledTask -TaskName 'TELO Harness backup' -Action $bAction -Trigger $bTrigger -User 'SYSTEM' -RunLevel Highest -Force | Out-Null

# 3) let the network (including the VPN) reach the port
if (-not (Get-NetFirewallRule -DisplayName "TELO Harness ($port)" -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName "TELO Harness ($port)" -Direction Inbound -Protocol TCP -LocalPort $port -Action Allow -Profile Any | Out-Null
}
Start-ScheduledTask -TaskName 'TELO Harness'
Write-Host "TELO Harness is installed and running on port $port. It will start by itself after a restart."
Write-Host "Nightly backups of the data go to data\backups."
