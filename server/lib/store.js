/* The local store: one JSON file (data/db.json), kept in memory and saved shortly after each change (the same store as TELO PM).
   Saves go to a temp file first (flushed to disk) and are then renamed, so a power cut never leaves a half-written file.
   A save that fails (Windows can lock db.json for a moment: a backup, antivirus) is retried, never crashing the server.
   If db.json can't be read at start, the newest good backup in data/backups is loaded instead of starting empty.
   Collections: parts (one per part number: qty, bin), bins, log (Activity, with what each change replaced so Undo works),
   people, private (access levels), meta (sessions, settings). */
'use strict';
const fs = require('fs'), path = require('path');

const KINDS = ['parts', 'bins', 'log', 'people', 'private', 'meta'];
let file = '', db = null, timer = null, version = 0, failures = 0;

function open(dir) {
  fs.mkdirSync(dir, { recursive: true });
  file = path.join(dir, 'db.json');
  db = {};
  if (fs.existsSync(file)) {
    try { db = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e) {
      const bad = file + '.broken-' + Date.now(); fs.copyFileSync(file, bad);
      console.error('The store could not be read; a copy was kept at', bad); db = fromBackup(dir) || {};
    }
  }
  for (const k of KINDS) if (!db[k] || typeof db[k] !== 'object') db[k] = {};
  version = db.meta.version || 1;
  return db;
}
/* the newest backup that reads as valid data (scripts/backup.js writes them), or null */
function fromBackup(dir) {
  const bdir = path.join(dir, 'backups'); if (!fs.existsSync(bdir)) return null;
  for (const n of fs.readdirSync(bdir).filter(n => /^db-\d{4}-\d{2}-\d{2}-\d{6}\.json$/.test(n)).sort().reverse()) {
    try { const d = JSON.parse(fs.readFileSync(path.join(bdir, n), 'utf8')); if (d && d.meta) { console.error('Loaded the backup', n, 'instead.'); return d; } } catch (e) { /* try an older one */ }
  }
  return null;
}
function save() { clearTimeout(timer); timer = setTimeout(flush, 250); }
function flush() {
  clearTimeout(timer); timer = null; if (!db) return;
  db.meta.version = version;
  const tmp = file + '.tmp';
  try {
    const fd = fs.openSync(tmp, 'w'); try { fs.writeSync(fd, JSON.stringify(db)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file); failures = 0;
  } catch (e) {
    failures++; console.error(new Date().toISOString(), `Saving data failed (${e.code || e.message}); trying again.`);
    if (!timer) timer = setTimeout(flush, Math.min(30000, 1000 * failures));   // the data stays in memory meanwhile
  }
}
/* every change bumps the version: open pages ask for it every few seconds and reload their data when it moved */
function changed() { version++; save(); }

const all = kind => Object.values(db[kind]);
const get = (kind, id) => db[kind][id] || null;
function put(kind, id, rec, quiet) { db[kind][id] = rec; if (quiet) save(); else changed(); return rec; }
function del(kind, id, quiet) { const had = !!db[kind][id]; delete db[kind][id]; if (had) { if (quiet) save(); else changed(); } return had; }
const meta = (k, v) => { if (v === undefined) return db.meta[k]; db.meta[k] = v; save(); return v; };

module.exports = { open, flush, all, get, put, del, meta, changed, version: () => version };
