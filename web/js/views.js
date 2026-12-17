/* TELO Harness Inventory: the pages. Home (search and what needs attention), Find (every part with its quantity and bin), Bins,
   Pack by J number, Labels, Activity and Settings, plus the part window. Each tab has a skeleton (drawn once, so boxes
   being typed in keep their text) and a renderX() that fills it in. */
'use strict';

const stats = () => { const ps = allParts(); return { parts: ps.length, pieces: ps.reduce((a, p) => a + p.qty, 0), bins: S.bins.size, nobin: ps.filter(p => !p.bin).length, out: ps.filter(p => p.qty <= 0).length, uncounted: ps.filter(p => p.counted === false).length }; };

/* ---------- home ---------- */
const SKEL = {
  home: () => `<section class="hero"><span class="kicker">TELO Harness Inventory</span><h2>Find a part, how many there are, and its bin</h2>
      <div class="scanrow"><input id="homeq" type="search" placeholder="Type or scan a part number, a bin or a J number" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" aria-label="Find a part, a bin or a J number"></div>
      <div id="homeres"></div></section>
    <div class="tiles" id="hometiles"></div>
    <div class="cols2"><section class="panel" id="homeattn"></section><section class="panel" id="homeact"></section></div>`,
  find: () => `<div class="panel"><div class="scanrow"><input id="findq" type="search" placeholder="Type or scan a part number, or type a description, maker or bin" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-label="Find a part" value="${esc(S.q)}"></div>
      <div class="filters" id="findfilters"></div></div><div id="findlist"></div>`,
  bins: () => `<div id="binmake"></div><div class="panel" style="margin-top:14px"><div class="scanrow"><input id="binq" type="search" class="mid" placeholder="Find a bin by code, name or a part in it" autocomplete="off" spellcheck="false" aria-label="Find a bin" value="${esc(S.binQ)}"></div></div><div id="binlist"></div>`,
  scan: () => `<div class="smrow" id="modes" role="radiogroup" aria-label="Scan mode"></div>
    <div class="panel" style="margin-top:14px"><div class="modelabel" id="modelabel"></div><div class="scanrow" id="scanrow"><input id="scan" aria-label="Scan a label" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go"></div><p class="hint" id="modehint"></p><div id="scanundo"></div></div>
    <div id="scanpanel"></div><div id="scanresult" style="margin-top:14px"></div>
    <h3 class="sech" id="recenth"></h3><ul class="plist panel" id="recent"></ul>`,
  pack: () => `<div class="panel"><div class="scanrow"><input id="packq" type="search" placeholder="Type a J number, like J9" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" aria-label="Find a J number or packing list" value="${esc(S.packQ)}"><button class="btn" data-act="pack-clear">Clear</button></div><p class="hint" id="packhint"></p></div><div id="packview"></div>`,
  labels: () => `<div class="panel"><div class="row-flex" style="gap:12px;align-items:flex-end"><label class="field">Label size<select class="inp" id="lblsize">${Object.keys(SIZES).map(k => `<option value="${k}" ${LS.get('th_lblsize', '2x1') === k ? 'selected' : ''}>${k.replace('x', ' × ')} in</option>`).join('')}</select></label>
      <label class="field">Printer<select class="inp" id="lbldpi"><option value="203" ${LS.get('th_lbldpi', '203') === '203' ? 'selected' : ''}>203 dpi</option><option value="300" ${LS.get('th_lbldpi', '203') === '300' ? 'selected' : ''}>300 dpi</option></select></label>
      <label class="check"><input type="checkbox" id="lbldesc" ${S.lblDesc ? 'checked' : ''}> Description on part labels</label><span class="spacer"></span>
      <button class="btn primary big" data-act="lbl-print">Print</button><button class="btn" data-act="lbl-pdf">Download PDF</button><button class="btn" data-act="lbl-zpl">Download ZPL</button></div>
      <p class="hint" id="lblhint"></p><div class="lblprev" id="lblprev"></div></div>
    <div class="cols2" style="margin-top:14px"><section class="panel"><div class="row-flex"><h3 style="margin:0">Part labels</h3><span class="spacer"></span><button class="linkbtn more" data-act="lbl-all-parts">Tick all shown</button><button class="linkbtn more" data-act="lbl-no-parts">Untick all</button></div>
        <input id="lblq" type="search" class="inp" style="margin:10px 0" placeholder="Find a part" autocomplete="off" value="${esc(S.lblQ)}" aria-label="Find a part to label"><div id="lblparts"></div></section>
      <section class="panel"><div class="row-flex"><h3 style="margin:0">Bin labels</h3><span class="spacer"></span><button class="linkbtn more" data-act="lbl-all-bins">Tick all</button><button class="linkbtn more" data-act="lbl-no-bins">Untick all</button></div><div id="lblbins" style="margin-top:10px"></div></section></div>`,
  activity: () => `<div class="panel"><div class="filters" id="actfilters"></div></div><div id="actlist"></div>`,
  more: () => `<div class="cols2" id="morecards"></div>`
};
function homeMatches(q) {
  const out = [], u = q.toUpperCase().replace(/\s+/g, ''), loc = normLoc(q);
  const j = /^\d{1,3}$/.test(u) ? 'J' + u : u;
  if (isBin(loc)) out.push({ t: 'bin', loc });
  for (const p of allParts().filter(p => searchHit(p, q)).sort((a, b) => (key(a.pn) === key(q) ? 0 : 1) - (key(b.pn) === key(q) ? 0 : 1) || a.pn.localeCompare(b.pn, 'en', { numeric: true })).slice(0, 7)) out.push({ t: 'part', p });
  if (jIndex.has(j)) out.push({ t: 'j', j });
  for (const c of sortedBins()) if (c !== loc && out.length < 10 && (c.includes(u) || binName(c).toLowerCase().includes(q.toLowerCase()))) out.push({ t: 'bin', loc: c });
  return out;
}
function renderHomeRes() {
  const el = $('#homeres'), i = $('#homeq'); if (!el || !i) return; const q = i.value.trim();
  if (!q) { el.innerHTML = ''; return; }
  const m = homeMatches(q);
  el.innerHTML = m.length ? `<ul class="reslist">${m.map(x => x.t === 'part' ? `<li class="click" data-act="part" data-pn="${esc(x.p.pn)}">${tag(x.p.bin)}<b>${esc(x.p.pn)}</b><span class="rdesc">${esc(sub(x.p))}</span>${qtyChips(x.p)}<span class="qn">${x.p.qty}</span></li>`
    : x.t === 'bin' ? `<li class="click" data-act="bin-go" data-c="${esc(x.loc)}">${tag(x.loc)}<b>Bin ${esc(showLoc(x.loc))}</b><span class="rdesc">${esc(binName(x.loc))}</span><span class="muted small">${plural(partsIn(x.loc).length, 'part')}</span></li>`
    : `<li class="click" data-act="j-go" data-j="${esc(x.j)}"><span class="tag alt">${esc(x.j)}</span><b>${esc(jIndex.get(x.j).js.find(([n]) => n === x.j)[1])}</b><span class="rdesc">Packing list ${esc(jIndex.get(x.j).id)}</span><span class="muted small">Pack by J#</span></li>`).join('')}</ul>`
    : `<div class="resnone">Nothing here matches "${esc(q)}".${S.me.canEdit ? ` <button class="linkbtn more" data-act="unk-part" data-code="${esc(q)}">Add it as a new part</button>` : ''}</div>`;
}
/* Enter (a scanner sends one): the exact part or bin opens; otherwise the full list */
function homeGo() {
  const i = $('#homeq'); let q = i.value.trim(); if (!q) return;
  /* a bag label scanned into the box: its maker's part number */
  const sc = scanCode(q); if (sc.bag) { q = sc.code; i.value = q; }
  const pn = known(q), loc = normLoc(q), u = q.toUpperCase().replace(/\s+/g, ''), j = /^\d{1,3}$/.test(u) ? 'J' + u : u;
  /* the number stays in the box, highlighted: the next scan replaces it */
  if (pn) { i.value = pn; i.dataset.done = '1'; i.select(); renderHomeRes(); beep(true); return openPart(pn); }
  if (isBin(loc)) { beep(true); S.binOpen = loc; S.binQ = ''; return setTab('bins'); }
  if (jIndex.has(j) && /^J/.test(u)) { S.packQ = j; return setTab('pack'); }
  S.q = q; S.filter = 'all'; setTab('find');
}
function renderHome() {
  if (!$('#hometiles')) return; const s = stats();
  const tile = (n, label, act, cls = '') => `<button class="tile ${cls}" ${act}><b>${n}</b><span>${label}</span></button>`;
  $('#hometiles').innerHTML = tile(s.parts, 'part numbers', 'data-act="find-f" data-f="all"') + tile(s.pieces, 'pieces on hand', 'data-act="find-f" data-f="all"') + tile(s.bins, s.bins === 1 ? 'bin' : 'bins', 'data-tab-go="bins"')
    + tile(s.nobin, 'without a bin', 'data-act="find-f" data-f="nobin"', s.nobin ? 'warn' : '') + tile(s.out, 'out', 'data-act="find-f" data-f="out"', s.out ? 'bad' : '') + tile(s.uncounted, 'not counted yet', 'data-act="find-f" data-f="uncounted"', s.uncounted ? 'warn' : '');
  const out = allParts().filter(p => p.qty <= 0).sort((a, b) => a.pn.localeCompare(b.pn, 'en', { numeric: true }));
  const steps = [];
  if (!s.bins) steps.push(['Make the bins', 'No bins exist yet. Create them, then print their labels.', 'data-act="scan-mode" data-m="newbin"', 'Create bins']);
  if (s.bins && s.nobin) steps.push([`Put ${plural(s.nobin, 'part')} into bins`, 'Hold a bin and scan each part into it.', 'data-act="scan-mode" data-m="tobin"', 'Part to bin']);
  if (s.uncounted) steps.push([`Count ${plural(s.uncounted, 'part')}`, 'Their numbers came from the sheet, which listed bags and reels, not pieces.', 'data-act="scan-mode" data-m="inv"', 'Fix counts']);
  $('#homeattn').innerHTML = `<h3 style="margin:0 0 10px">Needs attention</h3>${steps.length ? steps.map(([t, d, a, b]) => `<div class="todo"><div><b>${esc(t)}</b><div class="muted small">${esc(d)}</div></div>${S.me.canEdit ? `<button class="btn small" ${a}>${b}</button>` : ''}</div>`).join('') : ''}
    ${out.length ? `<div class="todo col"><div class="row-flex"><b>${plural(out.length, 'part')} out</b><span class="spacer"></span><button class="linkbtn more" data-act="find-f" data-f="out">See all</button></div><div class="chips">${out.slice(0, 14).map(p => `<button class="jchip" data-act="part" data-pn="${esc(p.pn)}"><b>${esc(p.pn)}</b>${p.bin ? ' ' + esc(showLoc(p.bin)) : ''}</button>`).join('')}${out.length > 14 ? `<span class="muted small">and ${out.length - 14} more</span>` : ''}</div></div>` : ''}
    ${!steps.length && !out.length ? '<p class="muted" style="margin:0">Every part has a bin and a confirmed count, and nothing is out.</p>' : ''}`;
  const L = S.log.filter(e => !['signin', 'newuser'].includes(e.kind)).slice(0, 8);
  $('#homeact').innerHTML = `<div class="row-flex"><h3 style="margin:0">Latest changes</h3><span class="spacer"></span><button class="linkbtn more" data-tab-go="activity">All activity</button></div>
    <ul class="plist" style="margin-top:6px">${L.length ? L.map(e => `<li><span style="flex:1">${e.pn ? `<b>${esc(e.pn)}</b> ` : ''}${esc(e.note)}</span><span class="muted small nowrap">${esc(e.who)}, ${esc(ago(e.ts))}</span></li>`).join('') : '<li class="muted">Nothing yet.</li>'}</ul>`;
  renderHomeRes();
}

