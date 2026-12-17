/* The starting parts, loaded once into an empty store: every part number from the Harness Inventory sheet (seed-data.json).
   Box numbers are not kept. A part that sat in several boxes becomes one part with the pieces added up. No part has a bin yet,
   and no count is confirmed: the sheet listed bags and reels, not single pieces, so each count shows as "not counted" until
   someone sets it (Scan, Fix counts). */
'use strict';
const fs = require('fs'), path = require('path');
function seed(store) {
  if (store.meta('seeded') || store.all('parts').length) return 0;
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed-data.json'), 'utf8')), ts = Date.now(), id = ts.toString(36) + 'seed00';
  for (const p of d.parts) store.put('parts', p.pn, { pn: p.pn, qty: p.qty, bin: '', desc: p.desc || '', maker: p.maker || '', type: p.type || '', written: p.written || '', counted: false, rev: id, updatedAt: ts, by: '' }, true);
  store.put('log', id, { id, ts, who: 'TELO Harness Inventory', email: '', kind: 'load', pn: '', qty: 0, bin: '', note: `Loaded ${d.parts.length} part numbers from the ${d.source}. Box numbers were dropped: no part has a bin yet, and counts are not confirmed.` }, true);
  store.meta('seeded', ts); store.meta('source', d.source); store.changed();
  return d.parts.length;
}
module.exports = { seed };
