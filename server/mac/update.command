#!/bin/bash
# Updates the live site on a Mac host to the latest version from Git, then restarts it. Data and .env are not touched.
cd "$(dirname "$0")/../.." || exit 1
set -e
BEFORE=$(git rev-parse HEAD)
git pull --ff-only
npm run check || { git reset --quiet --hard "$BEFORE"; echo "Syntax check failed. Staying on the old version."; exit 1; }
npm test || { git reset --quiet --hard "$BEFORE"; echo "Tests failed. Staying on the old version."; exit 1; }
npm install --omit=dev --no-audit --no-fund
node scripts/backup.js
launchctl kickstart -k "gui/$(id -u)/com.telotrucks.harness" && echo "Done. The new version is live."