/* ---------- find: every part, its quantity and its bin ---------- */
const FILTERS = [['all', 'All parts', () => true], ['nobin', 'No bin', p => !p.bin], ['out', 'Out', p => p.qty <= 0], ['uncounted', 'Not counted', p => p.counted === false],
  ['doc', 'On a harness BOM', p => docsOf(p).length > 0, true], ['short', 'Short for one truck', p => { const e = docOf(p); return !!e && p.qty < e.perTruck; }, true], ['nodoc', 'Not in the master doc', p => !docsOf(p).length, true]];
const hasDoc = () => !!(S.mk && S.mk.size);
const perTruck = p => { const e = docOf(p); return e && e.perTruck ? ` <span class="muted small nowrap">· ${e.perTruck} per truck</span>` : ''; };
function findRows() { const q = S.q.trim(), f = (FILTERS.find(x => x[0] === S.filter) || FILTERS[0])[2]; return allParts().filter(p => f(p) && (!q || searchHit(p, q))).sort((a, b) => cmpLoc(a.bin, b.bin) || a.pn.localeCompare(b.pn, 'en', { numeric: true })); }
function renderFind() {
  if (!$('#findlist')) return;
  $('#findfilters').innerHTML = FILTERS.filter(x => !x[3] || hasDoc()).map(([id, name, f]) => `<button class="subpill" data-act="find-f" data-f="${id}" aria-pressed="${S.filter === id}">${name} <b>${allParts().filter(f).length}</b></button>`).join('');
  const rows = findRows(), shown = rows.slice(0, S.limit);
  $('#findlist').innerHTML = rows.length ? `<div class="tablewrap"><table><thead><tr><th>Bin</th><th>Part number</th><th>What it is</th><th class="n">Quantity</th><th></th></tr></thead><tbody>${shown.map(p =>
    `<tr data-act="part" data-pn="${esc(p.pn)}" class="${p.qty <= 0 ? 'isout' : ''}"><td>${tag(p.bin)}</td><td class="pnc">${esc(p.pn)}</td><td class="pldesc">${esc(sub(p))}${perTruck(p)}</td><td class="n qn">${p.qty}</td><td>${qtyChips(p)}</td></tr>`).join('')}</tbody></table></div>
    <p class="plnote">${plural(rows.length, 'part number')}, ${plural(rows.reduce((a, p) => a + p.qty, 0), 'piece')}${S.q.trim() ? ` matching ${esc(S.q.trim())}` : ''}. Sorted by bin. Tap a part to change its count or bin.${rows.length > shown.length ? ` <button class="linkbtn more" data-act="find-more">Show ${Math.min(200, rows.length - shown.length)} more</button>` : ''}</p>`
    : `<div class="empty" style="margin-top:14px">${S.q.trim() ? `No part matches "${esc(S.q.trim())}"${S.filter !== 'all' ? ' in this list' : ''}.${S.me.canEdit ? ` <button class="linkbtn more" data-act="unk-part" data-code="${esc(S.q.trim())}">Add it as a new part</button>` : ''}` : 'No parts in this list.'}</div>`;
}

/* ---------- the part window ---------- */
function openPart(pn) { if (!part(pn)) return; S.pd = pn; renderPart(); const d = $('#partdlg'); if (!d.open) d.showModal(); }
function closePart() { pdAutoSave(); S.pd = null; const d = $('#partdlg'); if (d.open) d.close(); if (S.tab === 'scan') focusScan(); }
/* the part window is redrawn after every save and every change someone else makes: what is being typed, the cursor, an open
   Details and the scroll position are kept, so a save never pulls the cursor out of a box */
