# Keeps the live site in step with GitHub (the same system as TELO Parts). If main has a new commit, it pulls it, installs
# packages, checks it, runs the tests, backs up the data and restarts TELO Harness. If any step fails, the last good version stays live.
# Runs every 2 minutes as SYSTEM from the "TELO Harness auto-update" task (see install-auto-update.ps1),
# fetching with the live folder's read-only deploy key. Log: logs\auto-update.log
#   logs\live-commit  the version that last went live (so a run that stopped halfway is noticed and finished or undone)
#   logs\bad-commit   a version that failed, so it isn't tried again every 2 minutes; the next push is tried as normal
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $root
$logDir = Join-Path $root 'logs'; New-Item -ItemType Directory -Force $logDir | Out-Null
$log  = Join-Path $logDir 'auto-update.log'
$lock = Join-Path $logDir 'auto-update.lock'
$liveFile = Join-Path $logDir 'live-commit'
$badFile  = Join-Path $logDir 'bad-commit'
function Log($m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m" | Add-Content -Encoding utf8 $log }
$node = (Get-Command node -ErrorAction SilentlyContinue).Source; if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }
$gitx = (Get-Command git -ErrorAction SilentlyContinue).Source;  if (-not $gitx) { $gitx = 'C:\Program Files\Git\cmd\git.exe' }
$npm  = Join-Path (Split-Path $node) 'npm.cmd'
$env:Path = "$(Split-Path $node);$(Split-Path $gitx);$env:Path"
# SYSTEM doesn't own the folder, so tell Git it's safe to use
function G { & $gitx -c "safe.directory=$($root -replace '\\','/')" @args }

# one run at a time
if ((Test-Path $lock) -and (Get-Item $lock).LastWriteTime -gt (Get-Date).AddMinutes(-15)) { exit 0 }
Set-Content $lock $PID

function Port { $p = 8100; $m = Select-String -Path (Join-Path $root '.env') -Pattern '^\s*PORT\s*=\s*(\d+)' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($m) { $p = [int]$m.Matches[0].Groups[1].Value }; return $p }
function Healthy { try { return (Invoke-WebRequest "http://localhost:$(Port)/health" -UseBasicParsing -TimeoutSec 5).StatusCode -eq 200 } catch { return $false } }
function Restart-Live {
  if (-not (Get-ScheduledTask -TaskName 'TELO Harness' -ErrorAction SilentlyContinue)) { Log 'The "TELO Harness" task is not installed, so the server was not restarted. Run install-service.ps1.'; return $true }
  # ask the server to save and stop by itself first (stopping the task kills it without saving the last changes and emails)
  if (Healthy) { Set-Content (Join-Path $root 'data\stop-now') 'stop'; for ($i = 0; $i -lt 8; $i++) { Start-Sleep -Seconds 1; if (-not (Healthy)) { break } } }
  Stop-ScheduledTask -TaskName 'TELO Harness' -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2
  Start-ScheduledTask -TaskName 'TELO Harness'
  for ($i = 0; $i -lt 15; $i++) { Start-Sleep -Seconds 2; if (Healthy) { return $true } }
  return $false
}
# packages for the code now in the folder (npm ci never rewrites package-lock.json)
function Packages { & $npm ci --omit=dev --no-audit --no-fund 2>&1 | Out-Null; return $LASTEXITCODE -eq 0 }

$good = $null; $restarted = $false; $deps = $null
try {
  # the server must be running, whether or not GitHub can be reached. Something outside the app can stop it (an IT patch
  # that updates Node.js closes every node.exe), and the task only restarts it after a crash. Two checks 30 seconds apart,
  # so a server that is just starting up is left alone.
  if (-not (Healthy)) { Start-Sleep -Seconds 30; if (-not (Healthy)) { Log 'The server was not running. Starting it again.'; if (Restart-Live) { Log 'Server running again.' } else { Log 'The server did not start. Check logs.' } } }

  $here = (G rev-parse HEAD).Trim()
  $good = if (Test-Path $liveFile) { (Get-Content $liveFile -TotalCount 1).Trim() } else { $here }
  if (-not (Test-Path $liveFile)) { Set-Content $liveFile $here }

  G fetch --quiet origin main
  if ($LASTEXITCODE -ne 0) { Log 'Could not reach GitHub. Will try again in 2 minutes.'; $good = $null; exit 0 }
  $there = (G rev-parse origin/main).Trim()
  $bad = if (Test-Path $badFile) { (Get-Content $badFile -TotalCount 1).Trim() } else { '' }
  # nothing new (or only the version that already failed): leave things as they are
  if ($there -eq $good -and $here -eq $good) { $good = $null; exit 0 }
  if ($there -eq $bad -and $here -eq $good) { $good = $null; exit 0 }
  $short = $there.Substring(0, 7)
  if ($here -ne $good) { Log "The last update stopped halfway (on $($here.Substring(0, 7))). Finishing it now." }
  Log "New version $short found: $((G log -1 --format=%s origin/main))"

  $deps = G diff --name-only $good $there -- package.json package-lock.json
  G reset --quiet --hard $there
  if ($LASTEXITCODE -ne 0) { Log 'Could not update the live folder. Nobody should edit it by hand.'; exit 1 }
  $fail = $null
  if ($deps -and -not (Packages)) { $fail = 'Installing packages failed' }
  # what a failed check or test printed is kept in logs\last-failure.log, so the reason can be read
  $failLog = Join-Path $logDir 'last-failure.log'
  if (-not $fail) { $out = & $npm run check 2>&1; if ($LASTEXITCODE -ne 0) { $fail = 'Syntax check failed'; $out | Out-File -Encoding utf8 $failLog } }
  if (-not $fail) { $out = & $npm test 2>&1; if ($LASTEXITCODE -ne 0) { $fail = 'Tests failed'; $out | Out-File -Encoding utf8 $failLog } }
  if ($fail) {
    Log "$fail for $short. Staying on the last good version. It won't be tried again until the next push. (What it printed: logs\last-failure.log)"
    Set-Content $badFile $there; exit 1   # the finally block puts back the last good version
  }

  # a backup before every update, but not more than one an hour (so the 30 kept backups aren't all from one busy afternoon)
  $bdir = Join-Path $root 'data\backups'
  $last = Get-ChildItem $bdir -Filter 'db-*.json' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $last -or $last.LastWriteTime -lt (Get-Date).AddHours(-1)) { & $node scripts\backup.js | Out-Null; if ($LASTEXITCODE -ne 0) { Log 'Backup failed (the update went ahead).' } }

  $restarted = $true
  if (Restart-Live) { Set-Content $liveFile $there; $good = $null; Log "Live: $short" }
  else { Log "The server did not come back after updating to $short. Going back to the last good version."; Set-Content $badFile $there }
} catch {
  Log "The update stopped with an error: $($_.Exception.Message). Going back to the last good version."
} finally {
  # anything that didn't finish (a failed step, an error) goes back to the last version that was live
  if ($good -and (G rev-parse HEAD).Trim() -ne $good) {
    G reset --quiet --hard $good
    if ($deps -and -not (Packages)) { Log 'Reinstalling packages for the last good version failed.' }
    # the running server only needs a restart if this run had already restarted it on the new version
    if ($restarted) { if (Restart-Live) { Log "Back on $($good.Substring(0, 7))." } else { Log 'The server did not start after going back. Check logs.' } } else { Log "Back on $($good.Substring(0, 7))." }
  }
  Remove-Item $lock -ErrorAction SilentlyContinue
}
