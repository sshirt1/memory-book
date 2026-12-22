// node test/gedcom.test.js : a made-up family file against a made-up tree
const I = require('../gedcom.js'), assert = require('assert');
const file = I.read(`0 HEAD
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Morty /Hill/
1 SEX M
1 BIRT
2 DATE 13 Mar 1928
1 DEAT
2 DATE 21 Jun 2020
0 @I2@ INDI
1 NAME Dora /Lake/
1 SEX F
0 @I3@ INDI
1 NAME Susan /Hill/
1 BIRT
2 DATE 20 Jul 1965
0 @I4@ INDI
1 NAME Old /Hill/
1 BIRT
2 DATE Abt. 1890
0 @I5@ INDI
1 NAME Pat /Hill/
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I3@
1 CHIL @I5@
1 MARR
2 DATE 10 Jun 1950
0 @F2@ FAM
1 HUSB @I4@
1 CHIL @I1@
0 TRLR`, 2026);
const p = (n) => file.people.find((x) => x.id === '@I' + n + '@');
assert.strictEqual(p(4).born, '~1890'); assert(p(4).passed); assert.strictEqual(p(3).born, ''); assert.strictEqual(p(3).bday, '07-20'); assert(!p(3).passed);
const blank = { maiden: '', nick: '', sex: '', passed: false, born: '', died: '', bday: '', yahrzeit: '', note: '' };
const people = [{ id: 'a', name: 'Buddy Hill' }, { id: 'b', name: 'Dora Hill', bday: '01-01' }, { id: 'c', name: 'Susie Reed' }, { id: 'e', name: 'Pat Hill' }].map((x) => ({ ...blank, ...x })), par = (a, b) => ({ id: a + b, kind: 'parent', type: 'birth', a, b });
const links = [{ id: 'm', kind: 'partner', type: 'married', a: 'a', b: 'b', day: '' }, par('a', 'c'), par('b', 'c'), par('a', 'e'), par('b', 'e')];
const m = I.match(file, people, links); assert.deepStrictEqual([1, 2, 3, 4, 5].map((n) => (m.get('@I' + n + '@') || {}).id), ['a', 'b', 'c', undefined, 'e']); assert(!m.get('@I1@').sure);
const pl = I.plan(file, people, links, new Map([...m].map(([k, v]) => [k, v.id])), new Map([['@I4@', 'n']]), new Set(['@I1@']));
assert.deepStrictEqual(pl.people.map((x) => x.name), ['Old Hill']); assert.deepStrictEqual(pl.links.map((l) => [l.a, l.b]), [['n', 'a']]); assert.deepStrictEqual(pl.days, [{ id: 'm', day: '06-10' }]);
const f = (id) => pl.fill.find((x) => x.id === id); assert.strictEqual(f('a').note, 'Also known as Morty Hill.'); assert.strictEqual(f('a').yahrzeit, 'Sivan 29'); assert.strictEqual(f('b').bday, undefined); assert.strictEqual(f('b').maiden, 'Lake'); assert(pl.fill.every((x) => !('name' in x)));
assert.throws(() => I.read('hello')); { const f = I.read('0 HEAD\n0 @A@ INDI\n1 NAME Bea Lou /Oak/\n0 @B@ INDI\n1 NAME Ann /Oak/\n0 TRLR'), P = (id, name) => ({ id, name, maiden: '', nick: '', note: '', sex: '', bday: '' });
  const f2 = I.plan(f, [P('x', 'Bea Lou'), P('y', 'Ann Elm')], [], new Map([['@A@', 'x'], ['@B@', 'y']]), new Map()).fill; assert.deepStrictEqual(f2, [{ id: 'y', maiden: 'Oak' }]); }
console.log('import: all good');
