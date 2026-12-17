/* Checks the PI Harness Master Doc reader and sync, with no network: builds a small .xlsx the way Google exports one
   (numbers like 1.2065425E7, shared strings, a BOM tab, a tab that is not a BOM), then runs a real server on a throwaway
   data folder that reads it from MASTER_SHEET_FILE. Run: node scripts/test-master.js (part of npm test). */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn } = require('child_process');
const master = require('../server/lib/master');
const ROOT = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'telo-harness-master-'));

/* ---------- a tiny .xlsx: a zip of XML files (stored, not compressed) ---------- */
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = b => { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(files) {
  const parts = [], dir = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text), nm = Buffer.from(name), c = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(c, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nm.length, 26);
    const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt32LE(c, 16); d.writeUInt32LE(data.length, 20); d.writeUInt32LE(data.length, 24); d.writeUInt16LE(nm.length, 28); d.writeUInt32LE(off, 42);
    parts.push(h, nm, data); dir.push(d, nm); off += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(dir.length / 2, 8); e.writeUInt16LE(dir.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function xlsx(tabs) {
  const shared = [], si = s => { let i = shared.indexOf(s); if (i < 0) { i = shared.length; shared.push(s); } return i; };
  const col = i => String.fromCharCode(65 + i), files = {};
  Object.entries(tabs).forEach(([name, rows], t) => {
    files[`xl/worksheets/sheet${t + 1}.xml`] = `<worksheet><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => v === '' ? '' : typeof v === 'number' || /^\d\.\d+E\d+$/.test(v) ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="s"><v>${si(v)}</v></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  files['xl/workbook.xml'] = `<workbook xmlns:r="r"><sheets>${Object.keys(tabs).map((n, t) => `<sheet state="visible" name="${esc(n)}" sheetId="${t + 1}" r:id="rId${t + 5}"/>`).join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels'] = `<Relationships>${Object.keys(tabs).map((n, t) => `<Relationship Id="rId${t + 5}" Type="worksheet" Target="worksheets/sheet${t + 1}.xml"/>`).join('')}</Relationships>`;
  files['xl/sharedStrings.xml'] = `<sst>${shared.map(s => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`;
  return zip(files);
}
const HEAD = ['Telo PN', 'ID #', 'Connector #', 'Type', 'Manufacturer', 'Part Number', 'Description', 'For Part', 'Quantity', 'Cost Per', 'Cost Total', 'Status', 'Draco Status', 'Notes'];
const TABS = {
  Connectors: [['Part', 'Harness'], ['VCU', 'Instrument Panel']],
  'Netlist - Rear Bay': [['Wiring Rear Bay'], ['', 'J3', 'Part Number']],
  'BOM - Rear Bay ': [HEAD,
    ['', 1, 'J3', 'Connector', 'Hirschmann', '807-445-501', 'OBC 16-way connector', '', 1, 8.9499999999999993, '', 'In Stock', '', ''],
    ['', 11, 'J9, J113', 'Connector', 'Aptiv', '1.2065425E7', 'Metri-Pack 150 10-way - NACS inlet, trailer module', '', 2, 2.66, '', 'In Stock', '', ''],
    ['', 19, 'J54', 'Connector', 'Molex', '33472-0606', 'MX150 6-way sealed receptacle - tailgate pass-through', '', 1, '', '', 'In cart', '', 'digikey - 0334720705'],
    ['', 29, 'J218', 'Connector', 'Telo-Supplied', 'Telo-Supplied', 'Parking brake controller connector', '', 1, '', '', 'In Stock', '', ''],
    ['', 30, '', 'Seal', '', 'TBD', 'MLK 1.2 single-wire seal', '', 4, '', '', 'Need PN', '', '']],
  'BOM - Front Door': [HEAD,
    ['', 402, 'J34', 'Connector', 'Aptiv', '1.2065425E7', 'Metri-Pack 150 10-way - front window switch', '', 1, 2.66, '', 'In Stock', '', ''],
    ['', 403, 'J35', 'Plug', 'Bosch', '1 928 301 207', 'BTC cavity plug, green', '', 3, '', '', 'Order', '', '']]
};
const FILE = path.join(DATA, 'master.xlsx'); fs.writeFileSync(FILE, xlsx(TABS));

/* ---------- the reader on its own ---------- */
const got = master.parseBoms(master.readXlsx(fs.readFileSync(FILE)));
assert.deepStrictEqual(got.harnesses.map(h => h.h), ['Rear Bay', 'Front Door'], 'only BOM tabs, names trimmed');
assert.strictEqual(got.parts.length, 4, 'four real part numbers');
const mp = got.parts.find(p => p.key === '12065425');
assert.ok(mp && mp.pn === '12065425', 'a number Google wrote as 1.2065425E7 reads as 12065425');
assert.strictEqual(mp.perTruck, 3, 'quantities add up across harnesses'); assert.strictEqual(mp.desc, 'Metri-Pack 150 10-way', 'the shared part of the descriptions');
assert.deepStrictEqual(mp.used.map(u => u.h + ' ' + u.j + ' ' + u.q), ['Rear Bay J9, J113 2', 'Front Door J34 1']);
assert.strictEqual(got.parts.find(p => p.key === '807445501').cost, 8.95, 'cost rounded');
assert.deepStrictEqual(got.parts.find(p => p.key === '334720606').alts.map(a => a.key), ['334720705'], 'the Digi-Key number in Notes');
assert.deepStrictEqual(got.skipped.map(s => s.pn), ['Telo-Supplied', 'TBD'], 'rows with no part number yet are skipped');

/* ---------- the server reading it ---------- */
const PORT = 19000 + Math.floor(Math.random() * 800), ADMIN = 'jake@telotrucks.com', PASS = 'master-test-pass';
const env = { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ADMIN_EMAILS: ADMIN, ALLOWED_DOMAIN: 'telotrucks.com', TEAM_PASSWORD: PASS, MASTER_SHEET_ID: '', MASTER_SHEET_FILE: FILE, DOWNLOADS_DIR: path.join(DATA, 'dl'), APP_URL: '', GOOGLE_OAUTH_CLIENT_FILE: '', GOOGLE_OAUTH_WEB_CLIENT_FILE: '', DEMO: '0' };
const srv = spawn(process.execPath, [path.join(ROOT, 'server', 'server.js')], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
const done = code => { try { srv.kill(); } catch (e) { /* gone */ } setTimeout(() => { try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (e) { /* in use */ } process.exit(code); }, 300); };
function req(method, url, { body, cookie } = {}) {
  return new Promise((ok, no) => {
    const data = body !== undefined ? JSON.stringify(body) : null;
    const r = http.request({ host: '127.0.0.1', port: PORT, method, path: url, headers: { 'x-telo': '1', ...(cookie ? { cookie } : {}), ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}) } }, res => {
      const c = []; res.on('data', x => c.push(x)); res.on('end', () => { let b = Buffer.concat(c).toString('utf8'); try { b = JSON.parse(b); } catch (e) { /* not JSON */ } ok({ status: res.statusCode, headers: res.headers, body: b }); });
    });
    r.on('error', no); if (data) r.write(data); r.end();
  });
}
async function main() {
  for (let i = 0; i < 60; i++) { try { if ((await req('GET', '/health')).status === 200) break; } catch (e) { /* not up yet */ } await new Promise(r => setTimeout(r, 250)); }
  const ck = String((await req('POST', '/api/login', { body: { email: ADMIN, password: PASS } })).headers['set-cookie'][0]).split(';')[0];
  const before = (await req('GET', '/api/state', { cookie: ck })).body, partsBefore = before.parts.length;
  const qtyBefore = Object.fromEntries(before.parts.map(p => [p.pn, [p.qty, p.bin, p.desc]]));

  let r = await req('POST', '/api/master/sync', { cookie: ck, body: {} }); assert.strictEqual(r.status, 200, 'read by hand'); assert.ok(r.body.ok, 'read OK: ' + r.body.error);
  let s = (await req('GET', '/api/state', { cookie: ck })).body;
  assert.ok(s.master.ok && s.master.parts.length === 4 && s.master.skipped.length === 2, 'the state carries the master doc');
  const added = s.parts.filter(p => !(p.pn in qtyBefore));
  assert.deepStrictEqual(added.map(p => p.pn), ['1 928 301 207'], 'only parts the app had nowhere are added (807-445-501 is here already, 33472-0606 is here as 334720705)');
  for (const p of added) assert.ok(p.qty === 0 && p.counted === false && p.bin === '' && p.desc, 'added at 0, not counted, with a description');
  for (const p of s.parts) if (p.pn in qtyBefore) assert.deepStrictEqual([p.qty, p.bin, p.desc], qtyBefore[p.pn], 'parts already here are not changed: ' + p.pn);
  assert.ok(s.log.some(e => e.kind === 'sheet' && /Added 1 part from/.test(e.note) && !e.canUndo), 'one Activity entry for the added parts');

  /* reading again adds nothing; the Digi-Key number from Notes finds the part it is bought as */
  r = await req('POST', '/api/master/sync', { cookie: ck, body: {} }); s = (await req('GET', '/api/state', { cookie: ck })).body;
  assert.strictEqual(s.parts.length, partsBefore + 1, 'a second read adds nothing');
  r = await req('POST', '/api/op', { cookie: ck, body: { op: 'count', pn: '33472-0606', qty: 7 } });
  assert.strictEqual(r.status, 200, 'the master doc number finds the part kept under its Digi-Key number'); assert.strictEqual(r.body.parts[0].pn, '334720705');

  /* a part removed on purpose is not added back */
  r = await req('POST', '/api/op', { cookie: ck, body: { op: 'delpart', pn: '1 928 301 207' } }); assert.strictEqual(r.status, 200, 'remove');
  await req('POST', '/api/master/sync', { cookie: ck, body: {} }); s = (await req('GET', '/api/state', { cookie: ck })).body;
  assert.ok(!s.parts.some(p => p.pn === '1 928 301 207'), 'not added back after being removed');

  /* a sheet that can't be read keeps the last good details and says why */
  fs.writeFileSync(FILE, 'not a spreadsheet');
  r = await req('POST', '/api/master/sync', { cookie: ck, body: {} }); s = (await req('GET', '/api/state', { cookie: ck })).body;
  assert.ok(r.body.ok === false && s.master.ok === false && s.master.error && s.master.parts.length === 4, 'a bad read keeps the last good one');
  assert.ok(fs.readFileSync(path.join(DATA, 'master-sync.txt'), 'utf8').includes('failed'), 'the last read is written to the one-line log');
  console.log('Master doc OK: reader, sync, added parts, Notes numbers, removed parts, a bad read');
}
main().then(() => done(0), e => { console.error(e); console.error(log.slice(-2000)); done(1); });
