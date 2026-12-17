# Puts new desktop app installers on the download page by itself, so the apps update like any other app:
#   a change to desktop\ is pushed -> GitHub builds the installers into the release app-v<version> (.github\workflows)
#   -> this script downloads them into downloads\ -> the installed apps find them in /download/latest.json and update.
# It takes the newest app-v release's TELO-Harness-Setup-<version>.exe and TELO-Harness-<version>.dmg when downloads\ doesn't
# have them yet, checks each against GitHub's size and sha256, and only then puts it in place (an .adhoc marker goes with
# a Mac installer built without an Apple certificate). Older installers are left where they are.
# The repository is private, so it reads GitHub with this PC's saved GitHub sign-in for jake-telotrucks: it runs as Jake
# from the "TELO Harness push" task (C:\TELO\push-telo-harness.ps1), at most every 5 minutes. Log: logs\fetch-installers.log
param([string]$Repo = 'jake-telotrucks/TeloHarnessInventory', [string]$User = 'jake-telotrucks', [int]$EveryMinutes = 5)
$ErrorActionPreference = 'Continue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$dl = Join-Path $root 'downloads'; New-Item -ItemType Directory -Force $dl | Out-Null
$logDir = Join-Path $root 'logs'; New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir 'fetch-installers.log'; $stamp = Join-Path $logDir 'fetch-installers.last'
function Log($m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $m" | Add-Content -Encoding utf8 $log }
if ((Test-Path $stamp) -and (Get-Item $stamp).LastWriteTime -gt (Get-Date).AddMinutes(-$EveryMinutes)) { exit 0 }
Set-Content $stamp (Get-Date -Format o)

# this PC's GitHub sign-in (Git Credential Manager), never asking anyone
$gitx = (Get-Command git -ErrorAction SilentlyContinue).Source; if (-not $gitx) { $gitx = 'C:\Program Files\Git\cmd\git.exe' }
$env:GCM_INTERACTIVE = 'never'; $env:GIT_TERMINAL_PROMPT = '0'
$in = [IO.Path]::GetTempFileName(); [IO.File]::WriteAllText($in, "protocol=https`nhost=github.com`nusername=$User`n`n")
$cred = cmd /c "`"$gitx`" credential fill < `"$in`" 2>nul"; Remove-Item $in -ErrorAction SilentlyContinue
$tok = (($cred | Where-Object { $_ -like 'password=*' } | Select-Object -First 1) -replace '^password=', '').Trim()
if (-not $tok) { Log "No saved GitHub sign-in for $User on this PC, so new installers can't be fetched."; exit 1 }
$h = @{ Authorization = "Bearer $tok"; 'User-Agent' = 'telo-harness-fetch'; Accept = 'application/vnd.github+json' }

try { $rels = Invoke-RestMethod "https://api.github.com/repos/$Repo/releases?per_page=20" -Headers $h -TimeoutSec 30 }
catch { Log "Could not read the GitHub releases: $($_.Exception.Message)"; exit 1 }
$ver = { param($t) $m = [regex]::Match($t, '^app-v(\d+)\.(\d+)\.(\d+)$'); if ($m.Success) { [int]$m.Groups[1].Value * 1000000 + [int]$m.Groups[2].Value * 1000 + [int]$m.Groups[3].Value } else { -1 } }
$rel = $rels | Where-Object { -not $_.draft -and (& $ver $_.tag_name) -ge 0 } | Sort-Object { & $ver $_.tag_name } -Descending | Select-Object -First 1
if (-not $rel) { exit 0 }

$curl = Join-Path $env:SystemRoot 'System32\curl.exe'
function Fetch($asset, $to) {
  # GitHub sends the file from its storage: curl follows that and does not pass the sign-in on to it
  & $curl -sSfL --max-time 900 -H "Authorization: Bearer $tok" -H 'Accept: application/octet-stream' -H 'User-Agent: telo-harness-fetch' -o $to $asset.url 2>&1 | Out-Null
  return ($LASTEXITCODE -eq 0 -and (Test-Path $to))
}
foreach ($a in $rel.assets) {
  if ($a.name -notmatch '^TELO-Harness-(Setup-)?\d+\.\d+\.\d+\.(exe|dmg)$') { continue }
  $dest = Join-Path $dl $a.name
  if ((Test-Path $dest) -and (Get-Item $dest).Length -eq $a.size) { continue }
  $part = "$dest.part"; Remove-Item $part -ErrorAction SilentlyContinue
  Log "New installer on GitHub ($($rel.tag_name)): $($a.name), $([math]::Round($a.size / 1MB)) MB. Downloading."
  if (-not (Fetch $a $part)) { Log "Downloading $($a.name) failed. Trying again in $EveryMinutes minutes."; Remove-Item $part -ErrorAction SilentlyContinue; continue }
  if ((Get-Item $part).Length -ne $a.size) { Log "$($a.name) came down the wrong size. Not used."; Remove-Item $part; continue }
  if ($a.digest -match '^sha256:([0-9a-f]{64})$') {
    if ((Get-FileHash $part -Algorithm SHA256).Hash.ToLower() -ne $Matches[1]) { Log "$($a.name) doesn't match GitHub's sha256. Not used."; Remove-Item $part; continue }
  }
  if ($a.name -like '*.dmg') {
    # signing.txt says how the Mac build was signed: "adhoc" means each Mac approves it once, which the download page explains
    $sig = $rel.assets | Where-Object { $_.name -eq 'signing.txt' } | Select-Object -First 1; $kind = ''
    if ($sig) { $t = [IO.Path]::GetTempFileName(); if (Fetch $sig $t) { $kind = (Get-Content $t -Raw).Trim() }; Remove-Item $t -ErrorAction SilentlyContinue }
    if ($kind -eq 'adhoc' -or -not $sig) { New-Item -ItemType File -Force "$dest.adhoc" | Out-Null } else { Remove-Item "$dest.adhoc" -ErrorAction SilentlyContinue }
  }
  Move-Item -Force $part $dest
  Log "On the download page: $($a.name). Installed apps update to it by themselves."
}
exit 0
