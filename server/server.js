/* TELO Harness Inventory server: serves the app, signs people in (TELO email + team password, or Google where Google allows it),
   keeps parts, bins and Activity in a local JSON store, and makes every change itself so each one is checked, recorded
   and can be undone. Built like TELO Parts and TELO PM, but smaller. Zero dependencies: plain Node 18+.
   The data is this app's own: nothing is read from TELO Parts or the Master Part Number List. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const ROOT = path.join(__dirname, '..');
require('./lib/env').loadEnv(ROOT);
const store = require('./lib/store');
const google = require('./lib/google');
const update = require('./lib/update');
const downloads = require('./lib/downloads');
const master = require('./lib/master');

const DEMO = process.argv.includes('--demo') || process.env.DEMO === '1';
const PORT = +(process.env.PORT || 8100);
const DOMAIN = (process.env.ALLOWED_DOMAIN || 'telotrucks.com').toLowerCase();
const ADMINS = (process.env.ADMIN_EMAILS || '').toLowerCase().split(/[,\s]+/).filter(Boolean);
const TEAM_PASSWORD = process.env.TEAM_PASSWORD || '';
/* the https address, if the app has one (needed for Google sign-in away from the host PC's own screen) */
const APP_URL = String(process.env.APP_URL || '').replace(/\/+$/, '');
const APP_HOST = (() => { try { return APP_URL ? new URL(APP_URL).host.toLowerCase() : ''; } catch (e) { return ''; } })();
const isHttps = req => req.headers['x-forwarded-proto'] === 'https' || !!req.socket.encrypted;
const WEB = path.join(ROOT, 'web');
/* DATA_DIR moves the data elsewhere (the tests run on a throwaway folder) */
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
store.open(DATA);
{ const n = require('./lib/seed').seed(store); if (n) console.log(`Loaded ${n} part numbers from the Harness Inventory sheet (first start).`); }

/* ---------- small helpers ---------- */
const now = () => Date.now();
const rid = n => crypto.randomBytes(n).toString('hex');
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });
const str = (v, max = 200) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const email = v => { const m = str(v, 120).toLowerCase(); return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m) ? m : ''; };
const nameOf = mail => mail.split('@')[0].split(/[._-]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
const ipOf = req => String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '');
function readBody(req, max = 65536) {
  return new Promise((ok, no) => {
    const chunks = []; let n = 0, over = false;
    req.on('data', c => { n += c.length; if (n > max) { if (!over) { over = true; chunks.length = 0; no(fail('Too large', 413)); } if (n > max * 4) req.destroy(); } else chunks.push(c); });
    req.on('end', () => { if (over) return; if (!n) return ok({}); try { const j = JSON.parse(Buffer.concat(chunks).toString('utf8')); ok(j && typeof j === 'object' ? j : {}); } catch (e) { no(fail('Body must be JSON')); } });
  });
}
function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(status, { 'content-type': type, 'content-length': buf.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', ...extra });
  res.end(buf);
}
const cookies = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => { try { return [k, decodeURIComponent(v.join('='))]; } catch (e) { return [k, '']; } }));

/* ---------- sessions and access ---------- */
const SESS_DAYS = 30;
const sessions = new Map(Object.entries(store.meta('sessions') || {}));
const saveSessions = () => store.meta('sessions', Object.fromEntries(sessions));
const hashTok = t => crypto.createHash('sha256').update(t).digest('hex');
function startSession(mail, via, secure) {
  for (const [k, s] of sessions) if (now() - s.at > SESS_DAYS * 86400000) sessions.delete(k);
  const t = rid(24); sessions.set(hashTok(t), { email: mail, at: now(), via }); saveSessions();
  return `telo_harness=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESS_DAYS * 86400}${secure ? '; Secure' : ''}`;
}
/* access is per person: admin = everything incl. people and updates; edit = change counts and bins; view = look only; off = can't sign in */
const ACCESS = ['admin', 'edit', 'view', 'off'];
const accessOf = mail => ADMINS.includes(mail) ? 'admin' : (store.get('private', mail) || {}).access || 'edit';
function canSignIn(mail) { if (accessOf(mail) === 'off') throw fail('Your access to TELO Harness Inventory is turned off. Ask an admin.', 403); }
function whoIs(req) {
  const t = cookies(req).telo_harness; if (!t) return null;
  const s = sessions.get(hashTok(t)); if (!s || now() - s.at > SESS_DAYS * 86400000) return null;
  if (now() - s.at > 86400000) { s.at = now(); saveSessions(); }   // a sign-in in use stays alive
  const access = accessOf(s.email); if (access === 'off') return null;
  const p = store.get('people', s.email) || { email: s.email, name: nameOf(s.email) };
  return { email: p.email, name: p.name, access, admin: access === 'admin', canEdit: access === 'admin' || access === 'edit' };
}
function endSession(req) { const t = cookies(req).telo_harness; if (t) { sessions.delete(hashTok(t)); saveSessions(); } }
/* a person who signs in is added to People if they're new; every sign-in goes into Activity */
function signedIn(mail, nameHint, via) {
  canSignIn(mail);
  const old = store.get('people', mail), p = old || { email: mail, name: nameHint || nameOf(mail), firstSeen: now() };
  store.put('people', mail, { ...p, lastSeen: now() }, true);
  addLog({ email: mail, name: p.name }, { kind: old ? 'signin' : 'newuser', note: `${p.name} signed in${old ? '' : ' for the first time'} with ${via}` });
  store.changed();
}