const PD_BOXES = ['pd-qty', 'pd-bin', 'pd-desc', 'pd-maker', 'pd-written'];
function renderPart() {
  const d = $('#partdlg'), p = S.pd && part(S.pd); if (!p) { if (d.open) d.close(); S.pd = null; return; }
  const same = d.open && S.pdShown === p.pn, was = S.pdDefaults || {};
  const keep = same ? PD_BOXES.map(id => { const el = d.querySelector('#' + id); if (!el) return null; const focus = document.activeElement === el;
    return focus || el.value !== (was[id] ?? '') ? { id, v: el.value, focus, s: el.selectionStart, e: el.selectionEnd } : null; }).filter(Boolean) : [];
  const detOpen = same && !!d.querySelector('details.pddet[open]'), top = same ? d.scrollTop : 0;
  const ed = S.me.canEdit, js = usedOn(p.pn), hist = S.log.filter(e => e.pn === p.pn).slice(0, 6);
  d.innerHTML = `<div class="dlghead"><div>${tag(p.bin, 'huge')}${p.bin && binName(p.bin) ? `<div class="muted small" style="margin-top:6px">${esc(binName(p.bin))}</div>` : ''}</div>
      <div style="flex:1;min-width:200px"><div class="lbl">Part number</div><div class="pn big">${esc(p.pn)}</div><div class="muted">${esc(sub(p))}</div></div><button class="btn" data-act="pd-close" aria-label="Close">Close</button></div>
    <div class="pdgrid"><section><div class="lbl">Quantity on hand</div><div class="pdqty"><b>${p.qty}</b>${qtyChips(p)}</div>
        ${ed ? `<div class="row-flex" style="margin-top:10px"><button class="btn big" data-act="pd-take" data-dir="take" ${p.qty <= 0 ? 'disabled' : ''}>Take 1</button><button class="btn big" data-act="pd-take" data-dir="add">Add 1</button></div>
        <div class="row-flex" style="margin-top:10px"><input class="inp" id="pd-qty" inputmode="numeric" autocomplete="off" placeholder="Counted pieces" aria-label="Counted pieces" style="max-width:170px"><button class="btn primary" data-act="pd-count">Set count</button></div>
        <p class="autosave" id="pd-status" style="margin:8px 0 0">A count or bin typed here saves by itself.</p>` : ''}</section>
      <section><div class="lbl">Bin</div>${ed ? `<div class="row-flex" style="margin-top:6px"><input class="inp" id="pd-bin" list="binlist" autocomplete="off" placeholder="${S.bins.size ? 'Bin code, like HB 12' : 'No bins yet'}" value="${esc(p.bin ? showLoc(p.bin) : '')}" aria-label="Bin" style="max-width:190px"><button class="btn primary" data-act="pd-bin">Move</button>${p.bin ? '<button class="btn" data-act="pd-unbin">Take out of bin</button>' : ''}</div>` : `<div style="margin-top:6px">${tag(p.bin)}</div>`}
        <div class="lbl" style="margin-top:16px">Used on</div><div class="chips" style="margin-top:6px">${js.length ? js.map(([j, n]) => `<button class="jchip" data-act="j-go" data-j="${esc(j)}"><b>${esc(j)}</b> ${esc(n)}</button>`).join('') : '<span class="muted small">Not on a packing list.</span>'}</div></section></div>
    ${docHtml(p)}
    ${ed ? `<details class="pddet"><summary>Details</summary><div class="formgrid"><label class="field wide">Description<input class="inp" id="pd-desc" maxlength="200" value="${esc(p.desc || '')}"></label><label class="field">Maker<input class="inp" id="pd-maker" maxlength="60" value="${esc(p.maker || '')}"></label><label class="field">Maker's number<input class="inp" id="pd-written" maxlength="60" value="${esc(p.written || '')}"></label></div>
      <div class="row-flex" style="margin-top:10px"><button class="btn" data-act="pd-save">Save details</button><span class="spacer"></span><button class="btn danger" data-act="pd-del">Remove this part</button></div></details>` : ''}
    <div class="lbl" style="margin-top:16px">History</div><ul class="plist">${hist.length ? hist.map(e => `<li><span style="flex:1">${esc(e.note)}${e.undone ? ' <span class="chip none">Undone</span>' : ''}</span><span class="muted small nowrap">${esc(e.who)}, ${esc(ago(e.ts))}</span></li>`).join('') : '<li class="muted">No changes yet.</li>'}</ul>
    <div class="row-flex" style="margin-top:14px"><button class="btn" data-act="pd-label">${S.lblParts.has(p.pn) ? 'Label is queued' : 'Queue its label'}</button><a class="btn" href="${searchUrl([p.maker, written(p) || p.pn].filter(Boolean).join(' '))}" target="_blank" rel="noopener">Image search ↗</a></div>`;
  S.pdShown = p.pn; S.pdDefaults = { 'pd-qty': '', 'pd-bin': p.bin ? showLoc(p.bin) : '', 'pd-desc': p.desc || '', 'pd-maker': p.maker || '', 'pd-written': p.written || '' };
  if (detOpen) { const det = d.querySelector('details.pddet'); if (det) det.open = true; }
  for (const k of keep) { const el = d.querySelector('#' + k.id); if (!el) continue; el.value = k.v; if (k.focus) { el.focus({ preventScroll: true }); try { el.setSelectionRange(k.s, k.e); } catch (er) { /* not a text box */ } } }
  if (top) d.scrollTop = top;
}
/* the PI Harness Master Doc's details for a part: what it is, cost, order status, how it is bought, and where each harness uses it */
const statusChip = t => `<span class="chip ${/in stock/i.test(t) ? 'ok' : /cart|ordered/i.test(t) ? 'none' : 'warn'}">${esc(t)}</span>`;
const usage = (d, base) => d === base ? '' : d.startsWith(base + ' - ') ? d.slice(base.length + 3) : d;
const jText = js => js ? js.split(/,\s*/).map(j => jIndex.has(j) ? `<button class="jchip" data-act="j-go" data-j="${esc(j)}"><b>${esc(j)}</b></button>` : `<b>${esc(j)}</b>`).join(' ') : '<span class="muted">—</span>';
function docHtml(p) {
  const m = (S.d && S.d.master) || {}; if (!hasDoc()) return '';
  const head = `<div class="row-flex" style="margin-top:18px"><div class="lbl">PI Harness Master Doc</div><span class="spacer"></span>${m.url ? `<a class="linkbtn more" href="${esc(m.url)}" target="_blank" rel="noopener">Open the sheet ↗</a>` : ''}</div>`;
  const es = docsOf(p); if (!es.length) return head + '<p class="muted small" style="margin:6px 0 0">Not on any harness BOM in the master doc.</p>';
  return head + es.map(e => { const trucks = e.perTruck ? Math.floor(p.qty / e.perTruck) : null;
    return `<div class="docbox"><div><b>${esc(e.pn)}</b>${[e.maker, e.type].filter(Boolean).map(x => ' · ' + esc(x)).join('')}</div>${e.desc ? `<div class="muted">${esc(e.desc)}</div>` : ''}
      <dl class="docfacts"><div><dt>Per truck</dt><dd>${e.perTruck}</dd></div><div><dt>On hand</dt><dd>${trucks == null ? p.qty : `${p.qty} <span class="muted small">(${trucks === 1 ? '1 truck' : trucks + ' trucks'})</span>`}</dd></div>
        <div><dt>Cost each</dt><dd>${e.cost ? '$' + e.cost.toFixed(2) : '<span class="muted">—</span>'}</dd></div><div><dt>Order status</dt><dd class="chips">${e.status.length ? e.status.map(statusChip).join('') : '<span class="muted">—</span>'}</dd></div>
        ${e.notes.length ? `<div class="wide"><dt>Bought from</dt><dd>${esc(e.notes.join(' · '))}</dd></div>` : ''}</dl>
      <div class="tablewrap"><table class="doctable"><thead><tr><th>Harness</th><th>J#</th><th class="n">Qty</th><th>For</th></tr></thead><tbody>${e.used.map(u => `<tr><td class="nowrap">${esc(u.h)}</td><td>${jText(u.j)}</td><td class="n">${u.q}</td><td class="muted small">${esc(usage(u.d, e.desc))}</td></tr>`).join('')}</tbody></table></div></div>`; }).join('');
}
/* the part window: a count or bin typed in saves by itself (a moment after typing stops, on Enter, on leaving the box, and when
   the window closes), so nothing typed is lost. Only what changed is sent. */
