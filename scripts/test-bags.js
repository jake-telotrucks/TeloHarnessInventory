/* Checks reading distributor bag labels (web/js/bags.js): a Digi-Key 2D label with its separators sent every way a scanner in
   keyboard mode sends them (control characters, Ctrl+] turned into ␝, Alt code symbols, {GS}) and with no separators at all;
   a newer Digi-Key label with a 30P field; a Mouser label; and text that is not a label. Run: node scripts/test-bags.js */
'use strict';
const assert = require('assert');
const { readBag, mouserMfr } = require('../web/js/bags');
const GS = '\x1d', RS = '\x1e', EOT = '\x04';
const dk = ['P296-6501-1-ND', '1PCD74HC4067M96', 'K', '1K60140010', '10K72057830', '9D1347', '1TS1347HB6', '11K1', '4LMY', 'Q5', '11ZPICK', '12Z3149022', '13Z119961', '20Z0000000000000000'];
const dk2 = ['PWM1840CT-ND', '1P0334720705', '30PWM1840CT-ND', 'K', '1K75012345', '10K89012345', '9D2345', '1TAB12345', '11K1', '4LUS', 'Q25', '11ZPICK', '12Z1234567', '13Z123456', '20Z00000'];
const build = (fields, gs, rs, eot) => `[)>${rs}06${gs}${fields.join(gs)}${rs}${eot}`;
const cases = [
  ['control characters', build(dk, GS, RS, EOT)], ['Ctrl+] turned into ␝', build(dk, '\u241D', '\u241E', '')],
  ['Alt code symbols', build(dk, '\u2194', '\u25B2', '\u2666')], ['{GS} text', build(dk, '{GS}', '{RS}', '{EOT}')], ['no separators', build(dk, '', '', '')]];
for (const [how, text] of cases) {
  const b = readBag(text); assert.ok(b, how + ': read as a label');
  assert.strictEqual(b.mfr, 'CD74HC4067M96', how + ': maker\'s number'); assert.strictEqual(b.dist, '296-6501-1-ND', how + ': Digi-Key number');
  assert.strictEqual(b.qty, 5, how + ': pieces'); assert.strictEqual(b.from, 'Digi-Key', how + ': from Digi-Key');
}
for (const [how, gs] of [['separators', GS], ['no separators', '']]) {
  const b = readBag(build(dk2, gs, gs ? RS : '', gs ? EOT : ''));
  assert.strictEqual(b.mfr, '0334720705', 'newer label, ' + how); assert.strictEqual(b.dist, 'WM1840CT-ND'); assert.strictEqual(b.qty, 25, 'newer label pieces, ' + how);
}
/* Digi-Key's current label (their own example): P is the customer reference, 1P the maker's number, 30P the Digi-Key number */
const cur = ['PC1,C3,C5-7', '1P860010672008', '30P732-8605-1-ND', 'K', '1K84823210', '10K99887766', '9D2402', '1TLOT1234', '11K1', '4LDE', 'Q50', '11ZPICK', '12Z9001234', '13Z999999', '20Z0000000000'];
for (const [how, gs] of [['separators', GS], ['no separators', '']]) {
  const b = readBag(build(cur, gs, gs ? RS : '', gs ? EOT : ''));
  assert.strictEqual(b.mfr, '860010672008', 'current label maker\'s number, ' + how); assert.strictEqual(b.dist, '732-8605-1-ND', 'current label Digi-Key number (30P), ' + how); assert.strictEqual(b.qty, 50, 'current label pieces, ' + how);
}
const mouser = readBag(build(['K4500012345', '14K001', '1P33472-0606', 'Q10', '11K012345678', '4LCN', '1VMouser'], GS, RS, EOT));
assert.strictEqual(mouser.mfr, '33472-0606'); assert.strictEqual(mouser.qty, 10); assert.strictEqual(mouser.from, 'Mouser');
for (const t of ['33472-0606', 'HB12', '', 'J54', '[)>']) assert.strictEqual(readBag(t), null, `"${t}" is not a label`);
/* Mouser numbers from a bag's first bar code */
assert.deepStrictEqual(mouserMfr('571-5-963715-1-CT'), { mfr: '5-963715-1', packed: true }, 'TE at Mouser, cut tape');
assert.deepStrictEqual(mouserMfr('538-43914-1104'), { mfr: '43914-1104', packed: false }, 'Molex at Mouser');
assert.strictEqual(mouserMfr('33472-0606'), null, 'a maker\'s number with no Mouser code'); assert.strictEqual(mouserMfr('12065425'), null);
console.log('Bag labels OK: Digi-Key (5 ways a scanner sends it, the newer label and the current one with a customer reference), Mouser (2D label and first-line number), and plain codes');
