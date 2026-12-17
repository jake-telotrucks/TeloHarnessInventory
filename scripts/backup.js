/* Backs up TELO Harness Inventory' data (data/db.json) to data/backups/db-<date>-<time>.json and keeps the newest 30.
   To restore: stop the server, copy a db-*.json back to data/db.json, start it again.
   Run nightly by the backup task (server/windows/install-service.ps1 or server/mac/install-service.command) and before every update.
   npm run backup    a backup now */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
require('../server/lib/env').loadEnv(ROOT);
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const src = path.join(DATA, 'db.json'), dir = path.join(DATA, 'backups'), KEEP = 30;
try {
  if (!fs.existsSync(src)) { console.log('No data yet (data/db.json), nothing to back up.'); process.exit(0); }
  const d = new Date(), p = v => String(v).padStart(2, '0');
  const file = path.join(dir, `db-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.json`);
  fs.mkdirSync(dir, { recursive: true });
  const raw = fs.readFileSync(src, 'utf8'); JSON.parse(raw);   // only keep a backup that is whole, valid data
  fs.writeFileSync(file, raw);
  const old = fs.readdirSync(dir).filter(n => /^db-\d{4}-\d{2}-\d{2}-\d{6}\.json$/.test(n)).sort().reverse().slice(KEEP);
  for (const n of old) fs.unlinkSync(path.join(dir, n));
  console.log(`Backed up to ${path.relative(ROOT, file)} (${Math.round(raw.length / 1024)} KB)${old.length ? `, removed ${old.length} old` : ''}`);
} catch (e) { console.error('Backup failed:', e.message); process.exit(1); }
