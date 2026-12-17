/* The PI Harness Master Doc: the harness BOMs in a Google Sheet. Read only, every few minutes; the sheet is never written to.
   The sheet is open to anyone with the link, so it is read as an .xlsx export with no Google key. Only the tabs whose name
   starts with "BOM" are used (one per harness): Part Number, Manufacturer, Description, Type, Connector #, Quantity, Cost Per,
   Status and Notes (where it is bought, often with the Digi-Key number). Rows with no real part number yet (TBD,
   Telo-Supplied, Pigtail Provided) are counted and skipped. No npm packages: the .xlsx (a zip of XML) is read here. */
'use strict';
const zlib = require('zlib');

const TIMEOUT = 60000;
const exportUrl = id => `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/export?format=xlsx`;
const sheetUrl = id => `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/edit`;
/* the same comparison as the app's part numbers: punctuation and leading zeros don't count */
const pnKey = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '');

/* ---------- reading an .xlsx: the zip, then the workbook, shared strings and each sheet's cells ---------- */
function unzip(buf) {
  let end = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('The file from Google is not an .xlsx file.');
  const files = new Map(); let p = buf.readUInt32LE(end + 16); const n = buf.readUInt16LE(end + 10);
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('The .xlsx file is damaged.');
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl); p += 46 + nl + xl + cl;
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), raw = buf.subarray(start, start + size);
    files.set(name, () => method === 0 ? raw : zlib.inflateRawSync(raw));
  }
  return { has: f => files.has(f), text: f => files.has(f) ? files.get(f)().toString('utf8') : '' };
}
const unxml = s => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e.toLowerCase()]);
const attr = (tag, a) => { const m = tag.match(new RegExp('\\s' + a + '="([^"]*)"')); return m ? unxml(m[1]) : ''; };
const texts = s => { let out = ''; s.replace(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, (m, t) => { out += unxml(t); }); return out; };
/* a number cell as people see it: Google writes 12065425 as 1.2065425E7 and 8.95 as 8.9499999999999993 */
const num = v => { const n = Number(v); if (!isFinite(n) || v === '') return v; return Number.isInteger(n) && Math.abs(n) < 1e21 ? n.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 0 }) : String(Math.round(n * 1e9) / 1e9); };
const colIx = ref => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
/* { tab name: rows of cell text } */
function readXlsx(buf) {
  const z = unzip(buf), shared = [];
  z.text('xl/sharedStrings.xml').replace(/<si>([\s\S]*?)<\/si>/g, (m, si) => { shared.push(texts(si)); });
  const rels = {}; z.text('xl/_rels/workbook.xml.rels').replace(/<Relationship\b[^>]*>/g, t => { rels[attr(t, 'Id')] = attr(t, 'Target'); });
  const tabs = {};
  z.text('xl/workbook.xml').replace(/<sheet\b[^>]*>/g, t => {
    const target = (rels[attr(t, 'r:id')] || '').replace(/^\/?(xl\/)?/, ''), file = 'xl/' + target; if (!z.has(file)) return;
    const rows = [];
    z.text(file).replace(/<row\b[^>]*>([\s\S]*?)<\/row>|<row\b[^>]*\/>/g, (m, body) => {
      const r = []; (body || '').replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, (mm, a, inner) => {
        const ref = attr(' ' + a, 'r'), type = attr(' ' + a, 't'), v = ((inner || '').match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        const val = type === 's' ? shared[+v] || '' : type === 'inlineStr' ? texts(inner || '') : v == null ? '' : type === 'n' || !type ? num(v) : unxml(v);
        r[ref ? colIx(ref) : r.length] = val;
      });
      const rr = +attr(m.slice(0, m.indexOf('>') + 1), 'r'); rows[rr ? rr - 1 : rows.length] = Array.from(r, x => x == null ? '' : String(x));
    });
    tabs[attr(t, 'name')] = Array.from(rows, x => x || []);
  });
  return tabs;
}

