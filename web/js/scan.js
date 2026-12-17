/* TELO Harness Inventory: Scan. The same scanning as TELO Parts: a scanner in keyboard mode types the code and presses Enter into one big
   box, each mode does one job, a chime says whether the scan worked, and the big Undo takes back the last scan.
   A part label holds the part number, a bin label holds the bin code (Code 128, printed from the Labels tab). */
'use strict';

/* ---------- scan modes: big, distinct, one job each ---------- */
const SMODES = [
  { id: 'lookup', name: 'Look up', desc: 'Scan a part or a bin to see its quantity and where it lives. Nothing changes.', c: '#56646C',
    ic: '<circle cx="10.5" cy="10.5" r="6.2"/><path d="m15.2 15.2 5.3 5.3"/>' },
  { id: 'take', name: 'Take parts', desc: 'Each scan of a part label takes pieces out of its bin, or adds them back.', c: '#3D6E8A',
    ic: '<path d="M3.5 10 12 13.5 20.5 10"/><path d="M3.5 10v8L12 21.5l8.5-3.5v-8"/><path d="M12 13.5v8"/><path d="M8.5 5.5h7"/>' },
  { id: 'inv', name: 'Fix counts', desc: 'Set the exact number after counting.', c: '#A86A12',
    ic: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M6.5 12h4M8.5 10v4M13.5 12h4"/>' },
  { id: 'tobin', name: 'Part to bin', desc: 'Hold a bin and scan parts into it, or part then bin.', c: '#2F5D9E',
    ic: '<rect x="3" y="3.5" width="8" height="6" rx="1.2"/><path d="M5.5 6.5h3"/><path d="M13.5 6.5h5.5m-2-2 2 2-2 2"/><path d="M3 13.5h18v7H3z"/><path d="M9 13.5v7M15 13.5v7"/>' },
  { id: 'place', name: 'New part', desc: 'A part number that is not here yet: its count, bin and label in one go.', c: '#8A3F6B',
    ic: '<path d="M3.5 4.5h7.2l8.3 8.3-6.2 6.2-8.3-8.3z"/><circle cx="7.6" cy="8.1" r="1.3"/><path d="M14 21h7M17.5 17.5V21"/>' },
  { id: 'newbin', name: 'Create bins', desc: 'Make one bin or a run of them, ready for labels.', c: '#7A4BA6',
    ic: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18M12 4v8" opacity=".55"/><path d="M15 15v4M13 17h4"/>' }
];
const SMODE = Object.fromEntries(SMODES.map(m => [m.id, m]));
if (!SMODE[S.mode]) S.mode = 'lookup';
const smIcon = (m, cls = 'smico') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${m.ic}</svg>`;
const HINT = {
  lookup: 'Scan any part or bin label to see what it is, how many there are and where it goes. Nothing is changed.',
  take: 'Scan a part label each time you take pieces out. Scan it twice for two, or set how many each scan counts for.',
  inv: 'Scan the part label. Its count opens below: change it with the + and − buttons or type the number, then save.',
  tobin: 'Scan a bin label first to hold it open, then scan as many parts as you like: each one moves into that bin. Or scan a part first, then its bin, to move just that one.',
  place: 'Scan or type a part number that is not in the list yet. Enter its count, scan or pick its bin, then save and print its label.',
  newbin: 'Give the bins their letters and numbers (HB 1 to HB 24), or scan a bin label that is not a bin yet. Then print the labels.'
};
/* the scan box keeps the last number scanned, highlighted, so the next scan simply replaces it (main.js clears a box marked
   done on the next key) */
const focusScan = () => { const i = $('#scan'); if (i) { i.focus(); if (i.dataset.done && i.value) i.select(); } };
function showScanned(i, raw) { if (!i) return; const c = scanCode(raw).code; i.value = c; if (c) { i.dataset.done = '1'; if (document.activeElement === i) i.select(); } else delete i.dataset.done; }
function setMode(m) {
  if (m !== S.mode) { saveOpenWork(); S.pend = null; S.invPn = null; S.pl = null; S.holdBin = null; S.last = null; S.nbMade = null; }
  S.mode = m; LS.set('th_mode', m); renderScan(); focusScan();
}
/* the "This session" list keeps each scan with the mode it was made in, and shows only the current mode's */
function pushRecent(ok, text) { S.recent.unshift({ ok, text, t: Date.now(), mode: S.mode }); S.recent = S.recent.slice(0, 200); }

function onScan(raw) {
  /* a Digi-Key (or Mouser) bag: its maker's part number is the code */
  const sc = scanCode(raw), code = sc.code; if (!code) return; S.bag = sc.bag;
  if (sc.bag) pushRecent(true, `${bagNote(sc.bag)}: maker's number ${sc.bag.mfr || '(none)'}${sc.bag.dist ? `, ${sc.bag.from || 'distributor'} ${sc.bag.dist}` : ''}`);
  const pn = known(code), loc = pn ? null : normLoc(code), isL = !!loc && isBin(loc);
  if (S.mode === 'take') { if (pn) return takeOne(pn); if (isL) { beep(false); toast(`Scan a part label to ${S.takeDir === 'add' ? 'add' : 'take'} pieces`, 'bad'); return; } }
  if (S.mode === 'inv') {
    if (pn) { saveOpenWork(); S.invPn = pn; S.last = null; beep(true); pushRecent(true, `${pn}: count open`); renderScan(); setTimeout(() => { const i = $('.invn'); if (i) { i.focus(); i.select(); } }, 30); return; }
    if (isL) { beep(false); toast('Scan a part label to change its count', 'bad'); return; } }
  if (S.mode === 'tobin') {
    if (S.holdBin) { const H = S.holdBin;
      if (pn) { partToBin(pn, H.loc).then(ok => { if (ok && S.holdBin === H && !H.added.includes(pn)) { H.added.push(pn); renderScan(); } }); return; }
      if (isL) { if (loc === H.loc) { beep(true); toast(`Already holding ${showLoc(loc)}`); return; } binHoldStart(loc); return; } }
    if (isL && !S.pend) { binHoldStart(loc); return; }
    if (pn) { S.pend = { pn, at: Date.now() }; beep(true); S.last = { type: 'part', pn, res: { ok: true, info: true, msg: 'Now scan the bin label it lives in.' } }; pushRecent(true, `${pn}: scan the bin next`); renderScan(); return; }
    if (isL) { const p2 = S.pend.pn; S.pend = null; partToBin(p2, loc); return; } }
  if (S.mode === 'place') {
    if (isL && S.pl) { S.pl.bin = loc; S.pl.dirty = true; beep(true); pushRecent(true, `${S.pl.pn}: ${showLoc(loc)}`); renderScan(); plAutoSave(); return; }
    if (isL) { beep(false); toast('Scan or type the part number first', 'bad'); return; }
    saveOpenWork(); plStart(pn || code); return; }
  if (S.mode === 'newbin' && !pn && !isL && looksLikeBin(loc)) { const [acr, n] = locKey(loc); S.nb = { ...(S.nb || {}), acr, from: String(n), to: String(n), code: loc.includes('.') ? loc : '' }; S.nbMade = null; S.last = null; beep(true); renderScan(); return; }
  if (pn) { beep(true); S.last = { type: 'part', pn, res: null }; pushRecent(true, `${pn}: ${part(pn).qty} in ${part(pn).bin ? showLoc(part(pn).bin) : 'no bin'}`); renderScan(); return; }
  if (isL) { beep(true); S.last = { type: 'loc', loc, res: null }; pushRecent(true, `Bin ${showLoc(loc)}: ${plural(partsIn(loc).length, 'part')}`); renderScan(); return; }
  /* a code shaped like a bin (HB 30) is offered as a new bin only when bins with those letters exist, or none exist yet */
  const binLike = looksLikeBin(loc) && (!S.bins.size || [...S.bins.keys()].some(c => locKey(c)[0] === locKey(loc)[0]));
  beep(false); S.last = { type: 'unknown', code, bin: binLike ? loc : '' }; pushRecent(false, `${code}: not a part or bin here`); renderScan();
}

/* ---------- Take parts: each scan of a part label takes pieces off (never below zero), or adds them back ---------- */
async function takeOne(pn) {
  if (!guard()) return; const add = S.takeDir === 'add';
  const r = await op({ op: 'take', pn, n: S.takeStep, dir: S.takeDir });
  if (!r.ok) { if (r.quiet) return; beep(false); S.last = { type: 'part', pn, take: true, res: { ok: false, msg: r.msg } }; pushRecent(false, `${pn}: ${r.msg}`); renderScan(); focusScan(); return; }
  const e = r.log[0]; scanUndoPush(e); S.taken.n += e.qty; S.taken.pns[pn] = (S.taken.pns[pn] || 0) + e.qty;
  beep(true); S.last = { type: 'part', pn, take: true, res: { ok: true, msg: r.msg } }; pushRecent(true, `${pn}: ${add ? 'added' : 'took'} ${e.qty}, ${part(pn).qty} left`); renderScan(); focusScan();
}
function takePanel() {
  const add = S.takeDir === 'add', t = S.taken, np = Object.keys(t.pns).length, last = S.last && S.last.take ? S.last : null, p = last && part(last.pn);
  return `<div class="panel invpanel takepanel" style="--mc:${SMODE.take.c}"><div class="row-flex" style="gap:16px;align-items:center">
    <div style="flex:1;min-width:220px"><div class="muted small">Each scan</div><div class="seg big"><button data-act="take-dir" data-v="take" aria-selected="${!add}">Takes out</button><button data-act="take-dir" data-v="add" aria-selected="${add}">Adds back</button></div></div>
    <div><div class="muted small">Pieces per scan</div><div class="stepbox"><button class="btn" data-act="take-step" data-d="-1" aria-label="One fewer per scan" ${S.takeStep <= 1 ? 'disabled' : ''}>−</button><b>${S.takeStep}</b><button class="btn" data-act="take-step" data-d="1" aria-label="One more per scan">+</button></div></div>
    <div class="takecount"><b>${t.n}</b><span class="muted small">${add ? 'moved' : 'pieces'} this session${t.n ? `, ${plural(np, 'part')}` : ''}</span></div></div>
    ${last && p ? `<div class="takelast ${last.res.ok ? '' : 'bad'}"><b>${esc(p.pn)}</b> ${esc(p.desc || '')} ${tag(p.bin)}<span class="muted small">${esc(last.res.msg)}</span></div>`
      : last ? `<div class="takelast bad"><b>${esc(last.pn)}</b><span class="muted small">${esc(last.res.msg)}</span></div>`
      : `<p class="muted small" style="margin:12px 0 0">Nothing goes below zero. Each scan is its own Activity entry, so Undo puts just that one back.</p>`}</div>`;
}

/* ---------- Fix counts ---------- */
function invPanel() {
  const p = part(S.invPn); if (!p) return '';
  return `<div class="panel invpanel" style="--mc:${SMODE.inv.c}"><div class="head">${tag(p.bin, 'big')}<div style="flex:1;min-width:180px"><div class="pn">${esc(p.pn)}</div><div class="muted small">${esc(sub(p))}</div></div>${qtyChips(p)}</div>
    <div class="invrow"><span class="muted">Counted pieces</span><button class="btn round" data-act="inv-step" data-d="-1" aria-label="One fewer">−</button><input class="invn" inputmode="numeric" autocomplete="off" value="${p.qty}" aria-label="Counted pieces of ${esc(p.pn)}"><button class="btn round" data-act="inv-step" data-d="1" aria-label="One more">+</button>
      <button class="btn primary big" data-act="inv-save">Done</button><span class="autosave" id="inv-status">The count saves by itself as you type it.</span></div>
    <p class="muted small" style="margin:10px 0 0">The count now is ${p.qty}${p.counted === false ? ', from the sheet and not confirmed' : ''}. Saving marks it as counted.</p></div>`;
}
async function saveInv() {
  const i = $('.invn'), pn = S.invPn; if (!i || !pn || !guard()) return; const v = i.value.trim(); autoCancel('inv'); S.invTyped = null;
  if (!/^\d{1,6}$/.test(v)) { beep(false); toast('Type the count as a whole number', 'bad'); i.focus(); return; }
  const r = await op({ op: 'count', pn, qty: +v });
  if (!r.ok) { if (!r.quiet) { beep(false); toast(r.msg, 'bad'); } return; }
  scanUndoPush(r.log[0]); S.invPn = null; beep(true); S.last = { type: 'part', pn, res: { ok: true, msg: r.msg } }; pushRecent(true, `${pn}: count ${+v}`); renderScan(); focusScan();
}

/* ---------- Part to bin: hold a bin open and scan many parts into it ---------- */
async function partToBin(pn, loc) {
  if (!guard()) return false; const was = part(pn).bin;
  const r = await op({ op: 'tobin', pn, bin: loc });
  if (!r.ok) { if (r.quiet) return false; beep(false); S.last = { type: 'part', pn, res: { ok: false, msg: r.msg } }; pushRecent(false, `${pn}: ${r.msg}`); renderScan(); return false; }
  if (r.same) { beep(true); S.last = { type: 'part', pn, res: { ok: true, info: true, msg: r.msg } }; pushRecent(true, `${pn}: already in ${showLoc(loc)}`); renderScan(); return true; }
  scanUndoPush(r.log[0]); beep(true); S.last = { type: 'part', pn, res: { ok: true, msg: r.msg } }; pushRecent(true, `${pn} → ${showLoc(loc)}${was ? ` (was ${showLoc(was)})` : ''}`); renderScan(); return true;
}
function binHoldStart(loc) { S.holdBin = { loc, at: Date.now(), added: [] }; S.pend = null; beep(true); S.last = { type: 'loc', loc, res: { ok: true, info: true, msg: `Holding ${showLoc(loc)}. Scan parts to put them in.` } }; pushRecent(true, `Holding ${showLoc(loc)}`); renderScan(); focusScan(); }
function holdPanel() {
  const H = S.holdBin, pd = S.pend ? part(S.pend.pn) : null;
  if (H) { const inBin = partsIn(H.loc), nm = binName(H.loc);
    return `<div class="holdcard on"><div class="holdtop"><div class="holdid"><span class="holdlbl">Holding bin</span><span class="holdcode">${esc(showLoc(H.loc))}</span>${nm ? `<span class="holdname">${esc(nm)}</span>` : ''}</div><span class="spacer"></span><button class="btn" data-act="hold-off">Done with this bin</button></div>
      <p class="holdsub">Scan parts one after another: each one goes into <b>${esc(showLoc(H.loc))}</b>. Scan a different bin label to switch to that bin.</p>
      <div class="holdcols"><div><div class="holdh"><b>${H.added.length}</b> put in just now</div>${H.added.length ? `<ul>${[...H.added].reverse().slice(0, 12).map(pn => `<li><b>${esc(pn)}</b> ${esc((part(pn) || {}).desc || '')}</li>`).join('')}</ul>` : '<p class="muted small">Nothing yet. Scan a part label.</p>'}</div>
        <div><div class="holdh"><b>${inBin.length}</b> in this bin now</div>${inBin.length ? `<ul>${inBin.slice(0, 12).map(p => `<li><b>${esc(p.pn)}</b> ${esc(p.desc || '')} <span class="muted">× ${p.qty}</span></li>`).join('')}${inBin.length > 12 ? `<li class="muted">and ${inBin.length - 12} more</li>` : ''}</ul>` : '<p class="muted small">Empty.</p>'}</div></div></div>`; }
  if (pd) return `<div class="scanctx"><span class="pendchip" style="margin-left:0">Waiting for the bin label for <b>${esc(pd.pn)}</b> ${esc(pd.desc || '')}<button class="linkbtn more" data-act="pend-clear">Cancel</button></span></div>`;
  const bins = sortedBins();
  return `<div class="holdcard"><div class="holdtop"><div class="holdid"><span class="holdlbl">Hold a bin</span><span class="holdhint">${bins.length ? 'Scan a bin label, or choose the bin below. Then scan parts one after another.' : 'There are no bins yet. Make them in Create bins, print their labels, then come back.'}</span></div></div>
    ${bins.length ? `<div class="bpgrid">${bins.slice(0, 120).map(c => { const k = partsIn(c).length, nm = binName(c); return `<button class="bpb" data-act="hold-bin" data-c="${esc(c)}" title="Hold ${esc(showLoc(c))}${nm ? ` · ${esc(nm)}` : ''}"><b>${esc(showLoc(c))}</b><span>${k ? plural(k, 'part') : 'empty'}</span></button>`; }).join('')}</div>${bins.length > 120 ? `<p class="muted small" style="margin:8px 0 0">Showing the first 120 of ${bins.length} bins. Scan a label for the others.</p>` : ''}` : '<button class="btn" data-mode="newbin" style="margin-top:12px">Create bins</button>'}
    <p class="muted small" style="margin:10px 0 0">To move just one part, scan the part first and then its bin.</p></div>`;
}

/* ---------- New part: one part set up in one go (count, bin, details, label) ---------- */
function plStart(code) {
  const pn = known(code), p = pn && part(pn);
  if (p) S.pl = { pn, isNew: false, qty: String(p.qty), bin: p.bin, desc: p.desc || '', maker: p.maker || '' };
  else { code = String(code).trim().toUpperCase(); if (!/^[A-Z0-9][A-Z0-9 ._\-/+#]{0,39}$/.test(code) || !key(code)) { beep(false); toast('A part number is letters, digits and - . / + # characters', 'bad'); return; }
    if (isBin(normLoc(code))) { beep(false); toast(`${code} is a bin, not a part`, 'bad'); return; }
    S.pl = { pn: code, isNew: true, qty: S.bag && S.bag.qty ? String(S.bag.qty) : '', bin: (S.holdBin && S.holdBin.loc) || '', desc: '', maker: '' }; }
  S.last = null; beep(true); pushRecent(true, p ? `${pn}: already a part, open to change` : `${S.pl.pn}: new part`); renderScan();
  setTimeout(() => { const i = $('[data-pl="qty"]'); if (i) { i.focus(); i.select(); } }, 30);
}
function placePanel() {
  const X = S.pl; if (!X) return '';
  return `<div class="panel invpanel" style="--mc:${SMODE.place.c}"><div class="head">${tag(X.bin, 'big')}<div style="flex:1;min-width:180px"><div class="pn">${esc(X.pn)}</div><div class="muted small">${X.isNew ? 'New part number' : 'Already a part here: change what is wrong, then save'}</div></div><button class="btn" data-act="pl-cancel">Done</button></div>
    <div class="formgrid"><label class="field">Pieces<input class="inp" data-pl="qty" inputmode="numeric" autocomplete="off" value="${esc(X.qty)}" placeholder="0"></label>
      <label class="field">Bin<input class="inp" data-pl="bin" list="binlist" autocomplete="off" value="${esc(X.bin ? showLoc(X.bin) : '')}" placeholder="${S.bins.size ? 'Scan the bin label, or type it' : 'No bins yet'}"></label>
      <label class="field wide">Description<input class="inp" data-pl="desc" maxlength="200" autocomplete="off" value="${esc(X.desc)}" placeholder="What it is (optional)"></label>
      <label class="field">Maker<input class="inp" data-pl="maker" maxlength="60" autocomplete="off" value="${esc(X.maker)}" placeholder="Optional"></label></div>
    <div class="row-flex" style="margin-top:14px"><button class="btn primary big" data-act="pl-save" data-lbl="1">Done, queue its label</button><button class="btn big" data-act="pl-save">Done</button><span class="autosave" id="pl-status">${esc(X.status || 'Pieces and bin save by themselves as you type them.')}</span></div></div>`;
}
async function plSave(queue) {
  const X = S.pl; if (!X || !guard()) return; autoCancel('pl');
  /* nothing to save (already saved by itself): just close */
  if (!X.dirty && !X.isNew) { if (queue) S.lblParts.add(X.pn); S.pl = null; beep(true); S.last = { type: 'part', pn: X.pn, res: { ok: true, msg: `${X.pn} saved.${queue ? ' Its label is waiting on the Labels tab.' : ''}` } }; renderScan(); renderHeader(); focusScan(); return; }
  if (X.qty !== '' && !/^\d{1,6}$/.test(String(X.qty).trim())) { beep(false); toast('Pieces is a whole number', 'bad'); return; }
  const bin = X.bin ? normLoc(X.bin) : ''; if (bin && !isBin(bin)) { beep(false); toast(`${showLoc(bin)} is not a bin yet`, 'bad'); return; }
  const r = await op({ op: 'part', pn: X.pn, bin, desc: X.desc, maker: X.maker, ...(String(X.qty).trim() !== '' ? { qty: +X.qty } : {}) });
  if (!r.ok) { if (!r.quiet) { beep(false); toast(r.msg, 'bad'); } return; }
  if (r.log[0]) scanUndoPush(r.log[0]); if (queue) S.lblParts.add(X.pn);
  S.pl = null; beep(true); S.last = { type: 'part', pn: X.pn, res: { ok: true, msg: r.msg + (queue ? ' Its label is waiting on the Labels tab.' : '') } }; pushRecent(true, `${X.pn}: saved`); renderScan(); renderHeader(); focusScan();
}

/* ---------- Create bins ---------- */
function nextBinGuess() { const fam = new Map(); for (const c of S.bins.keys()) { const [a, n] = locKey(c); if (/^[A-Z]+$/.test(a)) fam.set(a, Math.max(fam.get(a) || 0, n)); } const top = [...fam].sort((x, y) => y[1] - x[1])[0]; return top ? { acr: top[0], from: String(top[1] + 1), to: String(top[1] + 1) } : { acr: 'HB', from: '1', to: '24' }; }
function newBinForm(where) {
  const N = S.nb || (S.nb = { ...nextBinGuess(), name: '' }), from = +N.from || 0, to = +N.to || from, n = N.code ? 1 : Math.max(0, to - from + 1);
  const made = S.nbMade;
  return `<div class="panel ${where === 'scan' ? 'invpanel' : ''}" style="--mc:${SMODE.newbin.c}"><h3 style="margin:0 0 10px">Create bins</h3>
    <div class="formgrid bins"><label class="field">Letters<input class="inp" data-nb="acr" maxlength="6" autocapitalize="characters" autocomplete="off" value="${esc(N.acr)}" placeholder="HB"></label>
      <label class="field">From number<input class="inp" data-nb="from" inputmode="numeric" autocomplete="off" value="${esc(N.from)}"></label>
      <label class="field">To number<input class="inp" data-nb="to" inputmode="numeric" autocomplete="off" value="${esc(N.to)}"></label>
      <label class="field wide">Name<input class="inp" data-nb="name" maxlength="60" autocomplete="off" value="${esc(N.name || '')}" placeholder="What goes in them (optional)"></label></div>
    <div class="row-flex" style="margin-top:14px"><button class="btn primary big" data-act="nb-create" id="nb-go">${N.code ? `Create ${esc(showLoc(N.code))}` : n === 1 ? `Create ${esc(N.acr)} ${from}` : n > 1 ? `Create ${n} bins: ${esc(N.acr)} ${from} to ${esc(N.acr)} ${to}` : 'Create bins'}</button>
      <span class="muted small">A bin code is letters and a number, like HB 12. The bin label holds that code, the same kind of label TELO Parts prints.</span></div>
    ${made ? `<div class="flash good" style="margin:14px 0 0">${esc(made.msg)} <button class="linkbtn more" data-act="nb-labels">Queue ${made.codes.length === 1 ? 'its label' : 'their labels'}</button></div>` : ''}</div>`;
}
async function nbCreate() {
  const N = S.nb; if (!N || !guard()) return;
  const r = await op(N.code ? { op: 'bins', code: N.code, name: N.name || '' } : { op: 'bins', acr: N.acr, from: N.from, to: N.to || N.from, name: N.name || '' });
  if (!r.ok) { if (!r.quiet) { beep(false); toast(r.msg, 'bad'); } return; }
  scanUndoPush(r.log[0]); S.nbMade = { msg: r.msg, codes: r.bins.map(b => b.code) }; S.nb = { ...nextBinGuess(), name: N.name || '' }; S.nb.to = S.nb.from;
  beep(true); pushRecent(true, r.msg); render(); renderHeader();
}

/* ---------- big Undo on the Scan page: takes back the last change made in this mode ---------- */
function scanUndoPush(e) { if (!e) return; S.scanUndo.unshift({ mode: S.mode, id: e.id, label: `${e.pn ? e.pn + ': ' : ''}${e.note}` }); S.scanUndo = S.scanUndo.slice(0, 40); }
const scanUndoTop = () => S.scanUndo.find(x => x.mode === S.mode);
async function undoScan() {
  const u = scanUndoTop(); if (!u || !guard()) return;
  const r = await op({ op: 'undo', id: u.id });
  S.scanUndo.splice(S.scanUndo.indexOf(u), 1);
  if (!r.ok) { if (!r.quiet) { beep(false); toast(r.msg, 'bad'); } renderScan(); return; }
  if (S.holdBin) S.holdBin.added = S.holdBin.added.filter(pn => part(pn) && part(pn).bin === S.holdBin.loc);
  S.last = null; beep(true); pushRecent(true, `Undone: ${u.label}`.slice(0, 90)); toast(`Undone: ${u.label}`.slice(0, 90)); render(); renderHeader(); focusScan();
}
function scanUndoBtn() { const u = scanUndoTop();
  return `<button class="undobig" data-act="scan-undo" ${u ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg><span><b>Undo last scan</b><small>${u ? esc(`Takes back ${u.label}`.slice(0, 110)) : 'Nothing to undo yet'}</small></span></button>`; }

/* ---------- the page ---------- */
const flash = r => r && r.msg ? `<div class="flash ${r.info ? 'info' : r.ok ? 'good' : 'bad'}">${esc(r.msg)}</div>` : '';
function partCard(p, res) {
  const js = usedOn(p.pn);
  return `<div class="panel">${flash(res)}<div class="head"><div>${tag(p.bin, 'huge')}${p.bin && binName(p.bin) ? `<div class="muted small" style="margin-top:6px">${esc(binName(p.bin))}</div>` : ''}</div>
    <div style="flex:1;min-width:200px"><div class="pn">${esc(p.pn)}</div><div class="desc">${esc(p.desc || '')}</div><div class="muted small">${esc([p.maker, written(p)].filter(Boolean).join(' · '))}</div></div><button class="btn" data-act="part" data-pn="${esc(p.pn)}">Open</button></div>
    <div class="qtys"><div><b>${p.qty}</b><span>On hand</span></div><div><b>${p.bin ? esc(showLoc(p.bin)) : '–'}</b><span>Bin</span></div><div><b>${js.length || '–'}</b><span>${js.length === 1 ? 'J number uses it' : 'J numbers use it'}</span></div></div>
    ${qtyChips(p) || S.bag ? `<div class="chips" style="margin-top:12px">${qtyChips(p)}${S.bag ? `<span class="chip none" title="Read from the bag's 2D code">${esc(bagNote(S.bag))}${S.bag.dist ? ' · ' + esc(S.bag.dist) : ''}</span>` : ''}</div>` : ''}</div>`;
}
function binCard(loc, res) {
  const ps = partsIn(loc);
  return `<div class="panel">${flash(res)}<div class="head">${tag(loc, 'huge')}<div style="flex:1"><div class="pn">${esc(binName(loc) || 'Bin ' + showLoc(loc))}</div><div class="muted">${plural(ps.length, 'part')} stored here, ${plural(ps.reduce((a, p) => a + p.qty, 0), 'piece')}</div></div></div>
    ${ps.length ? `<ul class="plist" style="margin-top:12px">${ps.map(p => `<li class="click" data-act="part" data-pn="${esc(p.pn)}"><b style="min-width:120px">${esc(p.pn)}</b><span style="flex:1">${esc(p.desc || '')}</span>${qtyChips(p)}<span class="qn">${p.qty}</span></li>`).join('')}</ul>` : '<p class="muted" style="margin:12px 0 0">Nothing in this bin yet. Switch to Part to bin and scan parts into it.</p>'}</div>`;
}
function renderScan() {
  if (!$('#scan')) return;
  const M = SMODE[S.mode];
  $('#modes').innerHTML = SMODES.map(m => `<button class="smode ${S.mode === m.id ? 'on' : ''}" data-mode="${m.id}" role="radio" aria-checked="${S.mode === m.id}" style="--mc:${m.c}">${smIcon(m)}<span class="smt">${esc(m.name)}</span><span class="smd">${esc(m.desc)}</span></button>`).join('');
  $('#scanrow').style.setProperty('--mc', M.c);
  $('#modelabel').innerHTML = `${smIcon(M, 'smico sm')}<span>${esc(M.name)}</span>`;
  $('#scan').placeholder = S.mode === 'take' ? `Scan a part label to ${S.takeDir === 'add' ? 'add' : 'take'} ${S.takeStep === 1 ? 'one' : S.takeStep}` : S.mode === 'inv' ? 'Scan a part label' : S.mode === 'tobin' ? (S.holdBin ? `Scan a part to put in ${showLoc(S.holdBin.loc)}` : S.pend ? `Now scan the bin for ${S.pend.pn}` : 'Scan a bin to hold it, or a part')
    : S.mode === 'place' ? (S.pl ? `Scan the bin for ${S.pl.pn}` : 'Scan or type the new part number') : S.mode === 'newbin' ? 'Scan a new bin label, or fill in below' : 'Scan a part or a bin';
  $('#modehint').textContent = HINT[S.mode] || '';
  $('#scanundo').innerHTML = S.mode === 'lookup' ? '' : scanUndoBtn();
  /* a panel someone is typing in is left alone, so the typing is not lost */
  const sp = $('#scanpanel'), typing = sp.contains(document.activeElement) && document.activeElement.matches('input') && sp.dataset.for === S.mode + (S.invPn || '') + (S.pl ? S.pl.pn : '');
  if (!typing) { sp.dataset.for = S.mode + (S.invPn || '') + (S.pl ? S.pl.pn : ''); sp.innerHTML = S.mode === 'take' ? takePanel() : S.mode === 'inv' ? invPanel() : S.mode === 'tobin' ? holdPanel() : S.mode === 'place' ? placePanel() : S.mode === 'newbin' ? newBinForm('scan') : ''; }
  const L = S.last; let h = '';
  if (!L) h = S.mode === 'take' || (S.mode === 'inv' && S.invPn) || (S.mode === 'place' && S.pl) || S.mode === 'newbin' || S.mode === 'tobin' ? '' : `<div class="empty">Point the scanner at a label. The scanner types the code and presses Enter, so there's nothing to click.</div>`;
  else if (L.type === 'unknown') h = `<div class="panel"><div class="flash bad">"${esc(L.code)}" isn't a part or a bin here.</div><div class="row-flex"><button class="btn primary" data-act="unk-part" data-code="${esc(L.code)}">Add ${esc(L.code)} as a new part</button>${L.bin ? `<button class="btn" data-act="unk-bin" data-code="${esc(L.bin)}">Create bin ${esc(showLoc(L.bin))}</button>` : ''}</div><p class="muted small" style="margin:10px 0 0">This app keeps its own part list. A number is only known here once someone adds it.</p></div>`;
  else if (L.type === 'part' && L.take) h = '';
  else if (L.type === 'part') h = part(L.pn) ? partCard(part(L.pn), L.res) : '';
  else if (L.type === 'loc') h = isBin(L.loc) ? binCard(L.loc, L.res) : '';
  $('#scanresult').innerHTML = h;
  $('#recenth').textContent = `This session · ${M.name}`;
  const RC = S.recent.filter(r => r.mode === S.mode).slice(0, 12);
  $('#recent').innerHTML = RC.length ? RC.map(r => `<li><span class="${r.ok ? 'ok-t' : 'bad-t'}" aria-label="${r.ok ? 'OK' : 'Problem'}">${r.ok ? '✓' : '✕'}</span><span style="flex:1">${esc(r.text)}</span><span class="muted small">${new Date(r.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></li>`).join('') : '<li class="muted">Nothing scanned in this mode yet.</li>';
}

/* ---------- auto-save: pieces and bins typed in are saved by themselves ----------
   New part saves a moment after typing stops, at once when a bin is scanned or picked, and when it is closed, another part
   is scanned, the mode or tab changes, or the window is hidden or closed. Fix counts and the part window do the same for
   their count and bin. Nothing is saved for a new part until it has pieces, a bin or details. Undo still takes it back. */
const AUTO = new Map();
function autoLater(k, fn, ms = 1200) { clearTimeout(AUTO.get(k)); AUTO.set(k, setTimeout(() => { AUTO.delete(k); fn(); }, ms)); }
const autoCancel = k => { clearTimeout(AUTO.get(k)); AUTO.delete(k); };
function plStatus(X, text, bad) { if (X) X.status = text; const el = $('#pl-status'); if (el && S.pl === X) { el.textContent = text; el.classList.toggle('bad', !!bad); } }
function plChanged(k) { if (!S.pl) return; S.pl.dirty = true; plStatus(S.pl, 'Not saved yet…'); if (k === 'bin' && S.pl.bin && binReady(S.pl.bin)) return plAutoSave(); autoLater('pl', () => plAutoSave(), k === 'bin' ? 600 : 1200); }
async function plAutoSave(opts = {}, X = S.pl) {
  if (!X) return true; autoCancel('pl'); if (!X.dirty) return true; if (X.busy) { X.again = true; return true; }
  const q = String(X.qty).trim(), bin = X.bin ? normLoc(X.bin) : '';
  if (X.isNew && q === '' && !bin && !X.desc && !X.maker) return true;
  if (q !== '' && !/^\d{1,6}$/.test(q)) { plStatus(X, 'Pieces is a whole number. Not saved yet.', true); return false; }
  const binOk = !bin || isBin(bin);
  X.dirty = false; X.busy = true; plStatus(X, 'Saving…');
  const r = await op({ op: 'part', pn: X.pn, desc: X.desc, maker: X.maker, ...(binOk ? { bin } : {}), ...(q !== '' ? { qty: +q } : {}) }, opts);
  X.busy = false;
  if (!r.ok) { X.dirty = true; if (!r.quiet) plStatus(X, 'Not saved: ' + r.msg, true); return false; }
  if (r.log && r.log[0]) scanUndoPush(r.log[0]);
  if (X.isNew) { X.isNew = false; pushRecent(true, `${X.pn}: added${q !== '' ? `, ${q} pieces` : ''}${binOk && bin ? ` in ${showLoc(bin)}` : ''}`); }
  plStatus(X, binOk ? `Saved ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : `Saved, but ${showLoc(bin)} is not a bin yet, so the bin is not set.`, !binOk);
  if (X.again) { X.again = false; X.dirty = true; return plAutoSave(opts, X); }
  return true;
}
/* Fix counts: the number typed in the count box */
function invChanged(i) { S.invTyped = { pn: S.invPn, v: i.value.trim() }; const el = $('#inv-status'); if (el) { el.textContent = 'Not saved yet…'; el.classList.remove('bad'); } autoLater('inv', () => invAutoSave()); }
async function invAutoSave(opts = {}) {
  autoCancel('inv'); const t = S.invTyped; if (!t || !t.pn) return true; const p = part(t.pn); S.invTyped = null;
  /* a part label scanned into the box by mistake is not a count */
  if (!/^\d{1,6}$/.test(t.v) || (t.v.length >= 5 && known(t.v)) || !p || (+t.v === p.qty && p.counted !== false)) return true;
  const r = await op({ op: 'count', pn: t.pn, qty: +t.v }, opts), el = $('#inv-status');
  if (!r.ok) { if (el && !r.quiet) { el.textContent = 'Not saved: ' + r.msg; el.classList.add('bad'); } return false; }
  scanUndoPush(r.log[0]); pushRecent(true, `${t.pn}: count ${+t.v}`);
  if (el && S.invPn === t.pn) el.textContent = `Saved ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  return true;
}
/* everything typed and not saved yet, saved now (closing a panel, another scan, another mode or tab, the window closing) */
function saveOpenWork(opts = {}) { const a = [plAutoSave(opts), invAutoSave(opts)]; if (typeof pdAutoSave === 'function') a.push(pdAutoSave(opts)); return Promise.all(a); }
addEventListener('pagehide', () => saveOpenWork({ keepalive: true }));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveOpenWork({ keepalive: true }); });

/* ---------- the scanner ---------- */
/* a scanner in keyboard mode types the code and presses Enter (or Tab) */
const burst = { t0: 0, t1: 0, n: 0, timer: 0 };
document.addEventListener('keydown', e => {
  const t = e.target;
  /* the separators inside a bag label's 2D code: a scanner in keyboard mode sends GS as Ctrl+], RS as Ctrl+^ and the end
     (EOT) as Ctrl+D. Kept as ␝ and ␞ so bags.js can split the fields (and Ctrl+D doesn't open the browser's bookmark box). */
  if (e.ctrlKey && !e.altKey && !e.metaKey && t.matches && t.matches('input[type="text"],input[type="search"],input:not([type])')) {
    const sep = e.key === ']' || e.code === 'BracketRight' ? BAG_GS : e.key === '^' || (e.shiftKey && (e.key === '6' || e.code === 'Digit6')) ? BAG_RS : '';
    if (sep) { e.preventDefault(); t.setRangeText(sep, t.selectionStart, t.selectionEnd, 'end'); t.dispatchEvent(new Event('input', { bubbles: true })); return; }
    if ((e.key === 'd' || e.key === 'D') && /^\[\)>/.test(t.value)) { e.preventDefault(); return; }
  }
  if (t.id === 'scan' && (e.key === 'Enter' || e.key === 'Tab')) { if (e.key === 'Tab' && !t.value) return; e.preventDefault(); clearTimeout(burst.timer); const v = t.value; t.value = ''; onScan(v); showScanned($('#scan'), v); return; }
  /* a count box: Enter saves it. A part label scanned into it by mistake is handled as a scan, and the box goes back to its number. */
  if (t.classList && t.classList.contains('invn') && e.key === 'Enter') { e.preventDefault(); const v = t.value.trim();
    if (!/^\d{1,6}$/.test(v) || (v.length >= 5 && known(v))) { t.value = String((part(S.invPn) || {}).qty ?? ''); t.blur(); onScan(v); return; } saveInv(); return; }
  if (t.dataset && t.dataset.pl && e.key === 'Enter') { e.preventDefault(); if (t.dataset.pl === 'bin') plField(t); plSave(false); return; }
  if (t.dataset && t.dataset.nb && e.key === 'Enter') { e.preventDefault(); nbCreate(); return; }
  /* on the Scan tab, a scan made while nothing is selected still lands in the scan box */
  if (S.tab === 'scan' && (t === document.body || t === document.documentElement) && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) focusScan();
});
document.addEventListener('change', e => { const t = e.target; if ((t.id === 'pd-qty' || t.id === 'pd-bin') && S.pd) pdAutoSave(); if (t.dataset && t.dataset.pl === 'bin' && S.pl) { plField(t); plAutoSave(); } if (t.classList && t.classList.contains('invn') && S.invPn) invAutoSave(); });
/* scanners set to send no Enter still work: a burst of keystrokes faster than any person types is treated as one scan */
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'scan') { const now = performance.now(); if (t.value.length <= 1 || now - burst.t1 > 100) { burst.t0 = now; burst.n = 0; } burst.n++; burst.t1 = now; clearTimeout(burst.timer);
    burst.timer = setTimeout(() => { const i = $('#scan'); if (!i) return; const v = i.value, avg = (burst.t1 - burst.t0) / Math.max(1, burst.n - 1); if (v.length >= 3 && burst.n >= 3 && avg < 35) { i.value = ''; onScan(v); showScanned($('#scan'), v); } }, 140); return; }
  if (t.classList && t.classList.contains('invn') && S.invPn) invChanged(t);
  if ((t.id === 'pd-qty' || t.id === 'pd-bin') && S.pd) pdChanged(t);
  if (t.dataset && t.dataset.pl && S.pl) plField(t);
  if (t.dataset && t.dataset.nb) { S.nb = S.nb || {}; const k = t.dataset.nb; S.nb[k] = k === 'acr' ? t.value.toUpperCase().replace(/[^A-Z]/g, '') : k === 'name' ? t.value : t.value.replace(/\D/g, ''); S.nb.code = '';
    if (k === 'from' && (+S.nb.to || 0) < (+S.nb.from || 0)) { S.nb.to = S.nb.from; const o = $('[data-nb="to"]'); if (o) o.value = S.nb.to; }
    const N = S.nb, from = +N.from || 0, to = +N.to || from, n = Math.max(0, to - from + 1), b = $('#nb-go'); if (b) b.textContent = n === 1 ? `Create ${N.acr} ${from}` : n > 1 ? `Create ${n} bins: ${N.acr} ${from} to ${N.acr} ${to}` : 'Create bins'; }
});
function plField(t) { const k = t.dataset.pl; S.pl[k] = k === 'bin' ? normLoc(t.value) : t.value; plChanged(k); }
