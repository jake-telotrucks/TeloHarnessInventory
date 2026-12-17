/* TELO Harness Inventory: the header, the tabs, every click and keypress, sign-in, and start-up.
   Events are delegated: one click handler reads data-act="…" (as in TELO Parts and TELO PM). */
'use strict';

const TABS = [['home', 'Home'], ['find', 'Find'], ['bins', 'Bins'], ['scan', 'Scan'], ['pack', 'Pack by J#'], ['labels', 'Labels'], ['activity', 'Activity'], ['more', 'Settings']];
const RENDER = { home: renderHome, find: renderFind, bins: renderBins, scan: renderScan, pack: renderPack, labels: renderLabels, activity: renderActivity, more: renderMore };
function renderHeader() {
  if (!S.me) return; const s = stats(), q = S.lblParts.size + S.lblBins.size;
  $('#pills').innerHTML = `${S.stale ? '<button class="pill hot" data-act="reload" title="The server has a newer version of the app">New version: reload</button>' : ''}<span class="pill"><span class="dot"></span>${plural(s.parts, 'part number')}</span><span class="pill"><span class="dot"></span>${plural(s.bins, 'bin')}</span>${s.out ? `<button class="pill bad" data-act="find-f" data-f="out"><span class="dot"></span>${s.out} out</button>` : ''}
    <button class="pill who" data-tab-go="more" title="Signed in as ${esc(S.me.email)}"><span class="av">${esc(S.me.name.charAt(0))}</span>${esc(S.me.name)}</button>`;
  $('#tabs').innerHTML = TABS.map(([id, name]) => `<a href="#${id}" data-tab="${id}" aria-current="${S.tab === id ? 'page' : 'false'}">${name}${id === 'labels' && q ? `<b>${q}</b>` : ''}</a>`).join('');
  $('#banners').innerHTML = S.me.canEdit ? '' : '<div class="banner"><span>You can look things up, but you have view-only access, so scans won\'t change anything. Ask an admin to change it.</span></div>';
  $('#binlist').innerHTML = sortedBins().slice(0, 800).map(c => `<option value="${esc(showLoc(c))}">${esc(binName(c))}</option>`).join('');
}
function renderTab() { RENDER[S.tab](); }
function render() { renderHeader(); renderTab(); if (S.pd) renderPart(); }
function setTab(t, quiet) {
  saveOpenWork();
  if (!RENDER[t]) t = 'home'; S.tab = t; S.limit = 200;
  if (!quiet && location.hash !== '#' + t) history.replaceState(null, '', '#' + t);
  $('#view').innerHTML = SKEL[t](); wrapSearch(); render(); window.scrollTo(0, 0);
  const f = { scan: '#scan', home: '#homeq', find: '#findq', pack: '#packq' }[t]; if (f && (t === 'scan' || matchMedia('(pointer:fine)').matches)) setTimeout(() => { const i = $(f); if (i) i.focus({ preventScroll: true }); }, 0);
}
function goScan(mode) { if (S.tab !== 'scan') setTab('scan'); setMode(mode); }

