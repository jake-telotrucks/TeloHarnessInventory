# One-time: makes this live folder follow GitHub, the same way as TELO Parts and TELO PM. Run it with setup-github.bat.
#  1. Makes a read-only deploy key, C:\TELO\deploy\telo_harness_key (only SYSTEM and Administrators can read it), if there isn't one.
#  2. Waits until that key is added on GitHub (repository Settings -> Deploy keys, write access off) and main can be read.
#  3. Makes this folder a clone of main. The data, .env, Google files, logs and installers are not in Git and stay as they are.
#  4. Restarts TELO Harness Inventory on that version and turns on auto-update (install-auto-update.ps1).
# Safe to run again. What happened is written to logs\setup-github.log.
param([string]$Repo = 'git@github.com:jake-telotrucks/TeloHarnessInventory.git', [int]$WaitMinutes = 20)
# Continue, as in auto-update.ps1: Git writes progress to stderr, which 'Stop' would treat as a failure. Each step checks its own result.
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $root
New-Item -ItemType Directory -Force (Join-Path $root 'logs') | Out-Null
$log = Join-Path $root 'logs\setup-github.log'
function Say($m) { Write-Host $m; "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m" | Add-Content -Encoding utf8 $log }
$gitx = (Get-Command git -ErrorAction SilentlyContinue).Source; if (-not $gitx) { $gitx = 'C:\Program Files\Git\cmd\git.exe' }
if (-not (Test-Path $gitx)) { Say 'Git is not installed. Install Git for Windows and run this again.'; exit 1 }
function G { & $gitx -c "safe.directory=$($root -replace '\\','/')" @args }

# 1. the deploy key, next to TELO Parts' and TELO PM's
$keyDir = Join-Path (Split-Path $root) 'deploy'; New-Item -ItemType Directory -Force $keyDir | Out-Null
$key = Join-Path $keyDir 'telo_harness_key'
if (-not (Test-Path $key)) {
  $kg = (Get-Command ssh-keygen -ErrorAction SilentlyContinue).Source; if (-not $kg) { $kg = 'C:\Windows\System32\OpenSSH\ssh-keygen.exe' }
  Start-Process -FilePath $kg -ArgumentList "-q -t ed25519 -N `"`" -C `"telo-harness deploy key ($env:COMPUTERNAME)`" -f `"$key`"" -NoNewWindow -Wait
  if (-not (Test-Path $key)) { Say 'Could not make the deploy key.'; exit 1 }
  # ssh refuses a key that other accounts can read; the auto-update runs as SYSTEM
  & icacls $key /inheritance:r | Out-Null; & icacls $key /setowner '*S-1-5-32-544' | Out-Null; & icacls $key /grant:r '*S-1-5-18:F' '*S-1-5-32-544:F' | Out-Null
  Say "Made the deploy key $key"
}
$pub = (Get-Content "$key.pub" -TotalCount 1).Trim()
Say "Deploy key (add it on GitHub, read-only): $pub"
$kh = ((Join-Path $keyDir 'known_hosts') -replace '\\', '/'); $kp = ($key -replace '\\', '/')
$ssh = "ssh -i $kp -o IdentitiesOnly=yes -o UserKnownHostsFile=$kh -o StrictHostKeyChecking=accept-new"

# 2. wait for GitHub to let this key read main
$ok = $false; $until = (Get-Date).AddMinutes($WaitMinutes)
while ((Get-Date) -lt $until) {
  $out = (& $gitx -c "core.sshCommand=$ssh" ls-remote $Repo refs/heads/main 2>&1 | Out-String)
  if ($out -match 'refs/heads/main') { $ok = $true; break }
  Write-Host "Waiting for the deploy key on GitHub ($Repo)... $((($out -split "`n") | Where-Object { $_.Trim() } | Select-Object -Last 1))"
  Start-Sleep -Seconds 10
}
if (-not $ok) { Say "GitHub did not let this key read $Repo within $WaitMinutes minutes. Add the key above under the repository's Settings -> Deploy keys, then run this again."; exit 1 }
Say 'GitHub answered: the deploy key works.'

# 3. this folder becomes a clone of main (files that aren't in Git are left alone)
if (-not (Test-Path (Join-Path $root '.git'))) { G init -q; G symbolic-ref HEAD refs/heads/main }
G config core.sshCommand $ssh
if ((G remote) -contains 'origin') { G remote set-url origin $Repo } else { G remote add origin $Repo }
G fetch -q origin main; if ($LASTEXITCODE -ne 0) { Say 'Fetching main failed.'; exit 1 }
G reset -q origin/main
$diff = G status --porcelain --untracked-files=no
if ($diff) { Say "Files here that differ from GitHub (GitHub's version is used): $(($diff | ForEach-Object { $_.Trim() }) -join ', ')" }
G reset -q --hard origin/main; if ($LASTEXITCODE -ne 0) { Say 'Could not match the folder to GitHub.'; exit 1 }
G branch -q --set-upstream-to=origin/main main
$head = (G rev-parse HEAD).Trim()
Say "This folder is now a clone of main at $($head.Substring(0, 7)): $((G log -1 --format=%s))"

# 4. restart on that version, then turn on auto-update
$node = (Get-Command node -ErrorAction SilentlyContinue).Source; if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }
& $node scripts\check.js; if ($LASTEXITCODE -ne 0) { Say 'The syntax check failed. Auto-update was not turned on.'; exit 1 }
$port = 8100; $m = Select-String -Path (Join-Path $root '.env') -Pattern '^\s*PORT\s*=\s*(\d+)' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($m) { $port = [int]$m.Matches[0].Groups[1].Value }
function Healthy { try { return (Invoke-RestMethod "http://localhost:$port/health" -TimeoutSec 5).app -eq 'telo-harness' } catch { return $false } }
if (Healthy) { Set-Content (Join-Path $root 'data\stop-now') 'stop'; for ($i = 0; $i -lt 8; $i++) { Start-Sleep -Seconds 1; if (-not (Healthy)) { break } } }
Stop-ScheduledTask -TaskName 'TELO Harness' -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2; Start-ScheduledTask -TaskName 'TELO Harness'
$up = $false; for ($i = 0; $i -lt 20; $i++) { Start-Sleep -Seconds 2; if (Healthy) { $up = $true; break } }
if (-not $up) { Say 'TELO Harness Inventory did not answer after the restart. Run server\windows\start.bat to see why.'; exit 1 }
Set-Content (Join-Path $root 'logs\live-commit') $head
Say "TELO Harness Inventory is running $($head.Substring(0, 7))."
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'install-auto-update.ps1')
if ($LASTEXITCODE -ne 0) { Say 'Turning on auto-update failed.'; exit 1 }
Say 'Auto-update is on: every push to main goes live within about 2 minutes (log: logs\auto-update.log).'
exit 0