/* ---------- the BOM tabs → one entry per part number ---------- */
const money = s => { const n = parseFloat(String(s).replace(/[$,\s]/g, '')); return isFinite(n) && n > 0 ? Math.round(n * 10000) / 10000 : 0; };
const realPn = s => /\d/.test(s) && !/^(tbd|n\/?a)$/i.test(s.trim());
/* numbers written in Notes ("digikey - 0334720705"): the part as bought, often a Digi-Key or maker variant number */
const altNumbers = notes => (String(notes).match(/[A-Za-z0-9][A-Za-z0-9.\-\/]*/g) || []).filter(t => (t.match(/\d/g) || []).length >= 5);
const baseDesc = d => d.split(' - ')[0].trim();
function parseBoms(tabs) {
  const parts = new Map(), harnesses = [], skipped = [];
  for (const [name, rows] of Object.entries(tabs)) {
    if (!/^\s*BOM\b/i.test(name)) continue;
    const h = name.replace(/^\s*BOM\s*[-–:]?\s*/i, '').trim() || name.trim();
    const hi = rows.findIndex(r => r.some(c => c.trim().toLowerCase() === 'part number')); if (hi < 0) continue;
    const col = {}; rows[hi].forEach((c, i) => { const k = c.trim().toLowerCase(); if (k && !(k in col)) col[k] = i; });
    const get = (r, k) => (col[k] == null ? '' : r[col[k]] || '').trim();
    let lines = 0;
    for (const r of rows.slice(hi + 1)) {
      const raw = get(r, 'part number'); if (!raw && !get(r, 'description')) continue;
      lines++;
      const js = (get(r, 'connector #').match(/J\d+[A-Z]?/gi) || []).map(j => j.toUpperCase()), q = Math.max(0, Math.round(parseFloat(get(r, 'quantity')) || 0));
      if (!realPn(raw)) { skipped.push({ h, j: js.join(', '), pn: raw || '(blank)', d: get(r, 'description') }); continue; }
      const k = pnKey(raw), notes = get(r, 'notes'), status = get(r, 'status'), d = get(r, 'description');
      const e = parts.get(k) || { key: k, pn: raw.replace(/\s+/g, ' '), maker: '', type: '', desc: '', descs: [], cost: 0, status: [], notes: [], alts: [], used: [], perTruck: 0 };
      if (!e.maker) e.maker = get(r, 'manufacturer'); if (!e.type) e.type = get(r, 'type'); if (!e.cost) e.cost = money(get(r, 'cost per'));
      if (d && !e.descs.includes(d)) e.descs.push(d);
      if (status && !e.status.includes(status)) e.status.push(status);
      if (notes && !e.notes.includes(notes)) e.notes.push(notes);
      for (const a of altNumbers(notes)) { const ak = pnKey(a); if (ak !== k && !e.alts.some(x => x.key === ak)) e.alts.push({ key: ak, pn: a }); }
      e.used.push({ h, j: js.join(', '), q, d }); e.perTruck += q;
      parts.set(k, e);
    }
    harnesses.push({ h, lines });
  }
  for (const e of parts.values()) { const b = [...new Set(e.descs.map(baseDesc))]; e.desc = b.length === 1 ? b[0] : e.descs[0] || ''; delete e.descs; }
  return { parts: [...parts.values()], harnesses, skipped };
}

/* reads the sheet from Google: { parts, harnesses, skipped } */
async function fetchMaster(id) {
  const r = await fetch(exportUrl(id), { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT) });
  const type = r.headers.get('content-type') || '';
  if (r.status === 401 || r.status === 403 || /text\/html/.test(type)) throw new Error('Google asked for a sign-in: the PI Harness Master Doc is no longer open to anyone with the link. Set its sharing back to "Anyone with the link can view".');
  if (r.status === 404) throw new Error('Google says there is no sheet with that ID. Check MASTER_SHEET_ID in .env.');
  if (!r.ok) throw new Error(`Google answered ${r.status}. Trying again at the next sync.`);
  const tabs = readXlsx(Buffer.from(await r.arrayBuffer())), out = parseBoms(tabs);
  if (!out.harnesses.length) throw new Error('The sheet has no tabs named "BOM - …" with a Part Number column, so nothing was read.');
  return out;
}

module.exports = { fetchMaster, readXlsx, parseBoms, pnKey, sheetUrl, unzip };