/* ---------- clicks ---------- */
document.addEventListener('click', async e => {
  const t = e.target;
  const tab = t.closest('[data-tab]'); if (tab) { e.preventDefault(); return setTab(tab.dataset.tab); }
  const go = t.closest('[data-tab-go]'); if (go) return setTab(go.dataset.tabGo);
  const md = t.closest('[data-mode]'); if (md) return goScan(md.dataset.mode);
  const el = t.closest('[data-act]'); if (!el) return;
  if (el.tagName === 'TR' || el.tagName === 'LI') { if (t.closest('a,button,input,label,select') && t.closest('a,button,input,label,select') !== el) return; }
  const a = el.dataset.act, D = el.dataset;
  switch (a) {
    case 'reload': return location.reload();
    case 'part': return openPart(D.pn);
    case 'bin-go': S.binOpen = D.c; S.binQ = ''; closePart(); setTab('bins'); { const b = document.getElementById('bin-' + D.c); if (b) b.scrollIntoView({ block: 'center' }); } return;
    case 'j-go': S.packQ = D.j; closePart(); if (S.tab !== 'pack') return setTab('pack'); $('#packq').value = D.j; renderPack(); return window.scrollTo({ top: 0, behavior: 'smooth' });
    case 'pl-go': S.packQ = D.pl; $('#packq').value = D.pl; renderPack(); return window.scrollTo({ top: 0, behavior: 'smooth' });
    case 'pack-clear': S.packQ = ''; $('#packq').value = ''; renderPack(); return $('#packq').focus();
    case 'sets': S.sets = Math.min(99, Math.max(1, S.sets + +D.d)); LS.set('th_sets', S.sets); return renderPack();
    case 'find-f': S.filter = D.f; if (S.tab !== 'find') { S.q = ''; return setTab('find'); } return renderFind();
    case 'find-more': S.limit += 200; return renderFind();
    case 'scan-mode': return goScan(D.m);
    case 'unk-part': closePart(); goScan('place'); return plStart(D.code);
    case 'unk-bin': { const [acr, n] = locKey(D.code); S.nb = { acr, from: String(n), to: String(n), name: '', code: D.code.includes('.') ? D.code : '' }; S.nbMade = null; return goScan('newbin'); }
    /* scan panels */
    case 'take-dir': S.takeDir = D.v; renderScan(); return focusScan();
    case 'take-step': S.takeStep = Math.min(999, Math.max(1, S.takeStep + +D.d)); renderScan(); return focusScan();
    case 'inv-step': { const i = $('.invn'); if (i) i.value = String(Math.max(0, (parseInt(i.value, 10) || 0) + +D.d)); return; }
    case 'inv-save': return saveInv();
    case 'hold-off': S.holdBin = null; S.last = null; renderScan(); return focusScan();
    case 'hold-bin': return binHoldStart(D.c);
    case 'pend-clear': S.pend = null; S.last = null; renderScan(); return focusScan();
    case 'pl-cancel': { const X = S.pl; await plAutoSave({}, X); if (S.pl === X) S.pl = null; renderScan(); return focusScan(); }
    case 'pl-save': return plSave(!!D.lbl);
    case 'nb-create': return nbCreate();
    case 'nb-labels': for (const c of (S.nbMade || { codes: [] }).codes) if (isBin(c)) S.lblBins.add(c); return setTab('labels');
    case 'scan-undo': return undoScan();
    /* the part window */
    case 'qclear': return clearSearch(document.getElementById(D.for));
    case 'pd-close': return closePart();
    case 'pd-take': if (!guard()) return; return pdOp({ op: 'take', pn: S.pd, n: 1, dir: D.dir });
    case 'pd-count': { const v = $('#pd-qty').value.trim(); if (!/^\d{1,6}$/.test(v)) { toast('Type the count as a whole number', 'bad'); return $('#pd-qty').focus(); } return pdOp({ op: 'count', pn: S.pd, qty: +v }); }
    case 'pd-bin': { const c = normLoc($('#pd-bin').value); if (!c) return toast('Type or scan a bin code', 'bad'); if (!isBin(c)) return toast(`${showLoc(c)} is not a bin yet. Make it on the Bins tab.`, 'bad'); return pdOp({ op: 'tobin', pn: S.pd, bin: c }); }
    case 'pd-unbin': return pdOp({ op: 'tobin', pn: S.pd, bin: '' });
    case 'pd-save': return pdOp({ op: 'part', pn: S.pd, desc: $('#pd-desc').value, maker: $('#pd-maker').value, written: $('#pd-written').value });
    case 'pd-label': if (S.lblParts.has(S.pd)) S.lblParts.delete(S.pd); else S.lblParts.add(S.pd); return render();
    case 'pd-del': { const p = part(S.pd); if (!p || !guard()) return; if (!(await confirmBox(`Remove ${p.pn}?`, `The part and its count of ${p.qty} leave the list. Activity keeps the record, and Undo there puts the part back.`, 'Remove part'))) return; const pn = S.pd; closePart(); return pdOp({ op: 'delpart', pn }); }
    /* bins */
    case 'bin-open': S.binOpen = S.binOpen === D.c ? '' : D.c; return renderBins();
    case 'bin-rename': { const i = $('#bin-name'), name = i.value; i.blur(); return pdOp({ op: 'bin', code: D.c, name }); }
    case 'bin-hold': goScan('tobin'); return binHoldStart(D.c);
    case 'bin-label': if (S.lblBins.has(D.c)) S.lblBins.delete(D.c); else S.lblBins.add(D.c); return render();
    case 'bin-del': if (!(await confirmBox(`Remove bin ${showLoc(D.c)}?`, 'The bin is empty. Its printed label will no longer scan as a bin.', 'Remove bin'))) return; S.binOpen = ''; return pdOp({ op: 'delbin', code: D.c });
    /* labels */
    case 'lbl-print': return lblOut('print');
    case 'lbl-pdf': return lblOut('pdf');
    case 'lbl-zpl': return lblOut('zpl');
    case 'lbl-all-parts': for (const i of $$('[data-lblpn]')) S.lblParts.add(i.dataset.lblpn); return render();
    case 'lbl-no-parts': S.lblParts.clear(); return render();
    case 'lbl-all-bins': for (const c of S.bins.keys()) S.lblBins.add(c); return render();
    case 'lbl-no-bins': S.lblBins.clear(); return render();
    /* activity, settings */
    case 'act-who': S.actWho = D.w; return renderActivity();
    case 'undo': return pdOp({ op: 'undo', id: D.id });
    case 'size': sizeIx = Math.min(SIZES_UI.length - 1, Math.max(0, sizeIx + +D.d)); LS.set('th_size', sizeIx); applySize(); return renderMore();
    case 'theme': LS.set('th_theme', D.v); if (D.v) document.documentElement.setAttribute('data-theme', D.v); else document.documentElement.removeAttribute('data-theme'); return renderMore();
    case 'ver-check': S.ver = null; if (upd.phase !== 'running') upd.phase = ''; return renderMore();
    case 'ver-run': { const d = S.ver; if (!d || !d.ok) return; const n = d.behindCount;
      if (!(await confirmBox('Update TELO Harness Inventory now?', `The server installs ${n === 1 ? 'the newest change' : 'the ' + n + ' newest changes'} and restarts. The app is unavailable for about a minute. If anything goes wrong, the current version stays live.`, 'Update now'))) return;
      try { const r = await api('POST', '/api/update', {}); if (r && r.ok === false) return toast(r.error, 'bad'); upd.phase = 'running'; upd.from = d.current.id; upd.t0 = Date.now(); toast('Updating. This page reloads by itself in about a minute.'); renderMore(); setTimeout(() => loadVersion(false), 5000); } catch (err) { toast(err.message, 'bad'); } return; }
    case 'master-sync': { const b = $('[data-act="master-sync"]'); if (b) { b.disabled = true; b.textContent = 'Reading…'; }
      try { const r = await api('POST', '/api/master/sync', {}); toast(r.ok ? `Read ${plural(r.parts, 'part number')} from the master doc.` : r.error, r.ok ? '' : 'bad'); } catch (err) { toast(err.message, 'bad'); }
      await load(); return render(); }
    case 'dl-copy': { const u = dlUrl(); const done = () => toast('Download page link copied');
      if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(u).then(done, () => toast('Select the link and copy it'));
      /* plain http on the office network: the clipboard API is off there, so copy through a hidden field */
      const t = document.createElement('textarea'); t.value = u; t.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(t); t.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (err) { /* not allowed */ } t.remove(); return ok ? done() : toast('Select the link and copy it'); }
    case 'logout': try { await api('POST', '/api/logout', {}); } catch (err) { /* signed out anyway */ } return location.reload();
  }
});
/* ticks and pickers */
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.lblpn) { if (t.checked) S.lblParts.add(t.dataset.lblpn); else S.lblParts.delete(t.dataset.lblpn); renderHeader(); return renderLblPreview(); }
  if (t.dataset.lblbin) { if (t.checked) S.lblBins.add(t.dataset.lblbin); else S.lblBins.delete(t.dataset.lblbin); renderHeader(); return renderLblPreview(); }
  if (t.id === 'lblsize') { LS.set('th_lblsize', t.value); return renderLblPreview(); }
  if (t.id === 'lbldpi') { LS.set('th_lbldpi', t.value); return renderLblPreview(); }
  if (t.id === 'lbldesc') { S.lblDesc = t.checked; LS.set('th_lbldesc', t.checked ? '1' : '0'); return renderLblPreview(); }
  if (t.dataset.access) { try { await api('POST', '/api/people', { email: t.dataset.access, access: t.value }); toast('Access saved'); } catch (err) { toast(err.message, 'bad'); } await load(); t.blur(); return render(); }
});
/* the search boxes: results follow the typing */
let typeT;
document.addEventListener('input', e => {
  const t = e.target, later = fn => { clearTimeout(typeT); typeT = setTimeout(fn, 120); };
  if (t.id === 'homeq') return later(renderHomeRes);
  if (t.id === 'findq') return later(() => { S.q = t.value; S.limit = 200; renderFind(); });
  if (t.id === 'binq') return later(() => { S.binQ = t.value; renderBins(); });
  if (t.id === 'lblq') return later(() => { S.lblQ = t.value; renderLabels(); });
  if (t.id === 'packq') { S.packQ = t.value.trim(); return renderPack(); }
});
/* ---------- scanning one part after another from Find (or Home) ----------
   Find: Enter (a scan) shows the part in the list, and the number stays in the box, highlighted, so the next scan replaces it.
   A scan made while a part window is open closes it and looks up the new number in the box it came from: on the Find and Home
   tabs that box, on Scan the scan box, elsewhere the part's window straight away. Keys typed into the window's own boxes are
   left alone (except a part number scanned into its count box, which is a scan). */