function pdTyped() { const pn = S.pd, q = $('#pd-qty'), b = $('#pd-bin'); return { pn, qty: q ? q.value.trim() : '', bin: b ? b.value.trim() : null }; }
function pdStatus(text, bad) { const el = $('#pd-status'); if (el) { el.textContent = text; el.classList.toggle('bad', !!bad); } }
let pdBusy = null;
async function pdAutoSave(opts = {}) {
  autoCancel('pd'); const t = S.pdTyped || (S.pd ? pdTyped() : null); S.pdTyped = null; if (!t || !t.pn) return true;
  if (pdBusy) await pdBusy; const p = part(t.pn); if (!p || !S.me.canEdit) return true;
  let saved = false, problem = '';
  const run = (async () => {
    if (t.qty !== '') {
      if (typeof isScanned === 'function' && isScanned(t.qty) && /\D/.test(t.qty) === false && t.qty.length >= 5) problem = '';
      else if (!/^\d{1,6}$/.test(t.qty)) problem = 'The count is a whole number. Not saved yet.';
      else if (+t.qty !== p.qty || p.counted === false) { const r = await op({ op: 'count', pn: t.pn, qty: +t.qty }, opts); if (r.ok) { saved = true; const q = $('#pd-qty'); if (q && S.pd === t.pn && q.value.trim() === t.qty) q.value = ''; } else if (!r.quiet) problem = r.msg; }
    }
    if (t.bin !== null) { const c = t.bin ? normLoc(t.bin) : '', now = (part(t.pn) || p).bin;
      if (c && c !== now) { if (!isBin(c)) problem = `${showLoc(c)} is not a bin yet, so the bin is not set. Make it on the Bins tab.`; else { const r = await op({ op: 'tobin', pn: t.pn, bin: c }, opts); if (r.ok) saved = true; else if (!r.quiet) problem = r.msg; } } }
  })();
  pdBusy = run; await run; pdBusy = null;
  if (S.pd === t.pn) { if (saved && !problem) { render(); pdStatus(`Saved ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`); } else if (problem) pdStatus(problem, true); }
  else if (saved) render();
  return !problem;
}
/* a bin code typed or scanned is saved the moment it names a bin, unless it could still become a longer one (LVO 1 while
   LVO 12 exists), then a moment later; a count a moment after typing stops */
function binReady(v) { const c = normLoc(v); return isBin(c) && ![...S.bins.keys()].some(k => k !== c && k.startsWith(c) && /^[\d.]/.test(k.slice(c.length))); }
/* a scan while a part's window is open stays in that window: a bin becomes the part's bin (saved at once, never put in the
   count box), another part's number switches the window to that part. Nothing goes to the Find box behind it. */
function pdScan(raw) {
  if (!S.pd) return; const code = scanCode(raw).code, pn = known(code), loc = normLoc(code);
  if (pn && pn !== S.pd) { pdAutoSave(); beep(true); return openPart(pn); }
  if (pn) { beep(true); return; }
  if (isBin(loc)) { if (!S.me.canEdit) { beep(false); return toast('You have view-only access, so the bin was not changed.', 'bad'); }
    const b = $('#pd-bin'); if (b) b.value = showLoc(loc); const q = $('#pd-qty'); if (q && isScanned(q.value)) q.value = '';
    S.pdTyped = pdTyped(); beep(true); return pdAutoSave(); }
  beep(false); toast(`${code} is not a part or bin here`, 'bad');
}
function pdChanged(t) {
  if (!S.pd) return; S.pdTyped = pdTyped(); pdStatus('Not saved yet…');
  if (t && t.id === 'pd-bin' && binReady(t.value)) return pdAutoSave();
  autoLater('pd', () => pdAutoSave(), t && t.id === 'pd-bin' ? 600 : 1500);
}
async function pdOp(body, okText) { const r = await op(body); if (!r.ok) { if (!r.quiet) { beep(false); toast(r.msg, 'bad'); } return false; } toast(okText || r.msg); render(); renderHeader(); return true; }

/* ---------- bins ---------- */
function renderBins() {
  /* only on the Bins tab (a search typed just before switching tabs can still ask for it) */
  if (!$('#binlist') || !$('#binmake')) return;
  const mk = $('#binmake'); if (!mk.contains(document.activeElement)) mk.innerHTML = S.me.canEdit ? newBinForm('bins') : '';
  const q = S.binQ.trim().toLowerCase(), ps = allParts(), nobin = ps.filter(p => !p.bin);
  const bins = sortedBins().filter(c => !q || c.toLowerCase().includes(q.replace(/\s+/g, '')) || showLoc(c).toLowerCase().includes(q) || binName(c).toLowerCase().includes(q) || partsIn(c).some(p => searchHit(p, q)));
  if (!S.bins.size) { $('#binlist').innerHTML = `<div class="empty" style="margin-top:14px">No bins yet. ${S.me.canEdit ? 'Make them above, print their labels on the Labels tab, then scan parts into them (Scan, Part to bin).' : 'Someone with edit access makes them here.'}</div>`; return; }
  const card = c => { const inb = partsIn(c), open = S.binOpen === c, nm = binName(c);
    return `<section class="bincard ${open ? 'open' : ''}" id="bin-${esc(c)}"><button class="binhead" data-act="bin-open" data-c="${esc(c)}" aria-expanded="${open}">${tag(c, 'big')}<span class="bname">${esc(nm || '')}</span><span class="spacer"></span><span class="bstat"><b>${inb.length}</b> ${inb.length === 1 ? 'part' : 'parts'}</span><span class="bstat"><b>${inb.reduce((a, p) => a + p.qty, 0)}</b> ${inb.reduce((a, p) => a + p.qty, 0) === 1 ? 'piece' : 'pieces'}</span></button>
      ${open ? `<div class="binbody">${inb.length ? `<ul class="plist">${inb.map(p => `<li class="click" data-act="part" data-pn="${esc(p.pn)}"><b style="min-width:130px">${esc(p.pn)}</b><span style="flex:1" class="pldesc">${esc(sub(p))}</span>${qtyChips(p)}<span class="qn">${p.qty}</span></li>`).join('')}</ul>` : '<p class="muted" style="margin:0 0 10px">Empty.</p>'}
        ${S.me.canEdit ? `<div class="row-flex" style="margin-top:12px"><input class="inp" id="bin-name" maxlength="60" placeholder="Bin name (optional)" value="${esc(nm)}" style="max-width:260px" aria-label="Name of ${esc(showLoc(c))}"><button class="btn" data-act="bin-rename" data-c="${esc(c)}">Save name</button><button class="btn" data-act="bin-hold" data-c="${esc(c)}">Scan parts into it</button><button class="btn" data-act="bin-label" data-c="${esc(c)}">${S.lblBins.has(c) ? 'Label is queued' : 'Queue its label'}</button><span class="spacer"></span>${inb.length ? '' : `<button class="btn danger" data-act="bin-del" data-c="${esc(c)}">Remove bin</button>`}</div>` : ''}</div>` : ''}</section>`; };
  const keep = $('#bin-name') && document.activeElement === $('#bin-name');
  if (keep) return;
  $('#binlist').innerHTML = `${nobin.length && !q ? `<div class="banner" style="margin-top:14px"><span><b>${plural(nobin.length, 'part')}</b> ${nobin.length === 1 ? 'has' : 'have'} no bin yet.</span><button class="btn small" data-act="find-f" data-f="nobin">Show them</button></div>` : ''}
    ${bins.length ? bins.map(card).join('') : `<div class="empty" style="margin-top:14px">No bin matches "${esc(S.binQ.trim())}".</div>`}`;
}

