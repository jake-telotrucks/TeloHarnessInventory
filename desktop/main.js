/* TELO Harness Inventory desktop app (Windows and Mac), built like the TELO Parts app.
   A window onto the TELO Harness Inventory server on the host PC. It contains no copy of the app: it loads the screens from the server.
   People sign in on the server's own page, with their TELO email and the team password. Where the server has Google sign-in
   set up, the app can also sign in with Google: it opens Google in the normal browser, receives the answer on a one-time
   local address (http://127.0.0.1:<port>), and hands the one-time code to the server, which checks it with Google. */
'use strict';
const { app, BrowserWindow, Menu, shell, ipcMain, session, dialog } = require('electron');
const path = require('path'), fs = require('fs'), http = require('http'), crypto = require('crypto');

/* Where the host PC can be found. The app tries all of these at once and uses whichever answers, then remembers
   the addresses the server reports (see /health), so nobody has to type an address when the PC's address changes. */
const PORT = 8100;   // TELO Parts answers on 8080 and TELO PM on 8090 of the same PC
const DEFAULT_SERVER = `http://192.168.1.92:${PORT}`;
const DEFAULT_SERVERS = [`http://TT-3FFNKK4:${PORT}`, `http://TT-3FFNKK4.local:${PORT}`, `http://192.168.1.92:${PORT}`, `http://192.168.1.86:${PORT}`];
const DOMAIN = 'telotrucks.com';
const CONFIG = path.join(app.getPath('userData'), 'config.json');

function readConfig() { try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')) } catch (e) { return {} } }
function writeConfig(c) { fs.mkdirSync(path.dirname(CONFIG), { recursive: true }); fs.writeFileSync(CONFIG, JSON.stringify(c, null, 2)) }
function cleanServer(s) {
  s = String(s || '').trim(); if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  try { const u = new URL(s); return u.origin } catch (e) { return '' }
}
/* TELO_SERVER=http://localhost:8090 npm start  tries the app against another server without changing the saved address */
const ENV_SERVER = cleanServer(process.env.TELO_SERVER);
/* in order of preference: a test server, an address someone chose, the last one that worked, addresses the server reported, the defaults */
function candidates() {
  if (ENV_SERVER) return [ENV_SERVER];
  const c = readConfig();
  return [...new Set([ cleanServer(c.server), cleanServer(c.last), ...(c.known || []).map(cleanServer), ...DEFAULT_SERVERS].filter(Boolean))];
}
let SERVER = candidates()[0] || DEFAULT_SERVER;

/* ask every candidate at once; use the first that answers as TELO Harness Inventory (TELO Parts and TELO PM answer /health on the same PC,
   so the app's name is checked), and remember the addresses it reports */
async function findServer() {
  const list = candidates();
  const ask = origin => fetch(origin + '/health', { cache: 'no-store', signal: AbortSignal.timeout(3000) })
    .then(r => r.ok ? r.json() : Promise.reject(new Error(String(r.status))))
    .then(j => j && j.ok && j.app === 'telo-harness' ? { origin, j } : Promise.reject(new Error('not TELO Harness Inventory')));
  try {
    const { origin, j } = await Promise.any(list.map(ask));
    const port = j.port || new URL(origin).port || PORT;
    const known = [...new Set([...(j.addrs || []).map(a => `http://${a}:${port}`), ...(j.host ? [`http://${j.host}:${port}`, `http://${j.host}.local:${port}`] : []), ...(readConfig().known || [])])].slice(0, 10);
    writeConfig({ ...readConfig(), last: origin, known });
    return origin;
  } catch (e) { return null }
}

if (!app.requestSingleInstanceLock()) { app.quit() }
let win = null, settingsWin = null;

const fromServer = url => { try { return new URL(url).origin === SERVER } catch (e) { return false } };
const fromApp = url => String(url || '').startsWith('file://');

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 380, minHeight: 500,
    title: 'TELO Harness Inventory', backgroundColor: '#173B2E', show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
      additionalArguments: ['--telo-app-version=' + myVersion()] }
  });
  win.once('ready-to-show', () => win.show());
  /* Windows: no menu bar in the window; the useful shortcuts still work */
  if (process.platform !== 'darwin') {
    win.removeMenu();
    win.webContents.on('before-input-event', (e, i) => {
      if (i.type !== 'keyDown') return;
      const k = i.key.toLowerCase(), ctrl = i.control || i.meta;
      const zoom = d => win.webContents.setZoomLevel(d === 0 ? 0 : win.webContents.getZoomLevel() + d);
      const act = k === 'f5' || (ctrl && k === 'r') ? () => openServer()
        : (ctrl && i.shift && k === 'i') || k === 'f12' ? () => win.webContents.toggleDevTools()
        : ctrl && k === ',' ? openSettings
        : k === 'f11' ? () => win.setFullScreen(!win.isFullScreen())
        : ctrl && (k === '=' || k === '+') ? () => zoom(0.5)
        : ctrl && k === '-' ? () => zoom(-0.5)
        : ctrl && k === '0' ? () => zoom(0) : null;
      if (act) { e.preventDefault(); act() }
    });
  }
  /* links that leave the server open in the normal browser */
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || url.startsWith('blob:')) return { action: 'allow' };
    if (/^https?:\/\//i.test(url) && !fromServer(url)) shell.openExternal(url);
    return { action: fromServer(url) ? 'allow' : 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (fromServer(url) || fromApp(url)) return;
    e.preventDefault(); if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  });
  win.webContents.on('did-fail-load', (e, code, desc, url, isMain) => {
    if (!isMain || code === -3) return; // -3: the load was replaced by another one
    showOffline(desc);
  });
  openServer();
}
/* find the host PC (it may have a new address), then load it; the Can't reach page shows if nothing answers */
let finding = null;
function openServer() {
  if (finding) return finding;
  finding = findServer().then(found => { finding = null; console.log('[server]', found || 'none answered'); if (found) SERVER = found; if (!win) return; if (found) win.loadURL(SERVER + '/'); else showOffline('No answer from the host PC at any of its addresses.'); });
  return finding;
}
function showOffline(reason) {
  win.loadFile(path.join(__dirname, 'offline.html'), { query: { server: SERVER, reason: String(reason || '') } });
}