function findGo(i) {
  const sc = scanCode(i.value); i.value = sc.code; S.q = sc.code; S.limit = 200; renderFind();
  if (sc.code) { i.dataset.done = '1'; if (document.activeElement === i) i.select(); }
  /* the part shows in the list (tap it to open it); no window pops up, so the next scan can follow straight away */
  if (sc.code) beep(known(sc.code) || allParts().some(p => searchHit(p, sc.code)) ? true : false);
}
const isScanned = v => { v = String(v || '').trim(); return !!v && (!/^\d{1,6}$/.test(v) || (v.length >= 5 && !!known(v))); };
function searchScan(v) {
  if (S.tab === 'scan') { onScan(v); showScanned($('#scan'), v); return; }
  const id = S.tab === 'home' ? 'homeq' : S.tab === 'find' ? 'findq' : '', i = id && $('#' + id);
  if (i) { i.value = v; delete i.dataset.done; i.focus(); return id === 'homeq' ? homeGo() : findGo(i); }
  const c = scanCode(v).code, pn = known(c); if (pn) { beep(true); openPart(pn); } else { beep(false); toast(`${c} is not a part here`, 'bad'); }
}
/* scanners that end a scan with no Enter, or with Tab: in the Find and Home boxes a fast burst of keys is a scan too */
const sb = { id: '', t0: 0, t1: 0, n: 0, timer: 0 };
const sbGo = i => { clearTimeout(sb.timer); sb.n = 0; if (i.id === 'findq') findGo(i); else homeGo(); };
document.addEventListener('input', e => {
  const t = e.target; if (t.id !== 'findq' && t.id !== 'homeq') return;
  const now = performance.now(); if (sb.id !== t.id || now - sb.t1 > 100 || t.value.length <= 1) { sb.id = t.id; sb.t0 = now; sb.n = 0; } sb.n++; sb.t1 = now;
  clearTimeout(sb.timer); sb.timer = setTimeout(() => { const i = document.getElementById(sb.id); if (!i || document.activeElement !== i) return;
    if (sb.n >= 4 && (sb.t1 - sb.t0) / Math.max(1, sb.n - 1) < 35) sbGo(i); }, 160);
});
document.addEventListener('keydown', e => {
  const t = e.target; if (t.id !== 'findq' && t.id !== 'homeq') return;
  if (e.key === 'Enter') { clearTimeout(sb.timer); sb.n = 0; return; }
  if (e.key === 'Tab' && sb.n >= 4 && performance.now() - sb.t1 < 120) { e.preventDefault(); sbGo(t); }
}, true);

