/* Update now (admins only, the same system as TELO Parts): which version the live site runs, whether GitHub has a newer one,
   and a button that starts the same update the auto-update task runs every 2 minutes
   (pull, check, test, back up, restart; the old version stays live if any step fails). */
'use strict';
const { execFile, spawn } = require('child_process'), fs = require('fs'), path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const LOG = path.join(ROOT, 'logs', 'auto-update.log');
/* a version that failed (the updater skips it until the next push), and what its check or tests printed */
const BAD = path.join(ROOT, 'logs', 'bad-commit'), FAIL_LOG = path.join(ROOT, 'logs', 'last-failure.log');
const readText = f => { try { return fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').trim(); } catch (e) { return ''; } };
const WIN = process.platform === 'win32';
const TASK = 'TELO Harness auto-update';
/* the server runs as SYSTEM on Windows, which may not have Git on its PATH */
const GIT = WIN && fs.existsSync('C:\\Program Files\\Git\\cmd\\git.exe') ? 'C:\\Program Files\\Git\\cmd\\git.exe' : 'git';

const run = (cmd, args, ms) => new Promise(res => execFile(cmd, args, { cwd: ROOT, timeout: ms, windowsHide: true },
  (e, out, err) => res(e ? { ok: false, err: String(err || e.message || '').trim() } : { ok: true, out: String(out).trim() })));
/* SYSTEM doesn't own the folder, so tell Git it's safe to use (as auto-update.ps1 does) */
const git = (args, ms = 20000) => run(GIT, ['-c', 'safe.directory=' + ROOT.replace(/\\/g, '/'), ...args], ms);
const commits = out => String(out || '').split('\n').filter(Boolean).map(l => { const [id, subject, at] = l.split('\t'); return { id, subject, at }; });
const FMT = '--format=%h%x09%s%x09%cI';

function logTail(n) {
  try { return fs.readFileSync(LOG, 'utf8').split(/\r?\n/).filter(Boolean).slice(-n); } catch (e) { return []; }
}
function logLine(m) {
  const d = new Date(), p = v => String(v).padStart(2, '0');
  try { fs.mkdirSync(path.dirname(LOG), { recursive: true }); fs.appendFileSync(LOG, `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}  ${m}\n`); } catch (e) { /* no log folder */ }
}

let lastFetch = { at: 0, ok: true, err: '' };
let startedAt = 0;
async function status(fetchNow) {
  if (fetchNow && Date.now() - lastFetch.at > 20000) {
    const f = await git(['fetch', '--quiet', 'origin', 'main'], 45000);
    lastFetch = { at: Date.now(), ok: f.ok, err: f.ok ? '' : 'Could not reach GitHub from this computer.' };
  }
  const here = await git(['log', '-1', FMT]);
  if (!here.ok) return { ok: false, error: 'This copy of TELO Harness Inventory is not a Git clone, so it can\'t update itself. See "Updates from GitHub" in README.md.' };
  const behind = await git(['log', FMT, '-n', '20', 'HEAD..origin/main']);
  const count = await git(['rev-list', '--count', 'HEAD..origin/main']);
  /* the newest version on GitHub already failed here: say so, with the end of what it printed */
  const bad = readText(BAD).split(/\s+/)[0], tip = await git(['rev-parse', 'origin/main']);
  const failed = bad && tip.ok && tip.out === bad ? { id: bad.slice(0, 7), output: readText(FAIL_LOG).split(/\r?\n/).slice(-30).join('\n') } : null;
  return {
    failed,
    ok: true,
    current: commits(here.out)[0],
    behind: behind.ok ? commits(behind.out) : [],
    behindCount: count.ok ? +count.out || 0 : 0,
    checkedAt: lastFetch.at, checkError: lastFetch.err,
    startedAt, canRun: WIN || process.platform === 'darwin',
    log: logTail(12)
  };
}

async function start(who) {
  if (Date.now() - startedAt < 60000) return { ok: true, already: true };
  /* pressing Update now tries again a version that failed (otherwise the updater skips it without a word) */
  const retry = !!readText(BAD); if (retry) try { fs.unlinkSync(BAD); } catch (e) { /* gone */ }
  if (WIN) {
    const r = await run('schtasks', ['/Run', '/TN', TASK], 15000);
    if (!r.ok) return { ok: false, error: `The "${TASK}" task isn't installed on this computer. Run server\\windows\\install-auto-update.ps1 there once.` };
  } else if (process.platform === 'darwin') {
    spawn('bash', [path.join(ROOT, 'server', 'mac', 'update.command')], { cwd: ROOT, detached: true, stdio: 'ignore' }).unref();
  } else return { ok: false, error: 'Update now works on a Windows or Mac host. Here, run git pull and restart the server.' };
  startedAt = Date.now();
  logLine(`Update now pressed by ${who}.${retry ? ' Trying again the version that failed.' : ''}`);
  return { ok: true };
}

module.exports = { status, start };