/* ---- the server address (Settings window) ---- */
function openSettings() {
  if (settingsWin) { settingsWin.focus(); return }
  settingsWin = new BrowserWindow({
    width: 460, height: 300, resizable: false, minimizable: false, maximizable: false, parent: win || undefined, modal: process.platform !== 'darwin',
    title: 'Server address', backgroundColor: '#FFFFFF',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  settingsWin.setMenu(null);
  settingsWin.loadFile(path.join(__dirname, 'settings.html'));
  settingsWin.on('closed', () => { settingsWin = null });
}
ipcMain.handle('settings-get', e => { if (!fromApp(e.senderFrame.url)) throw new Error('Not allowed'); return { server: readConfig().server || '', current: SERVER } });
ipcMain.handle('settings-save', (e, server) => {
  if (!fromApp(e.senderFrame.url)) throw new Error('Not allowed');
  /* blank = find the host PC automatically */
  const s = cleanServer(server); if (String(server || '').trim() && !s) throw new Error(`Enter an address such as http://192.168.1.92:${PORT}, or leave it blank`);
  const c = readConfig(); if (s) c.server = s; else delete c.server; writeConfig(c);
  app.relaunch(); app.exit(0); // start again on the new address
  if (settingsWin) settingsWin.close(); return { server: s };
});
ipcMain.handle('settings-open', e => { if (!fromApp(e.senderFrame.url)) throw new Error('Not allowed'); openSettings() });
ipcMain.handle('retry', e => { if (!fromApp(e.senderFrame.url)) throw new Error('Not allowed'); openServer() });

/* ---- Google sign-in: browser + PKCE + a one-time local address ---- */
const b64url = buf => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let signingIn = null;
const DONE_PAGE = msg => `<!doctype html><meta charset="utf-8"><title>TELO Harness Inventory</title><body style="font-family:system-ui,sans-serif;background:#173B2E;color:#fff;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2 style="margin:0 0 8px">TELO Harness Inventory</h2><p style="margin:0;opacity:.8">${msg}</p></div>`;

ipcMain.handle('google-signin', async (e, clientId) => {
  if (!fromServer(e.senderFrame.url)) throw new Error('Not allowed');
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(String(clientId || ''))) throw new Error('The server has no Google sign-in set up.');
  if (signingIn) { signingIn.cancel(); signingIn = null }
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(24));
  return await new Promise((resolve, reject) => {
    let finished = false;
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/') { res.writeHead(404); res.end(); return }
      const err = u.searchParams.get('error'), code = u.searchParams.get('code');
      if (u.searchParams.get('state') !== state) { res.writeHead(400, { 'content-type': 'text/html' }); res.end(DONE_PAGE('This sign-in link is out of date. Go back to TELO Harness Inventory and try again.')); return }
      res.writeHead(200, { 'content-type': 'text/html' });
      if (err || !code) { res.end(DONE_PAGE('Sign-in was cancelled. You can close this tab.')); finish(new Error(err === 'access_denied' ? 'Sign-in was cancelled.' : 'Google sign-in failed.')); return }
      res.end(DONE_PAGE('You are signed in. You can close this tab and go back to TELO Harness Inventory.'));
      finish(null, { code, verifier, redirect: redirect });
    });
    let redirect = '';
    const timer = setTimeout(() => finish(new Error('Sign-in timed out. Try again.')), 5 * 60 * 1000);
    function finish(err, val) {
      if (finished) return; finished = true; clearTimeout(timer); signingIn = null;
      setTimeout(() => srv.close(), 1000);
      if (win) { if (win.isMinimized()) win.restore(); win.focus() }
      err ? reject(err) : resolve(val);
    }
    signingIn = { cancel: () => finish(new Error('Sign-in was restarted.')) };
    srv.on('error', err => finish(err));
    srv.listen(0, '127.0.0.1', () => {
      redirect = `http://127.0.0.1:${srv.address().port}`;
      const q = new URLSearchParams({
        client_id: clientId, redirect_uri: redirect, response_type: 'code', scope: 'openid email profile',
        code_challenge: challenge, code_challenge_method: 'S256', state, hd: DOMAIN, prompt: 'select_account'
      });
      shell.openExternal('https://accounts.google.com/o/oauth2/v2/auth?' + q.toString());
    });
  });
});