/* a scanner with no Enter, into the part window's count box: a bin or part number there is a scan, not a count */
const qb = { t0: 0, t1: 0, n: 0, timer: 0 };
document.addEventListener('input', e => {
  const t = e.target; if (t.id !== 'pd-qty') return; const now = performance.now();
  if (now - qb.t1 > 100 || t.value.length <= 1) { qb.t0 = now; qb.n = 0; } qb.n++; qb.t1 = now; clearTimeout(qb.timer);
  qb.timer = setTimeout(() => { const i = $('#pd-qty'); if (!i || qb.n < 3 || (qb.t1 - qb.t0) / Math.max(1, qb.n - 1) >= 35) return;
    const v = i.value; if (isScanned(v) || isBin(normLoc(v))) { i.value = ''; S.pdTyped = null; autoCancel('pd'); pdScan(v); } }, 160);
});
document.addEventListener('keydown', e => { if (e.target.id === 'pd-qty' && e.key === 'Enter') clearTimeout(qb.timer); }, true);

/* a new version on the server: the page reloads itself once nobody has touched it for 15 seconds (anything typed is saved
   first), so every screen runs the newest version without anyone pressing "New version: reload" */
let lastTouch = Date.now();
for (const ev of ['keydown', 'pointerdown', 'input', 'wheel']) document.addEventListener(ev, () => { lastTouch = Date.now(); }, true);
setInterval(async () => {
  if (!S.stale || Date.now() - lastTouch < 15000) return;
  S.stale = false; try { await saveOpenWork(); } catch (e) { /* saved what it could */ } location.reload();
}, 5000);

