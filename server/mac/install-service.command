#!/bin/bash
# Double-click (or run in Terminal) to make TELO Harness start whenever this Mac starts, and back up nightly at 2:00.
cd "$(dirname "$0")/../.." || exit 1
DIR="$(pwd)"; NODE="$(command -v node)"
if [ -z "$NODE" ]; then echo "Node.js is not installed. Install it from https://nodejs.org first."; exit 1; fi
mkdir -p "$HOME/Library/LaunchAgents" "$DIR/logs"
cat > "$HOME/Library/LaunchAgents/com.telotrucks.harness.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.telotrucks.harness</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>server/server.js</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$DIR/logs/server.log</string><key>StandardErrorPath</key><string>$DIR/logs/server.log</string>
</dict></plist>
PLIST
cat > "$HOME/Library/LaunchAgents/com.telotrucks.harness.backup.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.telotrucks.harness.backup</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>scripts/backup.js</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>2</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$DIR/logs/backup.log</string><key>StandardErrorPath</key><string>$DIR/logs/backup.log</string>
</dict></plist>
PLIST
launchctl unload "$HOME/Library/LaunchAgents/com.telotrucks.harness.plist" 2>/dev/null
launchctl load "$HOME/Library/LaunchAgents/com.telotrucks.harness.plist"
launchctl unload "$HOME/Library/LaunchAgents/com.telotrucks.harness.backup.plist" 2>/dev/null
launchctl load "$HOME/Library/LaunchAgents/com.telotrucks.harness.backup.plist"
echo "TELO Harness will now start by itself. Log: $DIR/logs/server.log"