/* ---------- pack by J number ---------- */
const stockCache = new Map();
/* the parts here that a packing-list line means: the same number, or a number here that holds it plus a short prefix or suffix (12045773L, A114017) */
function stock(pn) {
  if (NOPN.has(pn)) return null; const k = key(pn);
  const exact = (S.keyIx.get(k) || []).map(part), similar = k.length < 6 ? [] : [...S.keyIx.keys()].filter(x => x !== k && x.includes(k) && x.length - k.length <= 6).flatMap(x => S.keyIx.get(x)).map(part);
  return { exact, similar };
}
function boxCell(r, need) {
  const s = stock(r.pn);
  if (!s) return ['<span class="chip none">No part number yet</span>', ''];
  if (!s.exact.length && !s.similar.length) return ['<span class="chip none">Not in inventory</span>', ''];
  const sim = s.similar.length ? `<span class="sim">Similar: ${s.similar.map(p => `<button class="linkbtn more" data-act="part" data-pn="${esc(p.pn)}">${esc(p.pn)}</button> ${tag(p.bin, 'sm')} × ${p.qty}`).join(' ')}</span>` : '';
  if (!s.exact.length) return [`<div class="boxtags">${sim}</div>`, ''];
  const p = s.exact[0], short = p.qty < need;
  return [`<div class="boxtags">${tag(p.bin)}${sim}</div>`, `<span class="onhand ${short ? 'short' : ''}">${p.qty}</span>${short ? `<span class="chip ${p.qty <= 0 ? 'out' : 'warn'}">${p.qty <= 0 ? 'Out' : 'Short ' + (need - p.qty)}</span>` : ''}${p.counted === false ? '<span class="chip warn">Not counted</span>' : ''}`];
}
const makerQuery = r => (r.m.replace(' / TE', '').replace(/[()]/g, '') + ' ' + r.pn).trim();
const jChip = ([j, name]) => `<button class="jchip" type="button" data-act="j-go" data-j="${j}"><b>${j}</b> ${esc(name)}</button>`;
function plQuery() {
  const raw = S.packQ.trim(); if (!raw) return { lists: PL };
  let u = raw.toUpperCase().replace(/\s+/g, ''); if (/^\d{1,3}$/.test(u)) u = 'J' + u;
  if (jIndex.has(u)) return { list: jIndex.get(u), focus: u };
  const byId = PL.find(l => l.id === u); if (byId) return { list: byId, focus: byId.js.length === 1 ? byId.js[0][0] : null };
  if (/^J\d+$/.test(u)) return { jGuess: u, lists: PL.filter(l => l.js.some(([j]) => j.startsWith(u))) };
  const t = raw.toLowerCase(), k = key(raw);
  return { lists: PL.filter(l => (l.id + ' ' + l.h + ' ' + l.js.map(x => x.join(' ')).join(' ') + ' ' + l.rows.map(r => r.pn + ' ' + r.m + ' ' + r.d + ' ' + r.t).join(' ')).toLowerCase().includes(t) || (k.length >= 4 && l.rows.some(r => !NOPN.has(r.pn) && key(r.pn).includes(k)))) };
}
function renderList(l, focus) {
  const n = S.sets, name = focus ? l.js.find(([j]) => j === focus)[1] : l.js.map(([j]) => j).join(' · ');
  let have = 0, withPn = 0, short = 0;
  const rows = l.rows.map((r, i) => { const s = stock(r.pn), need = r.q * n; if (s) { withPn++; if (s.exact.length) { have++; if (s.exact[0].qty < need) short++; } }
    const [bin, hand] = boxCell(r, need);
    const pn = s && s.exact.length ? `<button class="ppn" type="button" data-act="part" data-pn="${esc(s.exact[0].pn)}" title="Open this part">${esc(r.pn)}</button>` : esc(r.pn === '—' ? 'No part number' : r.pn);
    return `<tr${focus && l.js.length > 1 && r.j === focus ? ' class="hl"' : ''}><td class="n muted">${i + 1}</td><td>${r.j === 'Kit shared' ? '<span class="chip none">Kit shared</span>' : '<b>' + r.j + '</b>'}</td><td>${r.t}</td>
      <td><div class="plpn">${pn}</div><div class="pldesc">${esc(r.m)} · ${esc(r.d)}</div></td><td class="n">${r.q}</td><td class="n packq">${need}</td><td>${bin}</td><td class="n handc">${hand}</td>
      <td>${s ? `<a class="imgl" href="${searchUrl(makerQuery(r))}" target="_blank" rel="noopener">Image search ↗</a>` : ''}</td></tr>`; }).join('');
  const others = l.js.filter(([j]) => j !== focus);
  return `<section class="boxsec"><div class="boxhead"><div class="boxno"><b>${esc(focus || l.id)}</b></div><div class="pltitle"><div class="plname">${esc(name)}</div><div class="plsub">${focus ? l.id + ' · ' : ''}${esc(l.h)} harness · list ${l.no} of ${PL.length}</div></div>
    <div class="hstats"><div class="hstat"><b>${l.rows.length}</b><span>${l.rows.length === 1 ? 'line' : 'lines'}</span></div><div class="hstat"><b>${l.pieces}</b><span>pieces per set</span></div>
    <div class="hstat"><div class="stepper2"><button type="button" data-act="sets" data-d="-1" aria-label="One set fewer">−</button><b>${n}</b><button type="button" data-act="sets" data-d="1" aria-label="One set more">+</button></div><span>${n === 1 ? 'set' : 'sets'}</span></div>
    <div class="hstat packt"><b>${l.pieces * n}</b><span>pieces to pack</span></div></div></div>
    ${l.js.length > 1 ? `<div class="kitnote"><span>${focus ? focus + ' is packed as a kit with' : 'Kit of ' + l.js.length + ':'}</span><span class="jchips">${(focus ? others : l.js).map(jChip).join('')}</span><span>${esc(l.kit)}. Kit shared lines are packed once for the whole kit.</span></div>` : ''}
    <div class="tablewrap"><table class="static"><thead><tr><th class="n">#</th><th>For</th><th>Type</th><th>Part number</th><th class="n">Per set</th><th class="n">Pack ×${n}</th><th>Bin</th><th class="n">On hand</th><th></th></tr></thead><tbody>${rows}</tbody>
    <tfoot><tr><td></td><td colspan="3">Total</td><td class="n">${l.pieces}</td><td class="n packq">${l.pieces * n}</td><td colspan="3"></td></tr></tfoot></table></div>
    <p class="plnote">${withPn ? `${have} of ${withPn} part numbers on this list are in the inventory${short ? `, and ${short} of them ${short === 1 ? 'is' : 'are'} short for ${plural(n, 'set')}` : have ? ', all with enough on hand' : ''}.` : 'No line on this list has a part number yet.'} Pack quantity is the list quantity times ${n}. Packing does not change the counts: use Scan, Take parts.</p></section>`;
}
function renderIndex(lists) { const n = S.sets;
  return `<div class="tablewrap" style="margin-top:14px"><table><thead><tr><th>List</th><th>Harness</th><th>Connectors</th><th class="n">Lines</th><th class="n">Per set</th><th class="n">Pack ×${n}</th></tr></thead><tbody>${lists.map(l =>
    `<tr data-act="pl-go" data-pl="${l.id}"><td class="pnc">${l.id}</td><td class="nowrap">${esc(l.h)}</td><td><div class="jchips">${l.js.map(jChip).join('')}</div></td><td class="n">${l.rows.length}</td><td class="n">${l.pieces}</td><td class="n packq">${l.pieces * n}</td></tr>`).join('')}</tbody></table></div>`; }