const dlgScan = { buf: '', t0: 0, t1: 0, timer: 0 };
document.addEventListener('keydown', e => {
  const d = $('#partdlg'), t = e.target; if (!d.open) { dlgScan.buf = ''; return; }
  if (t.matches && t.matches('input,textarea,select')) return;
  const sep = e.ctrlKey && (e.key === ']' || e.code === 'BracketRight') ? BAG_GS : e.ctrlKey && (e.key === '^' || (e.shiftKey && e.code === 'Digit6')) ? BAG_RS : '';
  if (e.ctrlKey && (e.key === 'd' || e.key === 'D') && dlgScan.buf) { e.preventDefault(); return; }
  const finish = () => { clearTimeout(dlgScan.timer); const v = dlgScan.buf; dlgScan.buf = ''; if (v.trim()) pdScan(v); };
  if ((e.key === 'Enter' || e.key === 'Tab') && dlgScan.buf) { e.preventDefault(); e.stopPropagation(); return finish(); }
  if (sep || (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey)) {
    e.preventDefault(); const now = performance.now(); if (!dlgScan.buf) dlgScan.t0 = now; dlgScan.t1 = now; dlgScan.buf += sep || e.key;
    /* a scanner set to send no Enter: a fast burst that stops is a scan */
    clearTimeout(dlgScan.timer); dlgScan.timer = setTimeout(() => { const n = dlgScan.buf.length; if (n >= 3 && (dlgScan.t1 - dlgScan.t0) / Math.max(1, n - 1) < 35) finish(); }, 160);
  }
}, true);

/* ---------- search boxes: a clear button, and each new number replaces the last ----------
   After Enter (or a scan, which ends in Enter) the box's text is marked done: the next number typed or scanned replaces it
   instead of being added on the end. Backspace or the arrow keys keep it to change it. The × button and Esc clear it. */
const SEARCH_IDS = ['scan', 'homeq', 'findq', 'binq', 'packq', 'lblq'];
function wrapSearch() {
  for (const id of SEARCH_IDS) { const i = document.getElementById(id); if (!i || i.parentElement.classList.contains('qbox')) continue;
    const w = document.createElement('span'); w.className = 'qbox' + (i.classList.contains('inp') ? ' small' : ''); i.replaceWith(w); w.appendChild(i);
    w.insertAdjacentHTML('beforeend', `<button type="button" class="qclear" data-act="qclear" data-for="${id}" aria-label="Clear the search" title="Clear">×</button>`); }
}
/* a scan is told apart from typing by speed: when the first three keys of a new run come faster than a person types (under
   35 ms apart), the run is a scan and whatever was in the box before it is dropped, so the box holds only the new number */
