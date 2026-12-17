# Run in PowerShell as Administrator. Stops TELO Harness starting by itself (the data is not touched).
Unregister-ScheduledTask -TaskName 'TELO Harness' -Confirm:$false -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName 'TELO Harness backup' -Confirm:$false -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName 'TELO Harness auto-update' -Confirm:$false -ErrorAction SilentlyContinue
Get-NetFirewallRule -DisplayName 'TELO Harness (*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
Write-Host 'TELO Harness no longer starts or updates by itself.'