function renderPack() {
  if (!$('#packview')) return; const r = plQuery(), n = S.sets, hint = $('#packhint'), view = $('#packview');
  if (r.list) { hint.textContent = `${r.focus || r.list.id}: ${plural(r.list.rows.length, 'line')}, ${r.list.pieces} pieces per set, ${r.list.pieces * n} to pack for ${plural(n, 'set')}. Each line shows its bin and how many are on hand.`; view.innerHTML = renderList(r.list, r.focus); }
  else if (r.lists.length && !r.jGuess) { hint.textContent = S.packQ ? `${plural(r.lists.length, 'packing list')} matching ${S.packQ}. Pick one, or type a J number.` : `${PL.length} packing lists covering ${jIndex.size} J numbers. Type a J number to see what to pack, which bin each part is in, and how many are on hand.`; view.innerHTML = renderIndex(r.lists); }
  else { let near = '';
    if (r.jGuess) { const num2 = +r.jGuess.slice(1), all = [...jIndex.keys()].map(j => +j.slice(1)).sort((a, b) => a - b), lo = all.filter(x => x < num2).pop(), hi = all.find(x => x > num2);
      near = ' The nearest J numbers on a list are ' + [lo, hi].filter(x => x !== undefined).map(x => jChip(['J' + x, jIndex.get('J' + x).js.find(([j]) => j === 'J' + x)[1]])).join(' and ') + '.'; }
    hint.textContent = r.jGuess ? `${r.jGuess} is not on a packing list.` : `No packing list matches ${S.packQ}.`;
    view.innerHTML = `<div class="empty" style="margin-top:14px">${r.jGuess ? esc(r.jGuess) + ' is not on any of the ' + PL.length + ' packing lists.' : 'No packing list matches ' + esc(S.packQ) + '.'}${near}</div>${r.jGuess && r.lists.length ? renderIndex(r.lists) : ''}`; }
}

/* ---------- labels: the same labels TELO Parts prints ---------- */
/* a part label: the part number as the barcode and in the black box, its bin on top. A bin label: the bin code, big. */
function lblItems() {
  const items = [];
  for (const pn of [...S.lblParts].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) { const p = part(pn); if (p) items.push({ code: p.pn, top: p.bin ? showLoc(p.bin) : '', box: p.pn, desc: S.lblDesc ? String(p.desc || '').trim() : '' }); }
  for (const c of [...S.lblBins].sort(cmpLoc)) if (isBin(c)) items.push({ code: c, top: '', box: String(c).includes('.') ? c : showLoc(c), big: true, bin: true });
  return items;
}
/* the label size and printer picked above (203 dpi printers are 8 dots per mm, 300 dpi ones 12) */
function lblOpts() { const v = num($('#lbldpi').value) || 203; return { key: $('#lblsize').value, dpi: v >= 300 ? 304.8 : 203.2 }; }
function renderLabels() {
  if (!$('#lblparts')) return; const q = S.lblQ.trim();
  const ps = allParts().filter(p => !q || searchHit(p, q)).sort((a, b) => cmpLoc(a.bin, b.bin) || a.pn.localeCompare(b.pn, 'en', { numeric: true }));
  $('#lblparts').innerHTML = ps.length ? `<ul class="plist picks">${ps.slice(0, 300).map(p => `<li><label class="check"><input type="checkbox" data-lblpn="${esc(p.pn)}" ${S.lblParts.has(p.pn) ? 'checked' : ''}><b>${esc(p.pn)}</b></label><span class="pldesc" style="flex:1">${esc(p.desc || '')}</span>${tag(p.bin, 'sm')}</li>`).join('')}</ul>${ps.length > 300 ? `<p class="muted small">Showing 300 of ${ps.length}. Type to narrow the list.</p>` : ''}` : '<p class="muted">No part matches.</p>';
  const bs = sortedBins();
  $('#lblbins').innerHTML = bs.length ? `<ul class="plist picks">${bs.map(c => `<li><label class="check"><input type="checkbox" data-lblbin="${esc(c)}" ${S.lblBins.has(c) ? 'checked' : ''}>${tag(c)}</label><span class="pldesc" style="flex:1">${esc(binName(c))}</span><span class="muted small">${plural(partsIn(c).length, 'part')}</span></li>`).join('')}</ul>` : '<p class="muted">No bins yet. Make them on the Bins tab.</p>';
  renderLblPreview();
}
function renderLblPreview() {
  const el = $('#lblprev'); if (!el) return; const items = lblItems(), { key: k, dpi } = lblOpts();
  $('#lblhint').textContent = items.length ? `${plural(items.length, 'label')} ready: ${plural(S.lblParts.size, 'part')} and ${plural(S.lblBins.size, 'bin')}. Print opens the computer's print window with one label per page at its exact size.` : 'Tick the parts and bins that need a label. Part labels hold the part number, bin labels hold the bin code (Code 128, the same labels TELO Parts prints).';
  let wide = 0; const svgs = items.slice(0, 12).map(it => { const L = layout(it, k, dpi); if (L.tooWide) wide++; return previewSvg(L); });
  el.innerHTML = svgs.join('') + (items.length > 12 ? `<span class="muted small">and ${items.length - 12} more</span>` : '') + (wide ? `<div class="flash bad" style="flex-basis:100%;margin:8px 0 0">${plural(wide, 'label')} here ${wide === 1 ? 'has' : 'have'} a barcode too wide for this label size, so a scanner may not read ${wide === 1 ? 'it' : 'them'}. Pick a bigger label.</div>` : '');
}
/* print the exact-size PDF, not the web page: browsers add their own header and margins to a printed page, which cuts off small labels */
async function lblOut(how) {
  const items = lblItems(); if (!items.length) { toast('Tick at least one label', 'bad'); return; }
  const { key: k, dpi } = lblOpts(), day = new Date().toISOString().slice(0, 10), base = `TELO-harness-labels-${k}-${day}`;
  const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  await ensureLabelFont();
  if (how === 'zpl') return save(new Blob([labelsZpl(items, k, dpi)], { type: 'text/plain' }), base + '.zpl');
  if (!window.jspdf) { toast('The label maker didn\'t load. Reload the page.', 'bad'); return; }
  const pdf = labelsPdf(items, k, dpi); if (how === 'pdf') return save(pdf, base + '.pdf');
  const url = URL.createObjectURL(pdf), old = document.getElementById('printframe'); if (old) old.remove();
  const f = document.createElement('iframe'); f.id = 'printframe'; f.title = 'Labels to print'; f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
  f.onload = () => setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { window.open(url, '_blank'); } }, 300);
  f.src = url; document.body.appendChild(f);
  setTimeout(() => { if (document.getElementById('printframe') === f) f.remove(); URL.revokeObjectURL(url); }, 15 * 60 * 1000);
}