const ks = { id: '', last: 0, n: 0, fast: true, pre: null, scan: false };
document.addEventListener('keydown', e => {
  const t = e.target; if (!t || !SEARCH_IDS.includes(t.id) || t.id === 'scan') return;
  if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
  const now = performance.now(), gap = now - ks.last; ks.last = now;
  if (e.key === 'Enter' || e.key === 'Escape' || e.key === 'Tab') { ks.id = ''; return; }
  /* a run is every key until a pause: a bag label's separators (Ctrl+], Ctrl+^, Alt codes) are part of the same run */
  if (ks.id !== t.id || gap > 300) { ks.id = t.id; ks.n = 0; ks.fast = true; ks.scan = false;
    ks.pre = t.selectionStart === t.value.length && t.selectionEnd === t.value.length ? t.value : null; }
  else if (gap >= 35) ks.fast = false;
  if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
  ks.n++;
  /* the third quick character: a scan. What was in the box before it goes, unless that was a bag label being scanned. */
  if (ks.n === 3 && ks.fast && !ks.scan) { ks.scan = true;
    if (ks.pre && !/^\[\)>|[\u241D\u241E\x1d\x1e]/.test(ks.pre) && t.value.length === ks.pre.length + 2 && t.value.startsWith(ks.pre)) { t.value = t.value.slice(ks.pre.length); t.setSelectionRange(t.value.length, t.value.length); } }
}, true);
function clearSearch(i) { if (!i) return; i.value = ''; delete i.dataset.done; i.dispatchEvent(new Event('input', { bubbles: true })); if (i.id === 'findq') { S.q = ''; renderFind(); } i.focus(); }
document.addEventListener('keydown', e => {
  const t = e.target; if (!t || !SEARCH_IDS.includes(t.id)) return;
  if (t.dataset.done) {
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { t.value = ''; delete t.dataset.done; }
    else if (['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) delete t.dataset.done;
  }
  if (e.key === 'Escape' && t.value) { e.preventDefault(); return clearSearch(t); }
  /* Enter: marked done after the box's own Enter handling below has run */
  if (e.key === 'Enter') setTimeout(() => { const i = document.getElementById(t.id); if (i && i.value) { i.dataset.done = '1'; if (document.activeElement === i) i.select(); } }, 0);
}, true);
document.addEventListener('keydown', e => {
  const t = e.target; if (e.key === 'Escape' && t.id === 'findq' && t.value) { t.value = ''; S.q = ''; return renderFind(); }
  if (e.key === '/' && !t.matches('input,textarea,select') && !$('#partdlg').open) { const i = $('#scan') || $('#homeq') || $('#findq') || $('#packq'); if (i) { e.preventDefault(); i.focus(); } return; }
  if (e.key !== 'Enter') return;
  if (t.id === 'homeq') { e.preventDefault(); return homeGo(); }
  /* a scanner on the Find box: the exact part opens */
  if (t.id === 'findq') { e.preventDefault(); return findGo(t); }
  /* a part label scanned into the count box is a scan, never a count */
  if (t.id === 'pd-qty' && isScanned(t.value)) { e.preventDefault(); const v = t.value; t.value = ''; S.pdTyped = null; autoCancel('pd'); return pdScan(v); }
  /* a part number scanned into the bin box: that part's window, and the bin box goes back */
  if (t.id === 'pd-bin' && !isBin(normLoc(t.value)) && known(scanCode(t.value).code)) { e.preventDefault(); const v = t.value; t.value = (S.pdDefaults || {})['pd-bin'] || ''; S.pdTyped = null; autoCancel('pd'); return pdScan(v); }
  if (t.id === 'pd-qty' || t.id === 'pd-bin') { e.preventDefault(); return pdAutoSave(); }
  if (t.id === 'bin-name') { e.preventDefault(); return $('[data-act="bin-rename"]').click(); }
});
/* the close event comes a moment after closing: if another part's window was opened meanwhile (a scan), it stays */
$('#partdlg').addEventListener('close', () => { if ($('#partdlg').open) return; if (S.pd) pdAutoSave(); S.pd = null; if (S.tab === 'scan') focusScan();
  /* back on Find (or Home): the cursor blinks in its box, at the end, ready for the next scan; the old number goes on the next key */
  if (S.tab === 'find' || S.tab === 'home') setTimeout(() => { if ($('#partdlg').open) return; const i = $(S.tab === 'find' ? '#findq' : '#homeq'); if (!i) return;
    if (i.value) i.dataset.done = '1'; i.focus({ preventScroll: true }); i.setSelectionRange(i.value.length, i.value.length); }, 0); });
/* a click on the dimmed page around the part window closes it */
$('#partdlg').addEventListener('click', e => { const d = e.currentTarget; if (e.target !== d) return; const r = d.getBoundingClientRect(); if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return; closePart(); });
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (S.me && RENDER[h] && h !== S.tab) setTab(h, true); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.me) poll(); });