/* ---------- sign-in: TELO email + team password (as TELO Parts) ---------- */
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const tries = new Map();   // ip -> { n, until }: slows down password guessing
function login(body, req) {
  const ip = ipOf(req), t = tries.get(ip) || { n: 0, until: 0 };
  if (t.until > now()) throw fail('Too many tries. Wait a minute and try again.', 429);
  const mail = email(body.email);
  if (!mail || !mail.endsWith('@' + DOMAIN)) throw fail(`Use your @${DOMAIN} email.`, 403);
  if (TEAM_PASSWORD && !same(body.password || '', TEAM_PASSWORD)) {
    t.n++; if (t.n >= 5) { t.until = now() + 60000; t.n = 0; } tries.set(ip, t);
    throw fail('That password is not right.', 403);
  }
  tries.delete(ip); signedIn(mail, '', TEAM_PASSWORD ? 'the team password' : 'their TELO email');
  return startSession(mail, 'password', isHttps(req));
}

/* ---------- Google sign-in (one-time code with PKCE, checked here) ----------
   Works where Google will return to: the host PC's own screen (http://localhost, the "Desktop app" client) and the https
   address in APP_URL (the "Web application" client). Everywhere else the sign-in page offers the team password. */
const flows = new Map();
function signInKind(req) {
  const host = String(req.headers.host || '').toLowerCase();
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && google.oauthClient('desktop')) return { kind: 'desktop', redirect: `http://${host}/auth/callback` };
  if (APP_HOST && host === APP_HOST && google.oauthClient('web')) return { kind: 'web', redirect: APP_URL + '/auth/callback' };
  return null;
}
function googleStart(req, res) {
  const k = signInKind(req);
  if (!k) { res.writeHead(302, { location: '/#signin-error=' + encodeURIComponent('Google sign-in is not available at this address. Use the team password.') }); return res.end(); }
  const state = rid(16), verifier = rid(48);
  flows.set(state, { verifier, redirect: k.redirect, kind: k.kind, at: now() }); for (const [s, f] of flows) if (now() - f.at > 600000) flows.delete(s);
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({ client_id: google.oauthClient(k.kind).id, redirect_uri: k.redirect, response_type: 'code', scope: 'openid email profile', state,
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', hd: DOMAIN, prompt: 'select_account' });
  res.writeHead(302, { location: u.toString() }); res.end();
}
async function googleCallback(req, res, q) {
  const f = flows.get(q.get('state')); flows.delete(q.get('state'));
  try {
    if (q.get('error')) throw fail('Sign-in was cancelled.');
    if (!f || !q.get('code')) throw fail('Sign-in expired. Try again.');
    const g = await google.verifyIdToken(await google.exchangeCode(q.get('code'), f.verifier, f.redirect, f.kind), DOMAIN);
    signedIn(g.email, g.name, 'Google');
    res.writeHead(302, { location: '/', 'set-cookie': startSession(g.email, 'google', isHttps(req)) }); res.end();
  } catch (e) { res.writeHead(302, { location: '/#signin-error=' + encodeURIComponent(e.message) }); res.end(); }
}

/* Google sign-in from the desktop app (as TELO Parts): the app opened Google in the normal browser and got a one-time code back
   on its own local address. The server swaps the code using the secret only it holds, checks the answer, and signs the app in. */
async function loginGoogleApp(body, req) {
  if (!google.oauthClient('desktop')) throw fail('Google sign-in is not set up on this server.', 503);
  const ip = ipOf(req), t = tries.get(ip) || { n: 0, until: 0 };
  if (t.until > now()) throw fail('Too many tries. Wait a minute and try again.', 429);
  const redirect = String(body.redirect || '');
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}\/?$/.test(redirect) || !body.code || !body.verifier) throw fail('Google sign-in failed. Try again.', 400);
  try {
    const g = await google.verifyIdToken(await google.exchangeCode(String(body.code), String(body.verifier), redirect, 'desktop'), DOMAIN);
    signedIn(g.email, g.name, 'Google in the desktop app'); tries.delete(ip);
    return startSession(g.email, 'google-app', isHttps(req));
  } catch (e) { t.n++; if (t.n >= 5) { t.until = now() + 60000; t.n = 0; } tries.set(ip, t); throw e; }
}

/* ---------- parts and bins ---------- */
/* a part's identifier is kept as typed. Two spellings of one number (967067-1 and 9670671) are the same part: they are
   compared with punctuation and leading zeros removed, as labels from different makers write them differently. */