/* ---------- activity ---------- */
const KIND = { take: 'Took', add: 'Added', count: 'Count', assign: 'Bin', newpart: 'New part', edit: 'Changed', delpart: 'Removed', newbin: 'New bin', bin: 'Bin name', delbin: 'Bin removed', undo: 'Undo', load: 'Loaded', clear: 'Cleared', sheet: 'Master doc', signin: 'Signed in', newuser: 'New person', access: 'Access' };
function renderActivity() {
  if (!$('#actlist')) return;
  const who = [...new Set(S.log.map(e => e.who).filter(Boolean))].sort();
  $('#actfilters').innerHTML = [['all', 'Everyone'], ['changes', 'Changes only'], ...who.map(w => [w, w])].map(([id, name]) => `<button class="subpill" data-act="act-who" data-w="${esc(id)}" aria-pressed="${S.actWho === id}">${esc(name)}</button>`).join('');
  const L = S.log.filter(e => S.actWho === 'all' || (S.actWho === 'changes' ? !['signin', 'newuser'].includes(e.kind) : e.who === S.actWho));
  $('#actlist').innerHTML = L.length ? `<div class="tablewrap" style="margin-top:14px"><table class="static"><thead><tr><th>When</th><th>Who</th><th></th><th>Part</th><th>What happened</th><th></th></tr></thead><tbody>${L.map(e =>
    `<tr class="${e.undone ? 'undone' : ''}"><td class="nowrap muted" title="${esc(new Date(e.ts).toLocaleString())}">${esc(ago(e.ts))}</td><td class="nowrap">${esc(e.who)}</td><td><span class="chip none">${esc(KIND[e.kind] || e.kind)}</span></td><td class="pnc">${e.pn && part(e.pn) ? `<button class="ppn" data-act="part" data-pn="${esc(e.pn)}">${esc(e.pn)}</button>` : esc(e.pn || '')}</td>
      <td>${esc(e.note)}${e.undone ? ` <span class="chip none">Undone${e.undoneBy ? ' by ' + esc(e.undoneBy) : ''}</span>` : ''}</td><td class="n">${e.canUndo && S.me.canEdit ? `<button class="btn small" data-act="undo" data-id="${esc(e.id)}">Undo</button>` : ''}</td></tr>`).join('')}</tbody></table></div><p class="plnote">The newest ${S.log.length} entries. Undo puts back what a change replaced, as long as that part or bin has not been changed again since.</p>`
    : '<div class="empty" style="margin-top:14px">Nothing here yet.</div>';
}

/* ---------- settings: you, the screen, the scanner, people, app version ---------- */
const SIZES_UI = [0.9, 1, 1.1, 1.2, 1.3, 1.5, 1.75];
let sizeIx = Math.min(SIZES_UI.length - 1, Math.max(0, Math.round(+LS.get('th_size', 1)) || 0));
function applySize() { document.body.style.zoom = SIZES_UI[sizeIx]; }
/* Desktop app (the same card as TELO Parts): the download page's link to share, the newest installers on the host PC
   (/download/latest.json, read at most every 5 minutes), and whether this app is the latest. */
/* the link to share: the host PC's network address (http://192.168.1.92:8100/download), the same on every screen, so a
   link copied on the host PC itself (localhost) or in the desktop app works on any computer on the office network */
