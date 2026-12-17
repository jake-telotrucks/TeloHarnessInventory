/* TELO Harness Inventory: state, the server connection and the helpers every page uses.
   Plain JavaScript, no framework or build step (like TELO PM). Files load in order: packlists, core, labels, scan, views, main.
   State is one object, S. Each tab has a renderX() that rebuilds its HTML; call render() after changing state.
   Every change goes to the server (op), which checks it, saves it with an Activity entry and sends back what changed. */
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private window */ } } };

const S = {
  d: null, me: null, parts: new Map(), bins: new Map(), log: [], keyIx: new Map(), v: 0, build: '',
  tab: 'home', q: '', filter: 'all', limit: 200, binOpen: '', binQ: '', pd: null,
  mode: LS.get('th_mode', 'lookup'), last: null, recent: [], pend: null, holdBin: null, invPn: null, pl: null, nb: null, nbMade: null,
  takeDir: 'take', takeStep: 1, taken: { n: 0, pns: {} }, scanUndo: [],
  packQ: '', sets: Math.min(99, Math.max(1, Math.round(+LS.get('th_sets', 5)) || 5)),
  lblParts: new Set(), lblBins: new Set(), lblQ: '', lblDesc: LS.get('th_lbldesc', '0') === '1', actWho: 'all', ver: null
};

/* ---------- part numbers and bins ---------- */
/* two spellings of one number (967067-1 on a packing list, 9670671 on the sheet) are the same part:
   compared with punctuation and leading zeros removed */
const key = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '');
/* bin codes are written like TELO Parts' shelves and bins: letters, a number, an optional .number (HB12, HB12.3) */
function normLoc(s) {
  if (s == null) return '';
  let t = String(s).toUpperCase().trim(); if (!t) return '';
  const m = t.match(/^([A-Z]{1,6})\s*-?\s*(\d{1,4})(?:\s*\.\s*(\d{1,3}))?$/);
  if (m) return m[1] + Number(m[2]) + (m[3] ? '.' + Number(m[3]) : '');
  return t.replace(/\s+/g, ' ');
}
const looksLikeBin = c => /^[A-Z]{1,6}\d{1,4}(\.\d{1,3})?$/.test(c);
function showLoc(c) { const m = String(c || '').match(/^([A-Z]+)(\d+)(?:\.(\d+))?$/); return m ? `${m[1]} ${m[2]}${m[3] ? '.' + m[3] : ''}` : (c || ''); }
function locKey(c) { const m = String(c || '').match(/^([A-Z]+)(\d+)(?:\.(\d+))?$/); return m ? [m[1], +m[2], m[3] ? +m[3] : 0] : [String(c || '~'), 0, 0]; }
function cmpLoc(a, b) { if (!a && !b) return 0; if (!a) return 1; if (!b) return -1; const x = locKey(a), y = locKey(b); return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : (x[1] - y[1]) || (x[2] - y[2]); }
const isBin = c => !!c && S.bins.has(c);
const tag = (c, cls = '') => c ? `<span class="tag ${cls}">${esc(showLoc(c))}</span>` : `<span class="tag none ${cls}">No bin</span>`;
const binName = c => (S.bins.get(c) || {}).name || '';
const allParts = () => [...S.parts.values()];
const partsIn = c => allParts().filter(p => p.bin === c).sort((a, b) => a.pn.localeCompare(b.pn, 'en', { numeric: true }));
const sortedBins = () => [...S.bins.keys()].sort(cmpLoc);
/* the part a scanned or typed code means: the exact identifier, or the same number written another way */
function known(code) {
  code = String(code || '').trim(); if (!code) return null;
  if (S.parts.has(code)) return code; if (S.parts.has(code.toUpperCase())) return code.toUpperCase();
  const k = key(code), hit = k ? S.keyIx.get(k) : null; if (hit && hit.length === 1) return hit[0];
  /* the number the master doc says a part is bought as (a Digi-Key number, say), or the doc's number for a part kept here under that one */
  const e = k && S.mk ? S.mk.get(k) || S.ma.get(k) : null; if (!e) return null;
  for (const x of [e.key, ...e.alts.map(a => a.key)]) { const h = S.keyIx.get(x); if (h && h.length === 1) return h[0]; }
  return null;
}
const part = pn => S.parts.get(pn);
/* a scanned code as the part it means: a distributor bag label (bags.js) is read for its maker's number (1P), or its
   distributor number (P) when only that is a part here; anything else is used as it is. { code, bag } */