/* ---- updates: the app checks the host PC's download page (/download/latest.json) when it opens and every 6 hours.
   Windows downloads the new installer in the background, checks its sha512, offers Restart now, and otherwise installs it
   quietly when the app quits. Mac offers the download page until the app is signed with TELO's Developer ID.
   Testing from source: TELO_UPDATE_TEST=1.0.0 npm start  pretends to be 1.0.0 and stops before asking to restart. */
const TEST_VERSION = !app.isPackaged && process.env.TELO_UPDATE_TEST || '';
const myVersion = () => TEST_VERSION || app.getVersion();
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
let pendingInstaller = null, installing = false, checking = false; const offered = new Set();
const ulog = (...a) => console.log('[update]', ...a);

async function downloadInstaller(info) {
  const dir = path.join(app.getPath('userData'), 'updates'); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, info.name);
  const hashOf = f => new Promise((ok, fail) => { const h = crypto.createHash('sha512'); fs.createReadStream(f).on('data', d => h.update(d)).on('end', () => ok(h.digest('base64'))).on('error', fail); });
  if (fs.existsSync(file) && fs.statSync(file).size === info.size && await hashOf(file) === info.sha512) return file;
  for (const f of fs.readdirSync(dir)) try { fs.unlinkSync(path.join(dir, f)); } catch (e) {} // older downloads
  const r = await fetch(SERVER + '/download/windows'); if (!r.ok) throw new Error('download ' + r.status);
  const tmp = file + '.part';
  await require('stream/promises').pipeline(require('stream').Readable.fromWeb(r.body), fs.createWriteStream(tmp));
  if (await hashOf(tmp) !== info.sha512) { fs.unlinkSync(tmp); throw new Error('The downloaded update did not match. It was deleted.'); }
  fs.renameSync(tmp, file); return file;
}
/* the NSIS installer: /S installs quietly into the same folder; --force-run opens the app again afterwards */
function runInstaller(reopen) {
  if (!pendingInstaller || installing) return; installing = true;
  require('child_process').spawn(pendingInstaller, ['/S', ...(reopen ? ['--force-run'] : [])], { detached: true, stdio: 'ignore' }).unref();
}
async function checkForUpdate(byHand) {
  if ((!app.isPackaged && !TEST_VERSION) || checking || installing) return; checking = true;
  try {
    const r = await fetch(SERVER + '/download/latest.json', { cache: 'no-store' }); if (!r.ok) throw new Error('latest.json ' + r.status);
    const info = (await r.json())[process.platform === 'darwin' ? 'mac' : 'win'];
    if (!info || !newer(info.version, myVersion())) { ulog('up to date', myVersion()); if (byHand) dialog.showMessageBox(win, { type: 'info', message: 'TELO Harness Inventory is up to date.', detail: 'Version ' + myVersion() }); return; }
    ulog('newer version', info.version, 'than', myVersion());
    if (process.platform === 'win32') {
      pendingInstaller = await downloadInstaller(info); ulog('downloaded and checked', pendingInstaller);
      if (TEST_VERSION) { pendingInstaller = null; ulog('test mode: stopping before the restart question'); return; }
      if (offered.has(info.version) && !byHand) return; offered.add(info.version);
      const { response } = await dialog.showMessageBox(win, { type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, cancelId: 1,
        message: `TELO Harness Inventory ${info.version} is ready`, detail: 'Restart now to update. If you choose Later, it updates the next time you close the app.' });
      if (response === 0) { runInstaller(true); app.quit(); }
    } else {
      if (TEST_VERSION) { ulog('test mode: would offer the download page'); return; }
      if (offered.has(info.version) && !byHand) return; offered.add(info.version);
      const { response } = await dialog.showMessageBox(win, { type: 'info', buttons: ['Download', 'Later'], defaultId: 0, cancelId: 1,
        message: `TELO Harness Inventory ${info.version} is available`, detail: 'Download it, then drag it into Applications to replace this version.' });
      if (response === 0) shell.openExternal(SERVER + '/download');
    }
  } catch (e) { ulog('check failed:', e.message); if (byHand) dialog.showMessageBox(win, { type: 'warning', message: 'Could not check for updates.', detail: e.message }); }
  finally { checking = false; }
}
app.on('before-quit', () => { if (pendingInstaller && !installing) runInstaller(false); });