const dlUrl = () => ((S.d && S.d.net && S.d.net.url) || location.origin) + '/download';
let dlInfo = null;
function dlInfoLoad() {
  if (dlInfo && (dlInfo.loading || Date.now() - dlInfo.at < 300000)) return;
  dlInfo = { ...(dlInfo || {}), loading: true };
  fetch('/download/latest.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : Promise.reject())
    .then(j => { dlInfo = { at: Date.now(), j }; }, () => { dlInfo = { at: Date.now(), err: true }; }).then(() => renderMore());
}
const verNewer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
function dlStatus() {
  dlInfoLoad(); const j = dlInfo && dlInfo.j, desk = window.teloDesktop;
  const mine = desk && /^\d+\.\d+\.\d+$/.test(desk.version || '') ? desk.version : '', onMac = desk ? desk.platform === 'darwin' : /Mac/.test(navigator.platform || navigator.userAgent);
  const latest = j ? [j.win, j.mac].filter(Boolean).map(f => f.version).sort((a, b) => verNewer(a, b) ? -1 : verNewer(b, a) ? 1 : 0)[0] : '';
  const vers = j && (j.win || j.mac) ? `<div class="dlvers">${j.win ? `<span><b>Windows</b> ${esc(j.win.version)}</span>` : ''}${j.mac ? `<span><b>Mac</b> ${esc(j.mac.version)}</span>` : ''}</div>` : '';
  const own = mine && j ? (onMac ? j.mac : j.win) : null;
  const st = !dlInfo || (!j && !dlInfo.err) ? ['none', 'Checking…', 'Reading the download page.']
    : dlInfo.err ? ['out', 'Not available', 'The download page on the host PC could not be read.']
    : mine && own && verNewer(own.version, mine) ? ['warn', 'Update available', `This app is ${mine}; ${own.version} is ready. ${onMac ? 'Download it from the download page.' : 'It installs when the app restarts.'}`]
    : mine ? ['ok', 'Up to date', `This app is version ${mine}, the latest.`]
    : latest ? ['ok', 'Ready to download', `Version ${latest} is on the download page.`] : ['none', 'No installers yet', 'Nothing has been put on the download page.'];
  return `${vers}<div class="dlstat ${st[0]}"><span class="bigdot"></span><div><b>${st[1]}</b><span>${esc(st[2])}</span></div></div>`;
}
/* PI Harness Master Doc (More): when it was read, what came from it, and the BOM rows that have no part number yet */
function masterCard() {
  const m = (S.d && S.d.master) || {}; if (!m.setUp && !hasDoc()) return '';
  const ps = allParts(), on = ps.filter(p => docsOf(p).length).length, n = (m.parts || []).length, sk = m.skipped || [];
  const st = !m.checked ? ['none', 'Not read yet', 'The host PC reads it within a few minutes of starting.']
    : m.ok ? ['ok', 'Up to date', `Read ${ago(m.checked)}, and every ${m.every} minutes. Last change in the sheet picked up ${ago(m.at)}.`]
    : ['out', 'Could not read it', `${m.error} Last tried ${ago(m.checked)}.${n ? ' The details from the last good read are still shown.' : ''}`];
  return `<section class="panel"><h3 style="margin:0 0 8px">PI Harness Master Doc</h3><p class="muted small" style="margin:0 0 10px">The harness BOMs. Each part's maker, description, cost, order status, where it is bought and where it is used come from here. Parts on a BOM that aren't here yet are added at 0. Quantities and bins are only ever changed in this app.</p>
    <div class="dlstat ${st[0]}"><span class="bigdot"></span><div><b>${st[1]}</b><span>${esc(st[2])}</span></div></div>
    ${n ? `<p style="margin:10px 0 0">${plural(n, 'part number')} on ${plural((m.harnesses || []).length, 'harness BOM')}: ${esc((m.harnesses || []).map(h => h.h).join(', '))}. ${on} of the ${ps.length} parts here are on them.</p>` : ''}
    ${m.added ? `<p class="muted small" style="margin:6px 0 0">Last added ${esc(ago(m.added.at))}: ${esc(m.added.pns.join(', '))}.</p>` : ''}
    ${sk.length ? `<details style="margin-top:8px"><summary class="muted small">${plural(sk.length, 'BOM row')} with no part number yet</summary><ul class="plist small">${sk.map(r => `<li><span class="nowrap"><b>${esc(r.pn)}</b></span><span style="flex:1">${esc(r.d)}</span><span class="muted nowrap">${esc(r.h)}${r.j ? ' · ' + esc(r.j) : ''}</span></li>`).join('')}</ul></details>` : ''}
    <div class="row-flex" style="margin-top:10px">${m.url ? `<a class="btn" href="${esc(m.url)}" target="_blank" rel="noopener" style="text-decoration:none">Open the sheet ↗</a>` : ''}${S.me.admin && m.setUp ? '<button class="btn" data-act="master-sync">Read it now</button>' : ''}</div></section>`;
}
function desktopCard() {
  return `<section class="panel"><h3 style="margin:0 0 8px">Desktop app</h3><p class="muted small" style="margin:0 0 10px">TELO Harness Inventory for Windows and Mac, in its own window. Share this link with anyone on the office network or VPN.</p>
    <div class="dllink"><code>${esc(dlUrl())}</code></div>
    ${dlStatus()}
    <div class="row-flex" style="margin-top:10px"><a class="btn primary" href="${esc(dlUrl())}" target="_blank" rel="noopener" style="text-decoration:none">Open download page</a><button class="btn" data-act="dl-copy">Copy link</button></div></section>`;
}
function renderMore() {
  const el = $('#morecards'); if (!el || el.contains(document.activeElement) && document.activeElement.matches('input')) return;
  const me = S.me, theme = LS.get('th_theme', '');
  let h = `<section class="panel"><h3 style="margin:0 0 6px">${esc(me.name)}</h3><p class="muted" style="margin:0 0 12px">${esc(me.email)} · ${me.admin ? 'Admin' : me.canEdit ? 'Can change counts and bins' : 'View only'}</p><button class="btn" data-act="logout">Sign out</button></section>
    <section class="panel"><h3 style="margin:0 0 10px">Screen</h3><div class="row-flex"><span class="muted">Size</span><div class="stepbox"><button class="btn" data-act="size" data-d="-1" aria-label="Make everything smaller">A−</button><b>${Math.round(SIZES_UI[sizeIx] * 100)}%</b><button class="btn" data-act="size" data-d="1" aria-label="Make everything bigger">A+</button></div>
      <span class="spacer"></span><div class="seg small"><button data-act="theme" data-v="" aria-selected="${!theme}">Auto</button><button data-act="theme" data-v="light" aria-selected="${theme === 'light'}">Light</button><button data-act="theme" data-v="dark" aria-selected="${theme === 'dark'}">Dark</button></div></div></section>
    <section class="panel"><h3 style="margin:0 0 8px">Scanner setup</h3><p class="muted" style="margin:0 0 8px">Any USB or Bluetooth scanner in keyboard mode works, with no driver or software, the same as for TELO Parts. Plug it in, open the Scan tab, click the big box once, and scan.</p><p class="muted" style="margin:0">For a Zebra DS2208 or DS2278, scan the "Add an Enter key" barcode in the Quick Start Guide that comes in the box. The app also catches scans without Enter, but Enter is faster and more reliable.</p></section>
    ${masterCard()}
    ${desktopCard()}
    <section class="panel"><h3 style="margin:0 0 8px">Where the data comes from</h3><p class="muted" style="margin:0">${esc(S.d.config.source ? 'The parts were first loaded from the ' + S.d.config.source + '.' : 'The parts are entered here.')} Since then this app keeps its own counts and bins on the host PC. Nothing is read from or written to TELO Parts or the Master Part Number List. Packing lists: ${esc(PL_SOURCE)}.</p></section>`;
  if (me.admin) {
    h += `<section class="panel"><h3 style="margin:0 0 10px">People</h3><ul class="plist">${S.d.people.sort((a, b) => a.name.localeCompare(b.name)).map(p => `<li><span style="flex:1"><b>${esc(p.name)}</b><br><span class="muted small">${esc(p.email)}${p.lastSeen ? ' · seen ' + esc(ago(p.lastSeen)) : ''}</span></span>${p.fixed ? '<span class="chip none">Admin (server setting)</span>' : `<select class="inp small" data-access="${esc(p.email)}" aria-label="Access for ${esc(p.name)}">${[['admin', 'Admin'], ['edit', 'Can change'], ['view', 'View only'], ['off', 'Off']].map(([v, n]) => `<option value="${v}" ${p.access === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`}</li>`).join('')}</ul>
      <p class="muted small" style="margin:10px 0 0">Anyone with a @${esc(S.d.config.domain)} email who signs in can change counts and bins unless set to View only or Off here.</p></section>
      <section class="panel" id="vercard">${verHtml()}</section>`;
  }
  el.innerHTML = h;
}
/* App version (admins), the same as TELO Parts' Update now: the version this server runs, anything newer waiting on GitHub,
   and a button that starts the auto-update straight away. Every push to main goes live by itself within about 2 minutes anyway. */
const upd = { phase: '', from: '', t0: 0 };
function verHtml() {
  const d = S.ver; if (!d) { loadVersion(true); return '<h3 style="margin:0 0 8px">App version</h3><p class="muted" style="margin:0">Checking GitHub…</p>'; }
  if (!d.ok) return `<h3 style="margin:0 0 8px">App version</h3><p class="muted" style="margin:0">${esc(d.error || 'Could not check.')}</p>`;
  const when = s => s ? new Date(s).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '', running = upd.phase === 'running';
  return `<h3 style="margin:0 0 8px">App version</h3><div class="vernow"><code>${esc(d.current.id)}</code><div><b>${esc(d.current.subject)}</b><br><span class="muted small">Live since ${esc(when(d.current.at))}</span></div></div>
    ${running ? '<div class="flash info" style="margin:10px 0 0">Updating… The server checks, tests and restarts. This page reloads by itself in about a minute.</div>' : upd.phase === 'slow' ? '<div class="flash bad" style="margin:10px 0 0">The update is taking longer than usual. Check the history below, or reload in a minute.</div>' : ''}
    ${d.behindCount && !running ? `<div class="flash info" style="margin:10px 0 0"><b>${plural(d.behindCount, 'newer version')} on GitHub</b><ul class="small" style="margin:6px 0 0;padding-left:18px">${d.behind.map(c => `<li><code>${esc(c.id)}</code> ${esc(c.subject)}</li>`).join('')}</ul></div>` : !running ? `<p class="ok-t" style="margin:10px 0 0">Up to date with GitHub${d.checkedAt ? ` (checked ${esc(when(d.checkedAt))})` : ''}.</p>` : ''}
    ${d.checkError ? `<p class="bad-t" style="margin:8px 0 0">${esc(d.checkError)}</p>` : ''}
    ${d.failed && !running ? `<div class="flash bad" style="margin:10px 0 0"><b>Version ${esc(d.failed.id)} did not go live.</b> It failed a step on this server, so the old version is still running. It is skipped until the next push, or until you press Try again.${d.failed.output ? `<pre class="verlog">${esc(d.failed.output)}</pre>` : ''}</div>` : ''}
    <div class="row-flex" style="margin-top:12px">${d.canRun ? `<button class="btn primary" data-act="ver-run" ${running || !d.behindCount ? 'disabled' : ''}>${running ? 'Updating…' : d.failed ? 'Try again' : 'Update now'}</button>` : ''}<button class="btn" data-act="ver-check" ${running ? 'disabled' : ''}>Check GitHub</button></div>
    <p class="muted small" style="margin:10px 0 0">Every push to main goes live by itself within about 2 minutes. Update now starts the same update straight away: it checks and tests the new version, backs up the data, and restarts. If anything fails, the old version stays live.</p>
    ${d.log.length ? `<details style="margin-top:10px"><summary class="muted small">Update history</summary><pre class="verlog">${esc(d.log.slice().reverse().join('\n'))}</pre></details>` : ''}`;
}
let verBusy = false;
function loadVersion(fetchNow) {
  if (verBusy) return; verBusy = true;
  api('GET', '/api/update' + (fetchNow ? '?fetch=1' : '')).then(d => { verBusy = false; S.ver = d;
    /* an update we started: the server goes away for a moment, then answers with the new version */
    if (upd.phase === 'running') { if (d.ok && d.current && d.current.id !== upd.from) { toast('Updated to ' + d.current.id + '. Reloading…'); return setTimeout(() => location.reload(), 1500); }
      if (Date.now() - upd.t0 > 5 * 60000) upd.phase = 'slow'; else setTimeout(() => loadVersion(false), 5000); }
    const c = $('#vercard'); if (c) c.innerHTML = verHtml();
  }).catch(e => { verBusy = false; if (upd.phase === 'running') return setTimeout(() => loadVersion(false), 5000); S.ver = { ok: false, error: e.message }; const c = $('#vercard'); if (c) c.innerHTML = verHtml(); });
}
