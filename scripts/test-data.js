/* Checks the data that ships with the app: the starting parts (server/lib/seed-data.json) and the packing lists (web/js/packlists.js).
   Run: node scripts/test-data.js (part of npm test). */
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const key = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '');

/* starting parts: a part number once, a whole count of zero or more, no box number, and no two spellings of one number */
const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'lib', 'seed-data.json'), 'utf8'));
assert.ok(seed.source && Array.isArray(seed.parts) && seed.parts.length > 0, 'seed parts');
const pns = new Set(), keys = new Set();
for (const p of seed.parts) {
  assert.ok(/^[A-Za-z0-9][A-Za-z0-9 ._\-/+#]{0,39}$/.test(p.pn), `part number ${p.pn}`);
  assert.ok(Number.isInteger(p.qty) && p.qty >= 0, `count of ${p.pn}`);
  assert.ok(!('box' in p) && !('bin' in p), `${p.pn} carries no box or bin`);
  assert.ok(!pns.has(p.pn) && !keys.has(key(p.pn)), `${p.pn} is listed once`); pns.add(p.pn); keys.add(key(p.pn));
}

/* packing lists: each J number on one list, pieces add up, quantities are whole numbers above zero */
const ctx = {}; vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'web', 'js', 'packlists.js'), 'utf8') + '\nthis.PL = PL; this.PL_SOURCE = PL_SOURCE;', ctx);
const PL = ctx.PL; assert.ok(Array.isArray(PL) && PL.length > 0 && ctx.PL_SOURCE, 'packing lists');
const js = new Set(), ids = new Set();
for (const l of PL) {
  assert.ok(/^PL-[A-Z]{2}-\d{2}$/.test(l.id) && !ids.has(l.id), `list id ${l.id}`); ids.add(l.id);
  assert.ok(l.h && l.js.length && l.rows.length, `${l.id} has a harness, J numbers and lines`);
  for (const [j, name] of l.js) { assert.ok(/^J\d{1,3}$/.test(j) && name, `${l.id}: ${j}`); assert.ok(!js.has(j), `${j} is on one list`); js.add(j); }
  for (const r of l.rows) { assert.ok(r.pn && r.t && r.m && r.d, `${l.id}: a line is complete`); assert.ok(Number.isInteger(r.q) && r.q > 0, `${l.id}: quantity of ${r.pn}`); assert.ok(r.j === 'Kit shared' || l.js.some(([j]) => j === r.j), `${l.id}: ${r.j} is one of its J numbers`); }
  assert.strictEqual(l.pieces, l.rows.reduce((a, r) => a + r.q, 0), `${l.id}: pieces add up`);
}
console.log(`Data OK: ${seed.parts.length} starting parts, ${PL.length} packing lists, ${js.size} J numbers`);