/* ---------- sign-in: TELO email + team password, or Google where Google allows it (as TELO Parts) ---------- */
function showSignIn(cfg, msg) {
  S.me = null; const el = $('#signin'); if (!cfg) cfg = el._cfg || {}; el._cfg = cfg; el.hidden = false; $('#app').hidden = true; { const d = $('#partdlg'); if (d.open) d.close(); }
  $('#signin-sub').textContent = `Sign in with your @${cfg.domain || 'telotrucks.com'} email${cfg.password ? ' and the team password' : ''}.`;
  /* Google: on the host PC's own screen or the https address (a redirect), or inside the desktop app (the app opens the normal browser) */
  const desk = window.teloDesktop && cfg.googleClient;
  $('#signin-pass-row').hidden = !cfg.password || !!cfg.demo; $('#signin-google').hidden = !cfg.google && !desk;
  $('#signin-note').textContent = cfg.demo ? 'Demo: sign in with any name, no password.' : cfg.googleSetUp && !cfg.google && !desk ? 'Google sign-in works in the TELO Harness Inventory desktop app, on the host PC\'s own screen and at the app\'s https address.' : '';
  if (msg !== undefined) $('#signin-msg').textContent = msg || '';
  const i = $('#signin-email'); if (!i.value) i.value = LS.get('th_email', ''); setTimeout(() => (i.value ? $('#signin-pass-row').hidden ? $('#signin-btn') : $('#signin-pass') : i).focus(), 30);
}
$('#signin-form').addEventListener('submit', async e => {
  e.preventDefault(); const cfg = $('#signin')._cfg || {}, mail = $('#signin-email').value.trim().toLowerCase(), b = $('#signin-btn'); b.disabled = true; $('#signin-msg').textContent = '';
  try {
    const r = await fetch(cfg.demo ? '/api/login/demo' : '/api/login', { method: 'POST', headers: { 'x-telo': '1', 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ email: mail.includes('@') ? mail : mail + '@' + (cfg.domain || 'telotrucks.com'), password: $('#signin-pass').value }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Sign-in failed.');
    LS.set('th_email', mail); $('#signin-pass').value = ''; await boot();
  } catch (err) { $('#signin-msg').textContent = err.message; }
  b.disabled = false;
});
$('#signin-google').addEventListener('click', async () => {
  const cfg = $('#signin')._cfg || {}, desk = window.teloDesktop, gb = $('#signin-google');
  if (!desk || !cfg.googleClient) { location.href = '/auth/google'; return; }
  gb.disabled = true; $('#signin-msg').textContent = 'Finish signing in with Google in your browser, then come back here.';
  try {
    const g = await desk.googleSignIn(cfg.googleClient);
    const r = await fetch('/api/login/google', { method: 'POST', headers: { 'x-telo': '1', 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(g) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Sign-in failed.');
    $('#signin-msg').textContent = ''; await boot();
  } catch (err) { $('#signin-msg').textContent = String((err && err.message) || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); }
  gb.disabled = false;
});

/* ---------- start ---------- */
async function boot() {
  applySize();
  const m = location.hash.match(/^#signin-error=(.*)$/); let err = ''; if (m) { try { err = decodeURIComponent(m[1]); } catch (e) { err = 'Sign-in failed.'; } history.replaceState(null, '', location.pathname); }
  try { await load(); } catch (e) { if (e.status === 401) { if (err) $('#signin-msg').textContent = err; return; } $('#signin').hidden = true; $('#app').hidden = false; $('#view').innerHTML = `<div class="empty" style="margin-top:20px">The server could not be reached: ${esc(e.message)} <button class="linkbtn more" data-act="reload">Try again</button></div>`; return; }
  $('#signin').hidden = true; $('#app').hidden = false;
  const h = location.hash.slice(1); setTab(RENDER[h] ? h : 'home', true); poll();
}
boot();