function scanCode(raw) {
  const bag = readBag(raw);
  if (!bag) { const c = String(raw || '').trim(), mo = c && !known(c) ? mouserMfr(c) : null;
    /* a Mouser bag's first bar code (571-5-963715-1-CT): the maker's number in it */
    if (mo && (known(mo.mfr) || mo.packed || (S.mk && (S.mk.has(key(mo.mfr)) || S.ma.has(key(mo.mfr)))))) return { code: known(mo.mfr) || mo.mfr, bag: { mfr: mo.mfr, dist: c, qty: 0, lot: '', date: '', from: 'Mouser' } };
    return { code: c, bag: null }; }
  const code = (bag.mfr && known(bag.mfr)) || (bag.dist && known(bag.dist)) || bag.mfr || bag.dist;
  return { code, bag };
}
const bagNote = b => b ? `${b.from || 'Bag'} label${b.qty ? `, ${b.qty} in the bag` : ''}` : '';
/* how the maker writes the number, when that differs from the identifier */
const written = p => p.written && p.written !== p.pn ? p.written : '';
/* a part's own maker and description, or the master doc's where the part has none */
const sub = p => { const e = !p.desc || !p.maker ? docOf(p) : null; return [p.maker || (e && e.maker), written(p), p.desc || (e && e.desc)].filter(Boolean).join(' · '); };
const docText = p => docsOf(p).map(e => [e.pn, e.maker, e.desc, e.type, ...e.alts.map(a => a.pn), ...e.notes, ...e.used.map(u => u.h + ' ' + u.j + ' ' + u.d)].join(' ')).join(' ');
function searchHit(p, q) { const k = key(q); return (k && key(p.pn).includes(k)) || (k && p.written && key(p.written).includes(k)) || (k && docsOf(p).some(e => e.alts.some(a => a.key.includes(k)))) || docText(p).toLowerCase().includes(q.toLowerCase()) || (p.pn + ' ' + (p.desc || '') + ' ' + (p.maker || '') + ' ' + (p.type || '') + ' ' + (p.bin ? showLoc(p.bin) + ' ' + p.bin + ' ' + binName(p.bin) : '')).toLowerCase().includes(q.toLowerCase()); }
function qtyChips(p) { return (p.qty <= 0 ? '<span class="chip out">Out</span>' : '') + (p.counted === false ? '<span class="chip warn" title="This number came from the sheet and nobody has counted the part yet">Not counted</span>' : ''); }
const searchUrl = q => 'https://www.google.com/search?udm=2&q=' + encodeURIComponent(q);

