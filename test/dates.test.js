// node test/dates.test.js : checks the Hebrew calendar against the one built into Node, and the calendar file
const D = require('../dates.js'), assert = require('assert');
const f = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const same = { Tishri: 'Tishrei', Heshvan: 'Cheshvan', Tamuz: 'Tammuz' };
for (let n = D.dayNo(1900, 1, 1); n < D.dayNo(2101, 1, 1); n++) {
  const p = Object.fromEntries(f.formatToParts(n * D.DAY).map((x) => [x.type, x.value])), h = D.toHeb(n);
  assert.deepStrictEqual([h.year, h.month, h.day], [+p.year, same[p.month] || p.month, +p.day], D.iso(n));
  assert.strictEqual(D.fromHeb(h.year, h.month, h.day), n);
}
const y = (year, s) => D.iso(D.yahrzeitIn(year, D.readHeb(s)));
assert.strictEqual(y(5785, 'Nisan 15'), '2025-04-13'); assert.strictEqual(y(5786, 'Tishrei 10'), '2025-10-02');
assert.strictEqual(D.toHeb(D.yahrzeitIn(5784, D.readHeb('Adar 7'))).month, 'Adar I'); assert.strictEqual(D.toHeb(D.yahrzeitIn(5785, D.readHeb('Adar II 7'))).month, 'Adar');
for (let q = 5780; q < 5850; q++) for (const [m, len] of D.HEB) for (let d = 1; d <= len; d++) { const n = D.yahrzeitIn(q, { month: m, day: d }); assert(Number.isInteger(n) && D.toHeb(n).year === q, q + m + d); }
for (const s of ['', '13-01', '02-30', '00-10', '1-1', null]) assert(!D.okDay(s)); assert(D.okDay('02-29')); for (const s of ['', 'Elul 30', 'Foo 1', 'Nisan 0', undefined]) assert(!D.okHeb(s)); assert(D.okHeb('Adar II 29'));
const people = [{ id: 'a', name: 'Ann; Lee', bday: '02-29' }, { id: 'b', name: 'Bob', passed: true, yahrzeit: 'Nisan 14', bday: '12-31' }, { id: 'c', name: 'Cy', bday: '01-01' }, { id: 'd', name: 'Di', bday: '05-05' }, { id: 'e', name: 'Ed' }];
const links = [{ id: 'l', kind: 'partner', type: 'married', a: 'a', b: 'b', day: '06-10' }, { id: 'm', kind: 'parent', type: 'birth', a: 'a', b: 'c' }, { id: 'n', kind: 'partner', type: 'former', a: 'c', b: 'e', day: '07-07' }, { id: 'o', kind: 'parent', type: 'birth', a: 'd', b: 'b' }];
const all = D.dates(people, links), t = D.dayNo(2026, 12, 22), next = D.between(all, t, t + 364);
assert.deepStrictEqual(next.map((e) => D.iso(e.n)), ['2026-12-31', '2027-01-01', '2027-02-28', '2027-04-21', '2027-05-05', '2027-06-10']);
assert.deepStrictEqual([...D.branch(links, 'a')].sort(), ['a', 'b', 'c', 'e']); assert.deepStrictEqual([...D.branch(links, 'd')].sort(), ['a', 'b', 'd']);
const file = D.ics('Fam, ily', all, t);
assert(file.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)); assert(file.includes('SUMMARY:Ann\\; Lee’s birthday')); assert(file.includes('BYMONTHDAY=-1'));
const uids = file.match(/UID:.*/g); assert.strictEqual(new Set(uids).size, uids.length); assert.strictEqual(uids.length, 5 + 10);
console.log('dates: all good,', uids.length, 'events');