/* ---- menu ---- */
function buildMenu() {
  const mac = process.platform === 'darwin';
  const server = { label: 'Server address…', click: openSettings };
  const update = { label: 'Check for updates…', click: () => checkForUpdate(true) };
  const template = [
    ...(mac ? [{ label: app.name, submenu: [{ role: 'about' }, update, { type: 'separator' }, server, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    ...(mac ? [] : [{ label: 'File', submenu: [server, { type: 'separator' }, { role: 'quit', label: 'Exit' }] }]),
    { role: 'editMenu' },
    { label: 'View', submenu: [
      { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => openServer() },
      { role: 'toggleDevTools' }, { type: 'separator' },
      { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }
    ] },
    { role: 'windowMenu' },
    { role: 'help', submenu: [{ label: 'Open in browser', click: () => shell.openExternal(SERVER + '/') }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ---- start ---- */
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } });
app.whenReady().then(() => {
  app.setAppUserModelId('com.telotrucks.harness');
  /* the clipboard and full screen, for the TELO Harness Inventory server only. Nothing else is allowed (the app uses no camera:
     scanning is done with a scanner that types). */
  const allow = new Set(['clipboard-sanitized-write', 'clipboard-read', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) => cb(allow.has(permission) && fromServer(details.requestingUrl || wc.getURL())));
  session.defaultSession.setPermissionCheckHandler((wc, permission, origin) => allow.has(permission) && fromServer(origin));
  buildMenu();
  createWindow();
  setTimeout(() => checkForUpdate(false), 8000); setInterval(() => checkForUpdate(false), 6 * 3600000);
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow() });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() });
process.on('uncaughtException', err => { try { dialog.showErrorBox('TELO Harness Inventory', String(err && err.stack || err)) } catch (e) {} });