const pnKey = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '');
const PN_OK = s => /^[A-Za-z0-9][A-Za-z0-9 ._\-/+#]{0,39}$/.test(s) && pnKey(s).length > 0;
/* bin codes are written like TELO Parts' shelves and bins: letters, a number, and an optional .number (HB12, HB12.3) */
function normLoc(s) {
  let t = String(s == null ? '' : s).toUpperCase().trim(); if (!t) return '';
  const m = t.match(/^([A-Z]{1,6})\s*-?\s*(\d{1,4})(?:\s*\.\s*(\d{1,3}))?$/);
  return m ? m[1] + Number(m[2]) + (m[3] ? '.' + Number(m[3]) : '') : t.replace(/\s+/g, ' ');
}
const BIN_OK = c => /^[A-Z]{1,6}\d{1,4}(\.\d{1,3})?$/.test(c);
const showLoc = c => { const m = String(c || '').match(/^([A-Z]+)(\d+)(?:\.(\d+))?$/); return m ? `${m[1]} ${m[2]}${m[3] ? '.' + m[3] : ''}` : (c || ''); };
const int = (v, lo, hi) => { const n = Math.round(Number(v)); if (!Number.isFinite(n) || n < lo || n > hi) throw fail(`Enter a whole number from ${lo} to ${hi}.`); return n; };
function findPart(pn) {
  const p = store.get('parts', str(pn, 40)); if (p) return p;
  const k = pnKey(pn), hits = k ? store.all('parts').filter(x => pnKey(x.pn) === k) : [];
  if (hits.length === 1) return hits[0];
  const viaDoc = k ? masterFind(k) : null; if (viaDoc) return viaDoc;
  throw fail(`${str(pn, 40) || 'That'} is not a part here.`, 404);
}
const partsIn = code => store.all('parts').filter(p => p.bin === code);

/* ---------- Activity: every change, with what it replaced, so Undo puts things back ---------- */
const LOG_KEEP = 5000;
function addLog(me, e) {
  const id = now().toString(36) + rid(3);
  store.put('log', id, { id, ts: now(), who: me ? me.name : 'TELO Harness Inventory', email: me ? me.email : '', kind: e.kind, pn: e.pn || '', qty: e.qty || 0, bin: e.bin || '', note: e.note || '', ...(e.ref ? { ref: e.ref } : {}), ...(e.prevs ? { prevs: e.prevs } : {}) }, true);
  const all = store.all('log'); if (all.length > LOG_KEEP + 200) all.sort((a, b) => a.ts - b.ts).slice(0, all.length - LOG_KEEP).forEach(x => store.del('log', x.id, true));
  return id;
}
/* one change: docs = [{ kind: 'parts' | 'bins', id, doc }] (doc null removes it). Saved together with one Activity entry. */
function commit(me, e, docs) {
  const prevs = docs.map(d => ({ kind: d.kind, id: d.id, doc: store.get(d.kind, d.id) })), pv = store.version();
  const id = addLog(me, { ...e, prevs }), ts = now();
  for (const d of docs) { if (d.doc) store.put(d.kind, d.id, { ...d.doc, rev: id, updatedAt: ts, by: me.name }, true); else store.del(d.kind, d.id, true); }
  store.changed();
  return delta(e.msg || e.note, docs, [id], pv);
}
/* what a change sends back, so the page that made it is up to date at once. pv is the data version just before the change:
   a page whose own version is pv has missed nothing; any other page reloads everything on its next check. */
const pubLog = e => { const { prevs, ...x } = e; return { ...x, canUndo: !!(prevs && prevs.length) && !e.undone }; };
function delta(msg, docs, logIds, pv) {
  return { ok: true, msg, pv, v: store.version(),
    parts: docs.filter(d => d.kind === 'parts' && store.get('parts', d.id)).map(d => store.get('parts', d.id)),
    bins: docs.filter(d => d.kind === 'bins' && store.get('bins', d.id)).map(d => store.get('bins', d.id)),
    gone: docs.filter(d => !store.get(d.kind, d.id)).map(d => ({ kind: d.kind, id: d.id })),
    log: logIds.map(i => pubLog(store.get('log', i))) };
}

const OPS = {
  /* Take parts: each scan takes pieces off (never below zero), or adds them back */
  take(me, b) {
    const p = findPart(b.pn), n = int(b.n == null ? 1 : b.n, 1, 9999), add = b.dir === 'add', at = p.bin ? showLoc(p.bin) : 'no bin';
    if (!add && p.qty <= 0) throw fail(`None of ${p.pn} left to take. Fix the count if some are there.`, 409);
    const q = add ? n : Math.min(n, p.qty), next = add ? p.qty + q : p.qty - q;
    return commit(me, { kind: add ? 'add' : 'take', pn: p.pn, qty: q, bin: p.bin, note: `${add ? 'Added' : 'Took'} ${q} (${p.qty} to ${next})`, msg: `${add ? 'Added' : 'Took'} ${q}. ${next} left${p.bin ? ' in ' + at : ''}.${!add && q < n ? ` Only ${q} were there.` : ''}` },
      [{ kind: 'parts', id: p.pn, doc: { ...p, qty: next } }]);
  },
  /* Fix counts: the exact number after counting */
  count(me, b) {
    const p = findPart(b.pn), q = int(b.qty, 0, 999999);
    return commit(me, { kind: 'count', pn: p.pn, qty: q, bin: p.bin, note: `Count set to ${q} (was ${p.qty}${p.counted === false ? ', not counted before' : ''})`, msg: `${p.pn}: count set to ${q}.` },
      [{ kind: 'parts', id: p.pn, doc: { ...p, qty: q, counted: true } }]);
  },
  /* Part to bin: where the part lives ('' takes it out of its bin) */
  tobin(me, b) {
    const p = findPart(b.pn), code = b.bin ? normLoc(b.bin) : '';
    if (code && !store.get('bins', code)) throw fail(`${showLoc(code)} is not a bin yet. Create it first.`, 404);
    if (p.bin === code) return { ok: true, same: true, msg: code ? `${p.pn} is already in ${showLoc(code)}.` : `${p.pn} has no bin.`, v: store.version(), parts: [p], bins: [], gone: [], log: [] };
    return commit(me, { kind: 'assign', pn: p.pn, bin: code, note: `Bin ${p.bin ? showLoc(p.bin) : 'none'} → ${code ? showLoc(code) : 'none'}`, msg: code ? `${p.pn} now lives in ${showLoc(code)}.${p.bin ? ` Was ${showLoc(p.bin)}.` : ''}` : `${p.pn} taken out of ${showLoc(p.bin)}.` },
      [{ kind: 'parts', id: p.pn, doc: { ...p, bin: code } }]);
  },
  /* a new part, or changed details of one (this app keeps its own list: nothing comes from the Master Part Number List) */
  part(me, b) {
    const pn = str(b.pn, 40), old = store.get('parts', pn), has = k => Object.prototype.hasOwnProperty.call(b, k);
    if (!old) {
      if (!PN_OK(pn)) throw fail('A part number is 1 to 40 letters, digits and - . / + # characters.');
      const k = pnKey(pn), twin = store.all('parts').find(x => pnKey(x.pn) === k);
      if (twin) throw fail(`${pn} is the same number as ${twin.pn}, which is already a part here.`, 409);
      if (store.get('bins', normLoc(pn))) throw fail(`${pn} is the code of a bin, so it can't also be a part number.`, 409);
    }
    const p = old ? { ...old } : { pn, qty: 0, bin: '', desc: '', maker: '', type: '', written: '', counted: false };
    for (const k of ['desc', 'maker', 'type', 'written']) if (has(k)) p[k] = str(b[k], k === 'desc' ? 200 : 60);
    if (has('qty') && b.qty !== '' && b.qty != null) { p.qty = int(b.qty, 0, 999999); p.counted = true; }
    if (has('bin')) { const code = b.bin ? normLoc(b.bin) : ''; if (code && !store.get('bins', code)) throw fail(`${showLoc(code)} is not a bin yet. Create it first.`, 404); p.bin = code; }
    const what = old ? ['qty', 'bin', 'desc', 'maker'].filter(k => p[k] !== old[k]).map(k => k === 'qty' ? `count ${old.qty} to ${p.qty}` : k === 'bin' ? `bin ${old.bin ? showLoc(old.bin) : 'none'} → ${p.bin ? showLoc(p.bin) : 'none'}` : k === 'desc' ? 'description' : 'maker') : [];
    if (old && !what.length && p.type === old.type && p.written === old.written) return { ok: true, same: true, msg: 'Nothing changed.', v: store.version(), parts: [old], bins: [], gone: [], log: [] };
    return commit(me, { kind: old ? 'edit' : 'newpart', pn, qty: p.qty, bin: p.bin, note: old ? `Changed: ${what.join(', ') || 'details'}` : `New part, ${p.qty} piece${p.qty === 1 ? '' : 's'}${p.bin ? ', in ' + showLoc(p.bin) : ', no bin yet'}`, msg: old ? `${pn} saved.` : `${pn} added.` },
      [{ kind: 'parts', id: pn, doc: p }]);
  },
  delpart(me, b) {
    const p = findPart(b.pn), m = store.meta('master');
    if (m && m.parts) { const ks = new Set([pnKey(p.pn), pnKey(p.written || '')]), hit = m.parts.filter(e => ks.has(e.key) || e.alts.some(x => ks.has(x.key))).map(e => e.key);
      if (hit.length) store.meta('masterSkip', [...new Set([...(store.meta('masterSkip') || []), ...hit])]); }
    return commit(me, { kind: 'delpart', pn: p.pn, qty: p.qty, bin: p.bin, note: `Part removed (had ${p.qty}${p.bin ? ' in ' + showLoc(p.bin) : ''})`, msg: `${p.pn} removed.` }, [{ kind: 'parts', id: p.pn, doc: null }]);
  },
  /* Create bins: one code, or a run of them (HB1 to HB24). A bin that exists is left as it is. */
  bins(me, b) {
    const name = str(b.name, 60); let codes = [];
    if (b.code) codes = [normLoc(b.code)];
    else { const acr = str(b.acr, 6).toUpperCase(), from = int(b.from, 1, 9999), to = int(b.to == null || b.to === '' ? b.from : b.to, from, 9999);
      if (!/^[A-Z]{1,6}$/.test(acr)) throw fail('The bin letters are 1 to 6 letters, like HB.');
      if (to - from > 199) throw fail('Make 200 bins or fewer at a time.');
      for (let n = from; n <= to; n++) codes.push(acr + n); }
    for (const c of codes) { if (!BIN_OK(c)) throw fail(`${c || 'That'} is not a bin code. Use letters and a number, like HB12 or HB12.3.`);
      const twin = store.all('parts').find(p => pnKey(p.pn) === pnKey(c)); if (twin) throw fail(`${c} is part number ${twin.pn}, so a scan could not tell them apart. Use other letters.`, 409); }
    const fresh = codes.filter(c => !store.get('bins', c));
    if (!fresh.length) throw fail(codes.length === 1 ? `${showLoc(codes[0])} already exists.` : 'Those bins already exist.', 409);
    const label = fresh.length === 1 ? showLoc(fresh[0]) : `${showLoc(fresh[0])} to ${showLoc(fresh[fresh.length - 1])}`;
    return commit(me, { kind: 'newbin', bin: fresh[0], qty: fresh.length, note: `${fresh.length === 1 ? 'Bin' : fresh.length + ' bins'} created: ${label}${name ? ` (${name})` : ''}`, msg: `${label} ${fresh.length === 1 ? 'is' : 'are'} ready.` },
      fresh.map(c => ({ kind: 'bins', id: c, doc: { code: c, name, made: now() } })));
  },
  bin(me, b) {
    const code = normLoc(b.code), old = store.get('bins', code); if (!old) throw fail('That bin does not exist.', 404);
    const name = str(b.name, 60); if (name === (old.name || '')) return { ok: true, same: true, msg: 'Nothing changed.', v: store.version(), parts: [], bins: [old], gone: [], log: [] };
    return commit(me, { kind: 'bin', bin: code, note: `${showLoc(code)} named ${name || '(no name)'}`, msg: `${showLoc(code)} saved.` }, [{ kind: 'bins', id: code, doc: { ...old, name } }]);
  },
  delbin(me, b) {
    const code = normLoc(b.code), old = store.get('bins', code); if (!old) throw fail('That bin does not exist.', 404);
    const n = partsIn(code).length; if (n) throw fail(`${showLoc(code)} still holds ${n} part${n === 1 ? '' : 's'}. Move them out first.`, 409);
    return commit(me, { kind: 'delbin', bin: code, note: `Bin ${showLoc(code)} removed`, msg: `${showLoc(code)} removed.` }, [{ kind: 'bins', id: code, doc: null }]);
  },
  /* Undo: puts back what one Activity entry replaced. Only while nothing changed those parts or bins again. */
  undo(me, b) {
    const e = store.get('log', str(b.id, 40)); if (!e || !e.prevs || !e.prevs.length) throw fail('That entry can\'t be undone.', 404);
    if (e.undone) throw fail('That was already undone.', 409);
    for (const x of e.prevs) { const cur = store.get(x.kind, x.id);
      if (cur && cur.rev !== e.id) throw fail(`${x.id} was changed again after this. Undo the later change first.`, 409);
      if (!cur && x.doc === null) throw fail('That entry can\'t be undone any more.', 409);
      if (cur && x.doc === null && x.kind === 'bins' && partsIn(x.id).length) throw fail(`${showLoc(x.id)} holds parts now. Move them out first.`, 409);
      if (x.kind === 'parts' && x.doc && x.doc.bin && !store.get('bins', x.doc.bin)) throw fail(`Bin ${showLoc(x.doc.bin)} no longer exists.`, 409); }
    for (const x of e.prevs) { if (x.doc) store.put(x.kind, x.id, x.doc, true); else store.del(x.kind, x.id, true); }
    const pv = store.version(); store.put('log', e.id, { ...e, undone: now(), undoneBy: me.name }, true);
    const id = addLog(me, { kind: 'undo', pn: e.pn, bin: e.bin, ref: e.id, note: `Undid: ${e.note}` }); store.changed();
    return delta(`Undone: ${e.note}`, e.prevs, [id, e.id], pv);
  }
};

/* ---------- the PI Harness Master Doc (server/lib/master.js): the harness BOMs, read every few minutes, never written to ----------
   Each read keeps the sheet's details per part number (maker, description, cost, order status, where it is bought, where it is
   used) and adds the parts the sheet lists that the app doesn't have yet, at 0 and not counted. Nothing else changes:
   quantities, bins and parts already here stay as they are, and parts that leave the sheet stay in the app. */
const MASTER_ID = str(process.env.MASTER_SHEET_ID, 120), MASTER_FILE = process.env.MASTER_SHEET_FILE || '';
const MASTER_MIN = Math.max(1, Math.min(1440, +(process.env.MASTER_SYNC_MINUTES || 5) || 5));
const MASTER_BY = { name: 'PI Harness Master Doc', email: '' };
/* the last read, in one line (logs/master-sync.txt; with DATA_DIR, as the tests use, next to that data instead) */
const MASTER_LOG = process.env.DATA_DIR ? path.join(DATA, 'master-sync.txt') : path.join(ROOT, 'logs', 'master-sync.txt');
/* the app part a sheet entry means: the same number, or the number its Notes say it is bought as */
const masterPart = (e, byKey) => { for (const k of [e.key, ...e.alts.map(a => a.key)]) { const p = byKey.get(k); if (p) return p; } return null; };
function masterFind(k) {
  const m = store.meta('master'); if (!m || !m.parts) return null;
  const e = m.parts.find(x => x.key === k || x.alts.some(a => a.key === k)); if (!e) return null;
  return masterPart(e, new Map(store.all('parts').map(p => [pnKey(p.pn), p])));
}
let masterBusy = null;
function syncMaster(why) {
  if (!MASTER_ID && !MASTER_FILE) return Promise.resolve(null);
  if (masterBusy) return masterBusy;
  masterBusy = (async () => {
    const old = store.meta('master') || {}, at = now();
    let next;
    try {
      const got = MASTER_FILE ? master.parseBoms(master.readXlsx(fs.readFileSync(MASTER_FILE))) : await master.fetchMaster(MASTER_ID);
      const byKey = new Map(store.all('parts').map(p => [pnKey(p.pn), p])), skip = new Set(store.meta('masterSkip') || []), added = [];
      for (const e of got.parts) {
        if (masterPart(e, byKey) || skip.has(e.key)) continue;
        const pn = e.pn.slice(0, 40);
        if (!PN_OK(pn) || store.get('parts', pn) || store.get('bins', normLoc(pn))) continue;
        const doc = { pn, qty: 0, bin: '', desc: e.desc.slice(0, 200), maker: e.maker.slice(0, 60), type: e.type.slice(0, 60), written: pn, counted: false };
        added.push(doc); byKey.set(e.key, doc);
      }
      if (added.length) {
        const id = addLog(MASTER_BY, { kind: 'sheet', note: `Added ${added.length} part${added.length === 1 ? '' : 's'} from the PI Harness Master Doc, at 0 and not counted: ${added.map(d => d.pn).join(', ')}`.slice(0, 900) });
        for (const d of added) store.put('parts', d.pn, { ...d, rev: id, updatedAt: at, by: MASTER_BY.name }, true);
      }
      const snap = { parts: got.parts, harnesses: got.harnesses, skipped: got.skipped };
      const sig = crypto.createHash('sha1').update(JSON.stringify(snap)).digest('hex').slice(0, 12);
      next = { ...snap, ok: true, error: '', sig, at: sig === old.sig ? old.at || at : at, checked: at, added: added.length ? { at, pns: added.map(d => d.pn) } : old.added || null };
      store.meta('master', next);
      if (added.length || sig !== old.sig || !old.ok) store.changed();
      console.log(`${new Date(at).toISOString()} PI Harness Master Doc read (${why}): ${got.parts.length} part numbers from ${got.harnesses.length} BOM tabs, ${got.skipped.length} rows with no part number yet${added.length ? `, ${added.length} parts added` : ''}.`);
    } catch (e) {
      next = { ...old, ok: false, error: String(e.message || e).slice(0, 300), checked: at };
      store.meta('master', next); if (old.ok !== false || old.error !== next.error) store.changed();
      console.error(`${new Date(at).toISOString()} PI Harness Master Doc not read (${why}): ${next.error}`);
    }
    try { fs.mkdirSync(path.dirname(MASTER_LOG), { recursive: true }); fs.writeFileSync(MASTER_LOG, `${new Date(at).toISOString()} ${why}: ${next.ok ? `read ${next.parts.length} part numbers, ${next.skipped.length} rows with no part number yet${next.added && next.added.at === at ? `, added ${next.added.pns.join(', ')}` : ''}` : 'failed: ' + next.error}\n`); } catch (e) { /* nowhere to write */ }
    return next;
  })().finally(() => { masterBusy = null; });
  return masterBusy;
}
const masterPublic = () => { const m = store.meta('master'); return { setUp: !!(MASTER_ID || MASTER_FILE), url: MASTER_ID ? master.sheetUrl(MASTER_ID) : '', every: MASTER_MIN, ...(m ? { ok: m.ok, error: m.error, at: m.at, checked: m.checked, parts: m.parts || [], harnesses: m.harnesses || [], skipped: m.skipped || [], added: m.added || null } : {}) }; };

/* ---------- the address other computers use (the download link to share, like TELO Parts': http://192.168.1.92:8100/download) ----------
   This PC's own network addresses, the office network first (192.168…, then 10…); 172.16–31 (Hyper-V, WSL, Docker) and
   169.254 (no network) only if there is nothing else. LAN_URL in .env overrides it, for a fixed name or a VPN address. */
const LAN_URL = String(process.env.LAN_URL || '').replace(/\/+$/, '');
function lanAddrs() {
  const all = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map(i => i.address);
  const rank = a => a.startsWith('192.168.') ? 0 : a.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 3 : 2;
  return [...new Set(all)].sort((a, b) => rank(a) - rank(b));
}
const lanUrl = () => LAN_URL || (lanAddrs()[0] ? `http://${lanAddrs()[0]}:${PORT}` : `http://${os.hostname()}:${PORT}`);
const netInfo = () => ({ url: lanUrl(), host: os.hostname(), port: PORT });

/* ---------- what a signed-in page gets ---------- */
function state(me) {
  const log = store.all('log').sort((a, b) => b.ts - a.ts).slice(0, 400).map(pubLog);
  const people = store.all('people').map(p => ({ email: p.email, name: p.name, lastSeen: p.lastSeen || 0, ...(me.admin ? { access: accessOf(p.email), fixed: ADMINS.includes(p.email) } : {}) }));
  return { me, v: store.version(), build: WEB_BUILD, parts: store.all('parts'), bins: store.all('bins'), log, people, config: { domain: DOMAIN, source: store.meta('source') || '', demo: DEMO }, master: masterPublic(), net: netInfo() };
}
/* googleClient: the Desktop client's id, which the desktop app needs to open Google (an id is not a secret) */
const signInConfig = req => ({ domain: DOMAIN, password: !!TEAM_PASSWORD, google: !!signInKind(req), googleSetUp: !!(google.oauthClient('desktop') || google.oauthClient('web')), googleClient: (google.oauthClient('desktop') || {}).id || '', demo: DEMO });

/* ---------- static files ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };
/* a fingerprint of web/ taken at start: open pages compare it after an update and reload when it changed */
const WEB_BUILD = (() => { const h = crypto.createHash('sha1'); const walk = d => { for (const n of fs.readdirSync(d).sort()) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) walk(f); else if (/\.(js|css|html)$/.test(n)) h.update(n).update(fs.readFileSync(f)); } }; try { walk(WEB); } catch (e) { /* no web folder */ } return h.digest('hex').slice(0, 12); })();
function serveStatic(res, p) {
  if (p === '/') p = '/index.html';
  let f; try { f = path.normalize(path.join(WEB, decodeURIComponent(p))); } catch (e) { return send(res, 400, 'Bad request', 'text/plain'); }
  if (!f.startsWith(WEB + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return send(res, 404, 'Not found', 'text/plain');
  const ext = path.extname(f);
  send(res, 200, fs.readFileSync(f), TYPES[ext] || 'application/octet-stream', { 'cache-control': ext === '.png' || f.includes(path.sep + 'vendor' + path.sep) ? 'max-age=86400' : 'no-cache' });
}

/* ---------- routes ---------- */
async function handle(req, res) {
  const u = new URL(req.url, 'http://x'); const p = u.pathname, m = req.method;
  /* never in search engines */
  res.setHeader('x-robots-tag', 'noindex, nofollow, noarchive, nosnippet');
  if (m === 'GET' && p === '/robots.txt') return send(res, 200, 'User-agent: *\nDisallow: /\n', 'text/plain; charset=utf-8');
  /* the updater asks here whether the server is up, and the desktop app finds the server by asking here: it also learns this
     computer's name and addresses, so nobody has to type an address when the PC's address changes */
  if (m === 'GET' && p === '/health') return send(res, 200, { ok: true, app: 'telo-harness', host: os.hostname(), port: PORT, build: WEB_BUILD,
    addrs: lanAddrs() });
  if (m === 'GET' && p === '/auth/google') return googleStart(req, res);
  if (m === 'GET' && p === '/auth/callback') return googleCallback(req, res, u.searchParams);
  if (p === '/download.html') { res.writeHead(302, { location: '/download' }); return res.end(); }
  /* the desktop app's download page and installers */
  if (p === '/download' || p.startsWith('/download/')) { if (await downloads.handle(req, res, p, send, netInfo())) return; }
  if (!p.startsWith('/api/')) { if (m !== 'GET' && m !== 'HEAD') return send(res, 405, 'Not allowed', 'text/plain'); return serveStatic(res, p); }

  /* every change needs the app's own header: a page on another site can't send it (CSRF) */
  if (m !== 'GET' && req.headers['x-telo'] !== '1') throw fail('Missing the app header.', 400);
  if (m === 'POST' && p === '/api/login') { const c = login(await readBody(req, 4096), req); return send(res, 200, { ok: true }, undefined, { 'set-cookie': c }); }
  if (m === 'POST' && p === '/api/login/google') { const c = await loginGoogleApp(await readBody(req, 8192), req); return send(res, 200, { ok: true }, undefined, { 'set-cookie': c }); }
  if (m === 'POST' && p === '/api/login/demo') {
    if (!DEMO) throw fail('Not found', 404);
    const mail = email((await readBody(req, 4096)).email); if (!mail || !mail.endsWith('@' + DOMAIN)) throw fail(`Use a @${DOMAIN} email.`, 403);
    signedIn(mail, '', 'the demo sign-in'); return send(res, 200, { ok: true }, undefined, { 'set-cookie': startSession(mail, 'demo', isHttps(req)) });
  }
  const me = whoIs(req);
  if (m === 'POST' && p === '/api/logout') { endSession(req); return send(res, 200, { ok: true }, undefined, { 'set-cookie': 'telo_harness=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' }); }
  if (!me) return send(res, 401, { error: 'Sign in', config: signInConfig(req) });

  if (m === 'GET' && p === '/api/state') return send(res, 200, state(me));
  /* open pages ask this every few seconds: the data version and which screens the server has */
  if (m === 'GET' && p === '/api/v') return send(res, 200, { v: store.version(), build: WEB_BUILD });
  if (m === 'POST' && p === '/api/op') {
    if (!me.canEdit) throw fail('You have view-only access, so nothing was changed. Ask an admin.', 403);
    const b = await readBody(req), op = Object.prototype.hasOwnProperty.call(OPS, b.op) ? OPS[b.op] : null;
    if (!op) throw fail('Unknown change.');
    return send(res, 200, op(me, b));
  }
  if (m === 'POST' && p === '/api/people') {
    if (!me.admin) throw fail('Only admins can change access.', 403);
    const b = await readBody(req, 4096), mail = email(b.email);
    if (!mail || !mail.endsWith('@' + DOMAIN)) throw fail(`Use a @${DOMAIN} email.`);
    if (!ACCESS.includes(b.access)) throw fail('Access is admin, edit, view or off.');
    if (ADMINS.includes(mail)) throw fail('That person is an admin in the server settings (ADMIN_EMAILS).', 409);
    if (!store.get('people', mail)) store.put('people', mail, { email: mail, name: nameOf(mail), firstSeen: now() }, true);
    store.put('private', mail, { ...(store.get('private', mail) || {}), access: b.access }, true);
    addLog(me, { kind: 'access', note: `${store.get('people', mail).name}: access set to ${b.access}` }); store.changed();
    return send(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/api/master/sync') {
    if (!me.admin) throw fail('Only admins can read the master doc by hand. It is read every few minutes anyway.', 403);
    const r = await syncMaster('by ' + me.name); if (!r) throw fail('The PI Harness Master Doc is not set up here: set MASTER_SHEET_ID in .env.', 409);
    return send(res, 200, { ok: r.ok, error: r.error || '', parts: (r.parts || []).length });
  }
  if (p === '/api/update' && (m === 'GET' || m === 'POST')) {
    if (!me.admin) throw fail('Only admins can update the app.', 403);
    if (m === 'GET') return send(res, 200, await update.status(u.searchParams.get('fetch') === '1'));
    return send(res, 200, await update.start(me.name));
  }
  throw fail('Not found', 404);
}

const server = http.createServer((req, res) => {
  Promise.resolve().then(() => handle(req, res)).catch(e => { if (!e.status || e.status >= 500) console.error(e); if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong on the server.' }); else res.end(); });
});
server.listen(PORT, () => {
  console.log(`TELO Harness Inventory running at http://localhost:${PORT}${DEMO ? '  (demo sign-in on)' : ''}`);
  console.log('Google sign-in:', google.oauthClient('desktop') || google.oauthClient('web') ? 'on' : 'off (set GOOGLE_OAUTH_CLIENT_FILE)');
  if (!TEAM_PASSWORD && !DEMO) console.warn(`TEAM_PASSWORD is empty: anyone who can reach this computer can sign in with a @${DOMAIN} email.`);
});
/* the master doc: read soon after start, then every MASTER_SYNC_MINUTES */
if (MASTER_ID || MASTER_FILE) { setTimeout(() => syncMaster('start').catch(e => crashNote('master doc', e)), 3000).unref(); setInterval(() => syncMaster('every ' + MASTER_MIN + ' min').catch(e => crashNote('master doc', e)), MASTER_MIN * 60000).unref(); }
const bye = () => { store.flush(); process.exit(0); };
process.on('SIGINT', bye); process.on('SIGTERM', bye);
/* a crash is written to logs/crash.log (data saved first); an error from a background job is logged instead of stopping the server */
const CRASH = path.join(ROOT, 'logs', 'crash.log');
const crashNote = (what, e) => { try { fs.mkdirSync(path.dirname(CRASH), { recursive: true }); fs.appendFileSync(CRASH, `${new Date().toISOString()}  ${what}: ${(e && e.stack) || e}\n\n`); } catch (er) { /* nowhere to write */ } };
process.on('uncaughtException', e => { crashNote('crash', e); console.error(e); try { store.flush(); } catch (er) { /* as saved as it gets */ } process.exit(1); });
process.on('unhandledRejection', e => { crashNote('unhandled error (kept running)', e); console.error(e); });
/* a clean stop on Windows, where stopping the task gives no SIGTERM: the updater writes data/stop-now, the server saves and exits */
const STOP = path.join(DATA, 'stop-now'); try { fs.unlinkSync(STOP); } catch (e) { /* none waiting */ }
setInterval(() => { if (!fs.existsSync(STOP)) return; try { fs.unlinkSync(STOP); } catch (e) { /* gone */ } console.log('Stopping: asked by the updater.'); bye(); }, 1000).unref();
