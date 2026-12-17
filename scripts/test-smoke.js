/* End-to-end checks: starts a real server on a throwaway data folder (never the live data) and walks the main routes:
   sign-in, access levels, taking and adding pieces, counts, bins, part to bin, new parts, undo, and bad requests.
   Run: node scripts/test-smoke.js (part of npm test). */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'telo-harness-smoke-'));
const PORT = 18100 + Math.floor(Math.random() * 800), ADMIN = 'jake@telotrucks.com', PASS = 'smoke-test-pass';
/* stand-in installers in a throwaway downloads folder: two Windows versions (the newest is offered) and an ad-hoc signed Mac one */
const DL = path.join(DATA, 'downloads'); fs.mkdirSync(DL);
fs.writeFileSync(path.join(DL, 'TELO-Harness-Setup-1.0.0.exe'), 'old'); fs.writeFileSync(path.join(DL, 'TELO-Harness-Setup-1.10.2.exe'), 'the newest installer');
fs.writeFileSync(path.join(DL, 'TELO-Harness-1.2.0.dmg'), 'mac'); fs.writeFileSync(path.join(DL, 'TELO-Harness-1.2.0.dmg.adhoc'), ''); fs.writeFileSync(path.join(DL, 'notes.txt'), 'not an installer');
const env = { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ADMIN_EMAILS: ADMIN, ALLOWED_DOMAIN: 'telotrucks.com', TEAM_PASSWORD: PASS, DOWNLOADS_DIR: DL, APP_URL: '', GOOGLE_OAUTH_CLIENT_FILE: '', GOOGLE_OAUTH_WEB_CLIENT_FILE: '', DEMO: '0', MASTER_SHEET_ID: '', MASTER_SHEET_FILE: '' };
const srv = spawn(process.execPath, [path.join(ROOT, 'server', 'server.js')], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
const done = code => { try { srv.kill(); } catch (e) { /* gone */ } setTimeout(() => { try { fs.rmSync(DATA, { recursive: true, force: true }); } catch (e) { /* in use */ } process.exit(code); }, 300); };

function req(method, url, { body, cookie, csrf = true, raw } = {}) {
  return new Promise((ok, no) => {
    const data = raw != null ? raw : body !== undefined ? JSON.stringify(body) : null;
    const headers = { ...(csrf ? { 'x-telo': '1' } : {}), ...(cookie ? { cookie } : {}), ...(data != null ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}) };
    const r = http.request({ host: '127.0.0.1', port: PORT, method, path: url, headers }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => { let b = Buffer.concat(chunks).toString('utf8'); try { b = JSON.parse(b); } catch (e) { /* not JSON */ } ok({ status: res.statusCode, headers: res.headers, body: b }); });
    });
    r.on('error', no); if (data != null) r.write(data); r.end();
  });
}
const expect = (r, status, what) => assert.strictEqual(r.status, status, `${what}: got ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
const signIn = async mail => { const r = await req('POST', '/api/login', { body: { email: mail, password: PASS } }); expect(r, 200, 'sign in ' + mail); return String(r.headers['set-cookie'][0]).split(';')[0]; };

async function main() {
  for (let i = 0; i < 60; i++) { try { if ((await req('GET', '/health')).status === 200) break; } catch (e) { /* not up yet */ } await new Promise(r => setTimeout(r, 250)); }
  const h = await req('GET', '/health'); expect(h, 200, 'health'); assert.strictEqual(h.body.app, 'telo-harness'); assert.ok(Array.isArray(h.body.addrs) && h.body.port === PORT, 'health tells the desktop app where the server is');
  /* the app and its files; nothing outside web/ */
  const page = await req('GET', '/'); expect(page, 200, 'the page'); assert.ok(/TELO Harness Inventory/.test(page.body) && /noindex/.test(page.headers['x-robots-tag']), 'page and noindex');
  for (const f of ['/app.css', '/js/core.js', '/js/labels.js', '/js/packlists.js', '/js/scan.js', '/js/views.js', '/js/main.js', '/vendor/jsbarcode.min.js', '/vendor/jspdf.umd.min.js', '/assets/app-icon.png']) expect(await req('GET', f), 200, f);
  for (const f of ['/../package.json', '/%2e%2e/package.json', '/..%2fserver/server.js', '/js/', '/nope.js']) assert.notStrictEqual((await req('GET', f)).status, 200, 'must not serve ' + f);
  const rb = await req('GET', '/robots.txt'); expect(rb, 200, 'robots.txt'); assert.ok(rb.body.includes('Disallow: /'));
  expect(await req('POST', '/'), 405, 'POST to a page');
  /* the desktop app: the download page, the newest installers, and what the app checks before installing an update */
  const dp = await req('GET', '/download'); expect(dp, 200, 'download page'); assert.ok(dp.body.includes('TELO-Harness-Setup-1.10.2.exe') && !dp.body.includes('{{FILES}}') && !dp.body.includes(DL), 'download page lists the installers, not where they are');
  assert.ok(dp.body.includes('TELO Harness Inventory Desktop App') && dp.body.includes('<svg class="logo"') && !dp.body.includes('{{LOGO}}') && !dp.body.includes('{{NET}}') && /const NET=\{"url":"http:\/\/[^"]+:\d+"\}/.test(dp.body) && !dp.body.slice(dp.body.indexOf('<body>')).includes('TELO Parts'), 'the page is TELO Harness Inventory\' own');
  for (const f of ['/download/truck.webp', '/download/sketches-1.webp', '/download/sketches-2.webp', '/download/app-icon.png']) expect(await req('GET', f), 200, f);
  expect(await req('GET', '/download.html'), 302, 'the raw page is not served');
  const lj = await req('GET', '/download/latest.json'); expect(lj, 200, 'latest.json');
  assert.ok(lj.body.win.version === '1.10.2' && lj.body.win.size === 20 && lj.body.mac.version === '1.2.0' && lj.body.mac.adhoc === true && !('file' in lj.body.win), 'newest versions');
  assert.strictEqual(lj.body.win.sha512, require('crypto').createHash('sha512').update('the newest installer').digest('base64'), 'sha512 of the installer');
  const dw = await req('GET', '/download/windows'); expect(dw, 200, 'Windows installer'); assert.ok(dw.body === 'the newest installer' && /TELO-Harness-Setup-1\.10\.2\.exe/.test(dw.headers['content-disposition']));
  expect(await req('GET', '/download/mac'), 200, 'Mac installer'); expect(await req('GET', '/download/notes.txt'), 404, 'nothing else from the downloads folder'); expect(await req('GET', '/download/../.env'), 404, 'no way out of it');

  /* nobody signed in */
  const s0 = await req('GET', '/api/state'); expect(s0, 401, 'state without sign-in'); assert.ok(s0.body.config.password && !s0.body.config.google, 'sign-in options');
  expect(await req('POST', '/api/op', { body: { op: 'take', pn: 'AW12S' } }), 401, 'change without sign-in');
  expect(await req('POST', '/api/login', { body: { email: ADMIN, password: 'wrong' } }), 403, 'wrong password');
  expect(await req('POST', '/api/login', { body: { email: 'someone@gmail.com', password: PASS } }), 403, 'outside the domain');
  expect(await req('POST', '/api/login', { body: { email: ADMIN, password: PASS }, csrf: false }), 400, 'sign-in without the app header');
  expect(await req('POST', '/api/login/demo', { body: { email: ADMIN } }), 404, 'demo sign-in is off');
  expect(await req('POST', '/api/login/google', { body: { code: 'x', verifier: 'y', redirect: 'http://127.0.0.1:5555' } }), 503, 'Google sign-in from the app when it is not set up');

  const admin = await signIn(ADMIN), op = (b, c = admin) => req('POST', '/api/op', { body: b, cookie: c });
  const st = (await req('GET', '/api/state', { cookie: admin })).body;
  assert.ok(st.me.admin && st.me.canEdit, 'admin is admin');
  assert.strictEqual(st.parts.length, 233, 'the sheet\'s 233 part numbers are loaded');
  assert.ok(st.parts.every(p => p.bin === '' && p.counted === false && !('box' in p)), 'no box numbers, no bins, counts not confirmed');
  assert.strictEqual(st.bins.length, 0, 'no bins to start with');
  const part = async pn => (await req('GET', '/api/state', { cookie: admin })).body.parts.find(p => p.pn === pn);
  expect(await req('POST', '/api/op', { body: { op: 'take', pn: 'AW12S' }, cookie: admin, csrf: false }), 400, 'change without the app header');
  expect(await op({ op: 'nope' }), 400, 'unknown change'); expect(await op({ op: 'constructor' }), 400, 'not a change');
  expect(await req('POST', '/api/op', { raw: '{bad', cookie: admin }), 400, 'bad JSON');

  /* counts: set, take, add, never below zero */
  let r = await op({ op: 'count', pn: 'AW12S', qty: 12 }); expect(r, 200, 'count'); assert.ok(r.body.parts[0].qty === 12 && r.body.parts[0].counted === true && r.body.log[0].canUndo);
  expect(await op({ op: 'count', pn: 'AW12S', qty: -1 }), 400, 'negative count'); expect(await op({ op: 'count', pn: 'AW12S', qty: 'x' }), 400, 'count not a number');
  r = await op({ op: 'take', pn: 'AW12S' }); expect(r, 200, 'take one'); assert.strictEqual(r.body.parts[0].qty, 11);
  r = await op({ op: 'take', pn: 'AW12S', n: 50 }); expect(r, 200, 'take more than there are'); assert.strictEqual(r.body.parts[0].qty, 0); assert.strictEqual(r.body.log[0].qty, 11, 'only what was there');
  expect(await op({ op: 'take', pn: 'AW12S' }), 409, 'take from zero');
  r = await op({ op: 'take', pn: 'AW12S', dir: 'add', n: 3 }); expect(r, 200, 'add'); assert.strictEqual(r.body.parts[0].qty, 3);
  expect(await op({ op: 'take', pn: 'NOT-A-PART' }), 404, 'unknown part');
  /* a number written with dashes is the same part */
  r = await op({ op: 'take', pn: 'AT62-16-0122', dir: 'add' }); expect(r, 200, 'part number written with dashes'); assert.strictEqual(r.body.parts[0].pn, 'AT62160122');

  /* bins: a run, one with a name, codes like TELO Parts' */
  r = await op({ op: 'bins', acr: 'hb', from: 1, to: 12, name: 'Harness' }); expect(r, 200, 'make 12 bins'); assert.strictEqual(r.body.bins.length, 12);
  const mk = r.body.log[0].id;
  expect(await op({ op: 'bins', acr: 'HB', from: 1, to: 12 }), 409, 'bins that exist');
  r = await op({ op: 'bins', code: 'hb 12.3', name: 'Seals' }); expect(r, 200, 'one bin'); assert.strictEqual(r.body.bins[0].code, 'HB12.3');
  expect(await op({ op: 'bins', code: 'not a bin' }), 400, 'bad bin code'); expect(await op({ op: 'bins', acr: 'HB', from: 1, to: 900 }), 400, 'too many bins');
  expect(await op({ op: 'bins', code: 'PHR4' }), 409, 'a bin code that is a part number');
  r = await op({ op: 'bin', code: 'HB2', name: 'AT contacts' }); expect(r, 200, 'name a bin'); assert.strictEqual(r.body.bins[0].name, 'AT contacts');

  /* part to bin, moving, and taking out */
  r = await op({ op: 'tobin', pn: 'AW12S', bin: 'hb-1' }); expect(r, 200, 'part to bin'); assert.strictEqual(r.body.parts[0].bin, 'HB1');
  r = await op({ op: 'tobin', pn: 'AW12S', bin: 'HB1' }); assert.ok(r.body.same && !r.body.log.length, 'same bin changes nothing');
  expect(await op({ op: 'tobin', pn: 'AW12S', bin: 'ZZ9' }), 404, 'a bin that does not exist');
  expect(await op({ op: 'delbin', code: 'HB1' }), 409, 'a bin with parts stays');
  expect(await op({ op: 'undo', id: mk }), 409, 'undo making bins that now hold parts');
  r = await op({ op: 'tobin', pn: 'AW12S', bin: 'HB2' }); const mv = r.body.log[0].id; assert.strictEqual(r.body.parts[0].bin, 'HB2');
  expect(await op({ op: 'delbin', code: 'HB1' }), 200, 'an empty bin goes');

  /* new parts and details */
  r = await op({ op: 'part', pn: 'NEW-100', qty: 40, bin: 'HB3', desc: 'A new terminal', maker: 'TE' }); expect(r, 200, 'new part'); assert.ok(r.body.parts[0].qty === 40 && r.body.parts[0].bin === 'HB3' && r.body.parts[0].counted);
  expect(await op({ op: 'part', pn: 'new100' }), 409, 'the same number written another way');
  expect(await op({ op: 'part', pn: 'HB3' }), 409, 'a part number that is a bin code');
  expect(await op({ op: 'part', pn: '<script>' }), 400, 'bad part number');
  r = await op({ op: 'part', pn: 'NEW-100', desc: 'Renamed' }); expect(r, 200, 'edit'); assert.ok(r.body.parts[0].desc === 'Renamed' && r.body.parts[0].qty === 40);
  r = await op({ op: 'delpart', pn: 'NEW-100' }); expect(r, 200, 'remove part'); assert.deepStrictEqual(r.body.gone, [{ kind: 'parts', id: 'NEW-100' }]);
  r = await op({ op: 'undo', id: r.body.log[0].id }); expect(r, 200, 'undo removing'); assert.strictEqual((await part('NEW-100')).desc, 'Renamed');

  /* undo: the latest change to a part only, once */
  r = await op({ op: 'take', pn: 'AW12S' }); const tk = r.body.log[0].id; assert.strictEqual(r.body.parts[0].qty, 2);
  expect(await op({ op: 'undo', id: mv }), 409, 'undo an older change first');
  r = await op({ op: 'undo', id: tk }); expect(r, 200, 'undo the take'); assert.strictEqual(r.body.parts[0].qty, 3);
  expect(await op({ op: 'undo', id: tk }), 409, 'undo twice');
  expect(await op({ op: 'undo', id: mv }), 409, 'undo a move back into a bin that is gone');
  expect(await op({ op: 'undo', id: 'nope' }), 404, 'undo nothing');

  /* access: view-only looks, off can't sign in, only admins change access or update */
  const viewer = await signIn('viewer@telotrucks.com');
  expect(await req('POST', '/api/people', { body: { email: 'viewer@telotrucks.com', access: 'view' }, cookie: viewer }), 403, 'non-admin sets access');
  expect(await req('POST', '/api/people', { body: { email: 'viewer@telotrucks.com', access: 'view' }, cookie: admin }), 200, 'admin sets view');
  expect(await op({ op: 'take', pn: 'AW12S' }, viewer), 403, 'view-only change');
  expect(await req('GET', '/api/state', { cookie: viewer }), 200, 'view-only can look');
  expect(await req('GET', '/api/update', { cookie: viewer }), 403, 'non-admin update page');
  expect(await req('POST', '/api/people', { body: { email: 'viewer@telotrucks.com', access: 'off' }, cookie: admin }), 200, 'admin turns access off');
  expect(await req('GET', '/api/state', { cookie: viewer }), 401, 'off is signed out');
  expect(await req('POST', '/api/login', { body: { email: 'viewer@telotrucks.com', password: PASS } }), 403, 'off can\'t sign in');
  expect(await req('POST', '/api/people', { body: { email: ADMIN, access: 'view' }, cookie: admin }), 409, 'a fixed admin stays admin');
  const up = await req('GET', '/api/update', { cookie: admin }); expect(up, 200, 'update status'); assert.ok('ok' in up.body);

  /* the version moves with changes, Activity keeps who did what, sign-out ends the session */
  const v1 = (await req('GET', '/api/v', { cookie: admin })).body.v; await op({ op: 'take', pn: 'AW12S', dir: 'add' });
  assert.ok((await req('GET', '/api/v', { cookie: admin })).body.v > v1, 'version moves');
  const st2 = (await req('GET', '/api/state', { cookie: admin })).body;
  assert.ok(st2.log.some(e => e.kind === 'take' && e.who === 'Jake' && e.undone) && st2.log.every(e => !('prevs' in e)), 'Activity');
  assert.ok(st2.people.some(p => p.email === 'viewer@telotrucks.com' && p.access === 'off'), 'people');
  expect(await req('POST', '/api/logout', { cookie: admin }), 200, 'sign out'); expect(await req('GET', '/api/state', { cookie: admin }), 401, 'signed out');

  /* what was saved reads back after a restart-style flush */
  await new Promise(r => setTimeout(r, 500));
  const db = JSON.parse(fs.readFileSync(path.join(DATA, 'db.json'), 'utf8')); assert.ok(db.parts.AW12S.qty === 4 && db.bins.HB2 && !db.bins.HB1, 'saved to disk');
  console.log('Smoke test OK');
}
main().then(() => done(0)).catch(e => { console.error(e.message || e); console.error(log.slice(-1500)); done(1); });
