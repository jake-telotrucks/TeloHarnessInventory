/* The download page (/download), bar for bar with TELO Parts' (web/download.html and the pictures in web/download/), and the desktop app installers:
   the newest TELO-Harness-Setup-<version>.exe and TELO-Harness-<version>.dmg in DOWNLOADS_DIR (default: downloads/ in the app folder).
   The desktop apps ask /download/latest.json for updates and check a downloaded installer's sha512 before running it, so installers
   are only ever added at the host PC, by copying a file into that folder. Nothing can be uploaded through the site. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..', '..');
const dir = () => path.resolve(ROOT, process.env.DOWNLOADS_DIR || 'downloads');

function installers() {
  const D = dir(); let names = []; try { names = fs.readdirSync(D); } catch (e) { return {}; }
  const ver = n => (n.match(/(\d+)\.(\d+)\.(\d+)/) || [0, 0, 0, 0]).slice(1).map(Number);
  const newest = re => names.filter(n => re.test(n)).sort((a, b) => { const x = ver(a), y = ver(b); return (y[0] - x[0]) || (y[1] - x[1]) || (y[2] - x[2]); })[0];
  /* .adhoc next to a .dmg: signed without TELO's Developer ID, so each Mac asks once (Open Anyway) */
  const info = n => { if (!n) return null; const file = path.join(D, n); return { name: n, file, size: fs.statSync(file).size, version: ver(n).join('.'), adhoc: fs.existsSync(file + '.adhoc') }; };
  const out = {}, w = info(newest(/^TELO-Harness-Setup-\d+\.\d+\.\d+\.exe$/)), m = info(newest(/^TELO-Harness-\d+\.\d+\.\d+\.dmg$/));
  if (w) out.win = w; if (m) out.mac = m;
  return out;
}
/* sha512 of each installer, worked out once per file */
const hashCache = new Map();
function sha512Of(f) {
  const key = f.file + ':' + f.size + ':' + fs.statSync(f.file).mtimeMs;
  if (!hashCache.has(key)) hashCache.set(key, new Promise((ok, fail) => { const h = crypto.createHash('sha512'); fs.createReadStream(f.file).on('data', d => h.update(d)).on('end', () => ok(h.digest('base64'))).on('error', fail); }));
  return hashCache.get(key);
}
async function latestJson() { const out = {}; for (const [k, f] of Object.entries(installers())) out[k] = { name: f.name, size: f.size, version: f.version, adhoc: f.adhoc, sha512: await sha512Of(f) }; return out; }
/* what the page may see: name, size and version, not where the file is on this PC */
const pub = () => Object.fromEntries(Object.entries(installers()).map(([k, { name, size, version, adhoc }]) => [k, { name, size, version, adhoc }]));

/* the TELO wordmark (mark + letters), the same geometry as TELO Parts */
const LOGO_SVG = (() => {
  const r = [[155, 0, 153, 89], [155, 89, 64, 151], [0, 43, 132, 89], [89, 132, 43, 131], [89, 263, 86, 45], [439, 45, 267, 43], [547, 88, 48, 175], [730, 45, 48, 218], [730, 45, 223, 43], [730, 132, 223, 43], [730, 220, 223, 43], [996, 45, 48, 218], [996, 220, 241, 43]];
  const pill = (x, y, w, h) => { const q = h / 2; return `M${x + q} ${y}H${x + w - q}A${q} ${q} 0 0 1 ${x + w - q} ${y + h}H${x + q}A${q} ${q} 0 0 1 ${x + q} ${y}Z`; };
  return `<svg class="logo" viewBox="0 0 1532 308" role="img" aria-label="TELO"><path fill="currentColor" d="${r.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h${-w}z`).join('')}"/><path fill="currentColor" fill-rule="evenodd" d="${pill(1243, 45, 289, 218)}${pill(1291, 93, 193, 122)}"/></svg>`;
})();

/* answers /download…; returns false when the address isn't one of them */
/* net: the address other computers use (server.js netInfo), shown on the page as the link to share */
async function handle(req, res, p, send, net = {}) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (p === '/download') { send(res, 200, fs.readFileSync(path.join(ROOT, 'web', 'download.html'), 'utf8').replace('{{LOGO}}', () => LOGO_SVG).replace('{{FILES}}', () => JSON.stringify(pub()).replace(/</g, '\\u003c')).replace('{{NET}}', () => JSON.stringify({ url: net.url || '' }).replace(/</g, '\\u003c')), 'text/html; charset=utf-8'); return true; }
  /* the page's pictures: the TELO truck, the design sketches behind the page, and the app icon */
  const asset = p.match(/^\/download\/(truck|sketches-1|sketches-2)\.webp$|^\/download\/(app-icon)\.png$/);
  if (asset) { const f = path.join(ROOT, 'web', 'download', asset[1] ? asset[1] + '.webp' : 'app-icon.png'); if (!fs.existsSync(f)) return false; send(res, 200, fs.readFileSync(f), asset[1] ? 'image/webp' : 'image/png', { 'cache-control': 'max-age=86400' }); return true; }
  if (p === '/download/latest.json') { send(res, 200, await latestJson()); return true; }
  if (p === '/download/windows' || p === '/download/mac') {
    const f = installers()[p.endsWith('mac') ? 'mac' : 'win']; if (!f) { send(res, 404, { error: 'That installer is not available yet.' }); return true; }
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': f.size, 'content-disposition': `attachment; filename="${f.name}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' });
    if (req.method === 'HEAD') res.end(); else fs.createReadStream(f.file).pipe(res);
    return true;
  }
  return false;
}
module.exports = { handle, installers };
