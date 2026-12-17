#!/bin/bash
# Builds the signed and notarized Mac installer (TELO-Harness-<version>.dmg).
# Run on a Mac, from the desktop folder:  npm run release:mac
# The first time, it walks you through saving your notarization details in the Mac's keychain.
set -euo pipefail
cd "$(dirname "$0")"
PROFILE="TELO-notary"
say() { printf '\n\033[1;32m==>\033[0m \033[1m%s\033[0m\n' "$1"; }
stop() { printf '\n\033[1;31mStopped:\033[0m %s\n' "$1"; exit 1; }

[ "$(uname)" = "Darwin" ] || stop "This only runs on a Mac."

say "Checking the tools"
command -v node >/dev/null || stop "Node.js isn't installed. Get the LTS version from nodejs.org, then run this again."
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ] || stop "Node.js 20 or newer is needed (you have $(node -v))."
xcode-select -p >/dev/null 2>&1 || stop "Apple's command line tools aren't installed. Run: xcode-select --install"

say "Looking for your Developer ID Application certificate"
CERT=$(security find-identity -v -p codesigning | grep -m1 "Developer ID Application" || true)
if [ -z "$CERT" ]; then
  cat <<'EOF'

No "Developer ID Application" certificate is in your keychain. To make one:
  1. Open Xcode → Settings → Accounts, and add your Apple ID if it isn't there.
  2. Select your team, click Manage Certificates, then + → Developer ID Application.
     (Only the account holder or an admin of the team can create this one.)
  3. Run this again.
An "Apple Distribution" or "Apple Development" certificate is not the same thing: those are for TestFlight and testing.
EOF
  exit 1
fi
TEAM=$(echo "$CERT" | sed -E 's/.*\(([A-Z0-9]{10})\)".*/\1/')
echo "Found: $(echo "$CERT" | sed -E 's/^ *[0-9]+\) [0-9A-F]+ //')"

say "Checking the notarization details in your keychain"
if ! xcrun notarytool history --keychain-profile "$PROFILE" >/dev/null 2>&1; then
  cat <<EOF

The first time, Apple needs three things, which are saved in your keychain (not in any file):
  - Your Apple ID email
  - An app-specific password: make one at https://account.apple.com → Sign-In and Security → App-Specific Passwords
  - Your team ID: $TEAM
EOF
  xcrun notarytool store-credentials "$PROFILE" --team-id "$TEAM" || stop "The details weren't saved. Check the Apple ID and app-specific password, then run this again."
fi
export APPLE_KEYCHAIN_PROFILE="$PROFILE"
export APPLE_TEAM_ID="$TEAM"

say "Installing the build tools (first time only)"
npm install --no-audit --no-fund

VERSION=$(node -p 'require("./package.json").version')
say "Building, signing and notarizing TELO Harness Inventory $VERSION (this takes several minutes)"
npm run dist:mac

DMG="dist/TELO-Harness-$VERSION.dmg"
[ -f "$DMG" ] || stop "The build finished but $DMG wasn't made. Scroll up for the error."

say "Checking the result with Apple's tools"
APP=$(ls -d dist/mac-universal/*.app 2>/dev/null | head -1)
[ -n "$APP" ] && spctl --assess --type execute -vv "$APP"
xcrun stapler validate "$APP" || stop "The app isn't notarized. Scroll up for the error."

say "Done: $DMG ($(du -h "$DMG" | cut -f1))"
echo "Next: copy it into the downloads folder of TELO Harness Inventory on the server so it shows on the download page."
open -R "$DMG"
