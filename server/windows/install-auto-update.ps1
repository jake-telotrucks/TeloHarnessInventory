# Run in PowerShell as Administrator, from the live project folder (for example C:\TELO\harness-live):
#   powershell -ExecutionPolicy Bypass -File server\windows\install-auto-update.ps1
# Makes the live site follow GitHub: every 2 minutes it checks main for a new commit and makes it live (auto-update.ps1).
# It runs as SYSTEM, so it works even when nobody is signed in. It fetches with a read-only deploy key
# (set up once; see "Updates from GitHub" in README.md).
# To turn it off:  Unregister-ScheduledTask -TaskName 'TELO Harness auto-update' -Confirm:$false
$ErrorActionPreference = 'Stop'
$root   = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$script = Join-Path $PSScriptRoot 'auto-update.ps1'
$action   = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$script`"" -WorkingDirectory $root
$trigger  = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 2)
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 15) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'TELO Harness auto-update' -Action $action -Trigger $trigger -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
Write-Host "Auto-update is on. Pushes to main go live within about 2 minutes."
Write-Host "Log: $(Join-Path $root 'logs\auto-update.log')"