/* ---------- the server ---------- */
async function api(method, url, body, keepalive) {
  const r = await fetch(url, { method, keepalive: !!keepalive, headers: { 'x-telo': '1', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  let j = null; try { j = await r.json(); } catch (e) { /* not JSON */ }
  if (r.status === 401) { showSignIn(j && j.config, ''); throw Object.assign(new Error('Sign in first.'), { status: 401, quiet: true }); }
  if (!r.ok) throw Object.assign(new Error((j && j.error) || 'The server did not answer (' + r.status + ').'), { status: r.status });
  return j;
}
function index() {
  S.keyIx = new Map(); for (const p of S.parts.values()) { const k = key(p.pn); if (!S.keyIx.has(k)) S.keyIx.set(k, []); S.keyIx.get(k).push(p.pn); }
  /* the PI Harness Master Doc: each entry by its part number and by the numbers its Notes say it is bought as */
  const m = (S.d && S.d.master) || {}; S.mk = new Map(); S.ma = new Map();
  for (const e of m.parts || []) { S.mk.set(e.key, e); for (const a of e.alts) if (!S.ma.has(a.key)) S.ma.set(a.key, e); }
}
/* the master doc's entries for a part: the same number, the maker's own spelling of it, or the number it is bought as */
function docsOf(p) {
  if (!S.mk || !S.mk.size) return [];
  const out = [], add = e => { if (e && !out.includes(e)) out.push(e); };
  for (const k of [key(p.pn), p.written ? key(p.written) : '']) if (k) { add(S.mk.get(k)); add(S.ma.get(k)); }
  return out;
}
const docOf = p => docsOf(p)[0] || null;
function setState(d) {
  S.d = d; S.me = d.me; S.v = d.v; S.parts = new Map(d.parts.map(p => [p.pn, p])); S.bins = new Map(d.bins.map(b => [b.code, b])); S.log = d.log; index();
  if (S.build && d.build !== S.build) S.stale = true; S.build = S.build || d.build;
  /* a part or bin someone else removed can't stay ticked, held or open */
  if (S.holdBin && !isBin(S.holdBin.loc)) S.holdBin = null; if (S.pend && !S.parts.has(S.pend.pn)) S.pend = null; if (S.invPn && !S.parts.has(S.invPn)) S.invPn = null;
  for (const pn of S.lblParts) if (!S.parts.has(pn)) S.lblParts.delete(pn); for (const c of S.lblBins) if (!S.bins.has(c)) S.lblBins.delete(c);
}
async function load() { setState(await api('GET', '/api/state')); }
/* what a change sent back goes straight into the page, so a scan shows at once */
function applyDelta(r) {
  for (const p of r.parts || []) S.parts.set(p.pn, p); for (const b of r.bins || []) S.bins.set(b.code, b);
  for (const g of r.gone || []) (g.kind === 'parts' ? S.parts : S.bins).delete(g.id);
  for (const e of r.log || []) { const i = S.log.findIndex(x => x.id === e.id); if (i >= 0) S.log[i] = e; else S.log.unshift(e); }
  /* nobody else changed anything in between: this page is up to date. Otherwise the next check reloads everything. */
  S.log.sort((a, b) => b.ts - a.ts); if (r.v && r.pv === S.v) S.v = r.v; index();
}
/* one change. Returns what the server sent ({ ok, msg, ... }), or { ok: false, msg } when it said no. */
/* keepalive: a save started as the window closes still reaches the server */
async function op(body, opts = {}) {
  if (!S.me || !S.me.canEdit) return { ok: false, msg: 'You have view-only access, so nothing was changed.' };
  try { const r = await api('POST', '/api/op', body, opts.keepalive); applyDelta(r); return r; }
  catch (e) { if (e.status === 409 || e.status === 404) load().then(render).catch(() => {}); return { ok: false, msg: e.message, quiet: e.quiet }; }
}
/* every few seconds: has anything changed (someone else's scan), or has the server been updated? */
let pollT = 0;
function poll() {
  clearTimeout(pollT);
  pollT = setTimeout(async () => {
    if (S.me && document.visibilityState !== 'hidden') try { const r = await api('GET', '/api/v'); if (r.build !== S.build) { S.stale = true; renderHeader(); } if (r.v !== S.v) { await load(); render(); } } catch (e) { /* offline or signed out: try again */ }
    poll();
  }, 4000);
}

/* ---------- ui helpers (the same as TELO Parts) ---------- */
let tt; function toast(m, kind) { const t = $('#toast'); t.textContent = m; t.className = 'show' + (kind === 'bad' ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => t.className = '', 2600); }
/* scan sounds: a bright rising two-note chime when a scan works, a soft falling two-note when it doesn't */
let ac; function beep(ok) { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
  const t0 = ac.currentTime + .01;
  const note = (f, at, len, type, vol) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, at);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .012); g.gain.exponentialRampToValueAtTime(.0001, at + len);
    o.connect(g); g.connect(ac.destination); o.start(at); o.stop(at + len + .02); };
  if (ok) { note(1046.5, t0, .12, 'sine', .09); note(1568, t0 + .075, .2, 'sine', .08); note(3136, t0 + .075, .12, 'sine', .012); }
  else { note(392, t0, .16, 'triangle', .11); note(311.1, t0 + .14, .24, 'triangle', .1); } } catch (e) { /* no sound here */ } }
function ago(t) { if (!t) return ''; const s = Math.round((Date.now() - t) / 1000); if (s < 50) return 'just now'; const m = Math.round(s / 60); if (m < 60) return m + ' min ago'; const h = Math.round(m / 60); if (h < 24) return h + ' h ago'; return new Date(t).toLocaleDateString(); }
function confirmBox(title, body, ok) { return new Promise(res => { const d = $('#confirm'); d.returnValue = '0'; $('#confirmbody').innerHTML = `<h3>${esc(title)}</h3><p style="margin:0">${body}</p><footer><button class="btn" data-c="0">Cancel</button><button class="btn primary" data-c="1">${esc(ok)}</button></footer>`;
  d.onclick = e => { const b = e.target.closest('[data-c]'); if (b) d.close(b.dataset.c); }; d.onclose = () => res(d.returnValue === '1'); d.showModal(); }); }
function guard() { if (S.me && S.me.canEdit) return true; toast('You have view-only access to this inventory', 'bad'); return false; }

/* the packing lists, matched to the parts here by number */
const NOPN = new Set(['TBD', '—', 'Pigtail Provided']);
const jIndex = new Map(); PL.forEach((l, i) => { l.no = i + 1; l.js.forEach(([j]) => jIndex.set(j, l)); });
const usedOnCache = new Map();
/* the J numbers a part is packed for */
function usedOn(pn) { const k = key(pn); if (!usedOnCache.has(k)) { const out = []; for (const l of PL) if (l.rows.some(r => !NOPN.has(r.pn) && key(r.pn) === k)) for (const j of l.js) out.push(j); usedOnCache.set(k, out); } return usedOnCache.get(k); }
