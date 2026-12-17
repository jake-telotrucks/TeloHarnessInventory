/* TELO Harness Inventory: distributor bag labels (Digi-Key, Mouser and other ECIA / ISO 15434 2D labels).
   The 2D code on a Digi-Key bag holds several fields, each starting with its ID: 1P (the maker's part number, the one used here),
   30P (the Digi-Key number), P (the customer reference; the Digi-Key number when none was given), Q (pieces in the bag), 1T (lot), 9D (date code), K / 1K / 10K (order numbers)... A scanner in keyboard mode types
   them all in one go. Between fields it sends a separator (GS), which reaches the page as Ctrl+] (turned into ␝ by scan.js),
   as an Alt code symbol (↔ ▲ ♦), as the control character itself, or not at all. All of these are read here.
   Pure functions, no page: scripts/test-bags.js checks them in Node. */
'use strict';
const BAG_GS = '\u241D', BAG_RS = '\u241E';
/* every way a separator arrives, made one character: GS between fields, RS around the message, EOT at the end dropped */
const bagSeps = s => String(s == null ? '' : s)
  .replace(/\{GS\}|<GS>|\x1d|\u2194/gi, BAG_GS).replace(/\{RS\}|<RS>|\x1e|\u25B2/gi, BAG_RS).replace(/\{EOT\}|<EOT>|\x04|\u2666/gi, '');
/* the fields that can follow a maker's number on a label with no separators, where it ends */
const BAG_NEXT = [/30P/, /K1K\d/, /K\d*1K\d/, /1K\d/, /10K\d/, /9D\d/, /Q\d+(?=$|11K|4L|11Z|1V|1T|20Z)/, /11K\d/, /4L[A-Z]{2}/, /1T[A-Z0-9]/, /11Z/, /12Z\d/, /13Z\d/, /20Z0/, /1V[A-Z]/];
/* { mfr: the maker's part number (1P), dist: the distributor's number (30P, or P when it is a Digi-Key number), qty (Q), lot (1T), date (9D), from: 'Digi-Key' | 'Mouser' | '' }
   or null when the text is not a bag label */
function readBag(raw) {
  const s = bagSeps(raw).trim(); if (!/^\[\)>/.test(s)) return null;
  const body = s.replace(/^\[\)>\s*/, '').replace(new RegExp(BAG_RS, 'g'), BAG_GS).replace(new RegExp('^' + BAG_GS + '*06' + '(?=' + BAG_GS + '|[A-Z0-9])'), '');
  const out = { mfr: '', dist: '', qty: 0, lot: '', date: '', from: '' };
  if (body.includes(BAG_GS)) {
    /* with separators: each field is its ID (digits, then one letter) and its value */
    for (const f of body.split(BAG_GS)) {
      const m = f.trim().match(/^(\d{0,3}[A-Z])(.*)$/); if (!m) continue; const [, id, v] = m, val = v.trim();
      if (id === '1P' && !out.mfr) out.mfr = val; else if (id === '30P') out.dist = val; else if (id === 'P' && !out.dist && /-ND$/i.test(val)) out.dist = val;
      else if (id === 'Q' && !out.qty) out.qty = parseInt(val, 10) || 0; else if (id === '1T') out.lot = val; else if (id === '9D') out.date = val;
      else if (id === '1V' && /mouser/i.test(val)) out.from = 'Mouser';
    }
  } else {
    /* no separators: the Digi-Key number ends in -ND, the maker's number follows 1P and ends where a known field starts */
    const b = body.replace(/^06/, ''); let rest = b;
    const dk = b.match(/^P(.+?-ND)(?=1P)/); if (dk) { out.dist = dk[1]; rest = b.slice(dk[0].length); }
    else { const p = b.match(/^P(.*?)(?=1P)/); if (p) rest = b.slice(p[0].length); }   /* a customer reference, not a part number */
    const d30 = b.match(/30P(.+?-ND)/); if (d30) out.dist = d30[1];
    const i = rest.indexOf('1P');
    if (i >= 0) { const tail = rest.slice(i + 2); let end = tail.length;
      for (const re of BAG_NEXT) { const m = tail.slice(1).match(re); if (m && m.index + 1 < end) end = m.index + 1; }
      out.mfr = tail.slice(0, end); }
    const q = b.match(/(?:^|[A-Z0-9-])Q(\d{1,7})(?=$|11K|4L|11Z|1V|1T|20Z)/); if (q) out.qty = parseInt(q[1], 10) || 0;
  }
  if (!out.from && /-ND$/i.test(out.dist)) out.from = 'Digi-Key';
  return out.mfr || out.dist ? out : null;
}
/* a Mouser number, from the bar code on the first line of a Mouser bag: their 3-digit maker code (571 TE, 538 Molex...), the
   maker's number, and sometimes a packaging ending (-CT cut tape, -TR reel). Gives the maker's number, or '' when it isn't one.
   scanCode (core.js) only uses it when that number is a part here, is in the master doc, or the packaging ending shows it is
   Mouser's, so a maker's number that starts with three digits and a dash (Hirschmann 807-445-501) is never cut. */
function mouserMfr(code) { const m = String(code || '').trim().match(/^(\d{3})-(.+?)(-(?:CT|TR|CUT|REEL))?$/i); return m && /[A-Z0-9]/i.test(m[2]) ? { mfr: m[2], packed: !!m[3] } : null; }
if (typeof module !== 'undefined') module.exports = { readBag, bagSeps, BAG_GS, mouserMfr };
