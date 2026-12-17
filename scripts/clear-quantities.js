/* Clears the inventory: every part's quantity goes to 0 and the part is marked "Not counted", ready for a fresh count.
   Clearing the inventory never removes parts: every part number stays, with its description, maker, type and bin.
   Run it ONLY while the server is stopped: the server keeps the data in memory and would save over this.
     1. stop the server (on the host PC: create an empty file data\stop-now; the server saves and stops within a second)
     2. node scripts/clear-quantities.js --by jake@telotrucks.com
     3. start it again (double-click server\windows\setup.bat)
   First it copies data/db.json to data/backups/db-before-clear-<date>-<time>.json (kept, never rotated away).
   It writes one Activity entry with what it replaced, so Undo on that entry in Activity puts every quantity back. */
'use strict';
const fs = require('fs'), path = require('path');
const store = require('../server/lib/store');
const ROOT = path.join(__dirname, '..');
require('../server/lib/env').loadEnv(ROOT);

const arg = n => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] || '' : ''; };
const DATA = path.resolve(ROOT, process.env.DATA_DIR || 'data');
const file = path.join(DATA, 'db.json');
if (!fs.existsSync(file)) { console.error('No data at', file); process.exit(1); }
if (fs.existsSync(path.join(DATA, 'stop-now'))) { console.error('data/stop-now is still there: the server has not stopped yet. Wait a few seconds and run this again.'); process.exit(1); }

const pad = n => String(n).padStart(2, '0'), d = new Date();
const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const bdir = path.join(DATA, 'backups'); fs.mkdirSync(bdir, { recursive: true });
const backup = path.join(bdir, `db-before-clear-${stamp}.json`); fs.copyFileSync(file, backup);

store.open(DATA);
const email = arg('by').toLowerCase(), person = email ? store.get('people', email) || store.all('people').find(p => p.email === email) : null;
const who = person ? person.name : 'TELO Harness Inventory';
const parts = store.all('parts'), hit = parts.filter(p => (p.qty || 0) !== 0 || p.counted);
const pieces = hit.reduce((s, p) => s + (p.qty || 0), 0);
if (!hit.length) { console.log(`Nothing to clear: all ${parts.length} parts are already at 0 and not counted. Backup kept at ${backup}`); process.exit(0); }

const ts = Date.now(), id = ts.toString(36) + Math.random().toString(36).slice(2, 5);
store.put('log', id, { id, ts, who, email: person ? person.email : '', kind: 'clear', pn: '', qty: pieces, bin: '',
  note: `Cleared the inventory: ${hit.length} part${hit.length === 1 ? '' : 's'} set to 0 (${pieces} piece${pieces === 1 ? '' : 's'}). All ${parts.length} part numbers kept.`,
  prevs: hit.map(p => ({ kind: 'parts', id: p.pn, doc: p })) }, true);
for (const p of hit) store.put('parts', p.pn, { ...p, qty: 0, counted: false, rev: id, updatedAt: ts, by: who }, true);
store.changed(); store.flush();

const after = store.all('parts');
console.log(`Cleared: ${hit.length} parts set to 0 (${pieces} pieces). Parts kept: ${after.length} of ${parts.length}. Pieces now: ${after.reduce((s, p) => s + (p.qty || 0), 0)}.`);
console.log(`Backup: ${backup}`);
console.log('Undo: Activity → the "Cleared" entry → Undo (while no part has been changed since).');
