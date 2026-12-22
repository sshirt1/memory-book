// node test/kin.test.js
const assert = require('assert'), K = require('../kin.js');
// Gus + Gia are the family the book is about. Me (their grandchild) married Wif. Wif's side: Dad + Mum, Aunt + Unc, Cuz; UncMa is Unc's mother. Bro married Sis2, whose mother is Sis2Ma
const names = 'Gus Gia GusPa GusSib Ann Al AlMa Cou CouW CouWMa Me Bro Sis2 Sis2Ma Wif Kid Dad Mum MumPa DadPa Aunt Unc UncMa Cuz Ex ExMa Dan DanW Lone Second'.split(' ');
const par = (a, b, type = 'birth') => ({ kind: 'parent', type, a, b }), wed = (a, b, type = 'married') => ({ kind: 'partner', type, a, b });
const links = [wed('Gus', 'Gia'), par('GusPa', 'Gus'), par('GusPa', 'GusSib'), par('GusSib', 'Second'), ...['Ann', 'Dan'].flatMap((c) => [par('Gus', c), par('Gia', c)]), wed('Ann', 'Al'), par('AlMa', 'Al'), par('Ann', 'Cou'), par('Al', 'Cou'), wed('Cou', 'CouW'), par('CouWMa', 'CouW'),
  wed('Dan', 'DanW'), ...['Me', 'Bro'].flatMap((c) => [par('Dan', c), par('DanW', c)]), wed('Bro', 'Sis2'), par('Sis2Ma', 'Sis2'), wed('Me', 'Wif'), wed('Me', 'Ex', 'former'), par('ExMa', 'Ex'), par('Me', 'Kid'), par('Wif', 'Kid'),
  par('Dad', 'Wif'), par('Mum', 'Wif'), wed('Dad', 'Mum'), par('MumPa', 'Mum'), par('DadPa', 'Dad'), par('DadPa', 'Aunt'), wed('Aunt', 'Unc'), par('UncMa', 'Unc'), par('Aunt', 'Cuz'), par('Unc', 'Cuz')];
const people = names.map((id) => ({ id, seen: '', keeper: null })), G = K.graph(people, links), has = (s, ...l) => l.forEach((x) => assert(s.has(x), x + ' should be in')), not = (s, ...l) => l.forEach((x) => assert(!s.has(x), x + ' should be out'));
// what "my family" is
const me = K.near(G, 'Me'); has(me, 'Gus', 'GusPa', 'Ann', 'Al', 'Cou', 'CouW', 'Bro', 'Sis2', 'Wif', 'Kid', 'Dad', 'MumPa', 'DadPa', 'Aunt', 'Unc', 'Cuz'); not(me, 'AlMa', 'CouWMa', 'Sis2Ma', 'UncMa', 'GusSib', 'Second', 'Lone', 'Ex', 'ExMa');
not(K.near(G, 'Me', { far: 1 }), 'Ann', 'Cou', 'Aunt'); has(K.near(G, 'Me', { far: 1 }), 'Gus', 'GusPa', 'Bro'); has(K.near(G, 'Me', { far: 3 }), 'GusSib', 'Second');
const kid = K.near(G, 'Kid'); has(kid, 'Gus', 'Dad', 'MumPa', 'Bro'); not(kid, 'Sis2Ma', 'UncMa');
const cut = K.near(G, 'Me', { hide: ['Ann'], add: ['Second'] }); not(cut, 'Ann', 'Al', 'Cou', 'CouW'); has(cut, 'Second', 'Gia');
assert.strictEqual(K.near(G, 'nobody').size, 0); has(K.near(G, 'Me', { hide: ['Me'] }), 'Me');
// who sees someone kept to one side
const hide = (ids, seen = 'side', keeper = null) => people.map((p) => ids.includes(p.id) ? { ...p, seen, keeper } : p), sees = (ps, v) => K.visible(G, ps, { fam: true, ...v });
const side = ['Dad', 'Mum', 'MumPa', 'DadPa', 'Aunt', 'Unc', 'Cuz'], ps = hide(side, 'side', 'acctW');
for (const w of ['Wif', 'Me', 'Kid']) has(sees(ps, { acct: 'x', person: w }), ...side);
has(sees(ps, { acct: 'x', person: 'Unc' }), 'Aunt', 'Wif', 'Dad'); not(sees(ps, { acct: 'x', person: 'MumPa' }), 'Aunt', 'Unc', 'Cuz', 'DadPa');
for (const w of ['Bro', 'Sis2', 'Gus', 'Cou', 'Ex', 'Lone', 'UncMa'].slice(0, 6)) not(sees(ps, { acct: 'x', person: w }), ...side);
not(sees(ps, { acct: 'x' }), ...side); not(sees(ps, {}), ...side); not(K.visible(G, ps, { fam: false, acct: 'acctW', person: 'Wif' }), ...side); has(sees(ps, { acct: 'acctW' }), ...side); has(K.visible(G, ps, { all: true }), ...side);
const own = hide(['Aunt'], 'me', 'acctW'); has(sees(own, { acct: 'acctW' }), 'Aunt'); not(sees(own, { acct: 'x', person: 'Wif' }), 'Aunt'); not(sees(hide(['Aunt'], 'me'), { acct: '', person: 'Wif' }), 'Aunt');
for (const a of names) for (const b of names) assert.strictEqual(K.kin(G, a).has(b), K.kin(G, b).has(a), a + ' and ' + b);   // the same both ways
// tricks to get in
const tries = (fresh, more) => K.opens(people, fresh.map((id) => ({ id })), links, [...links, ...more], side);
assert(tries([], [par('Dad', 'Bro')])); assert(tries(['X'], [par('X', 'Bro'), par('X', 'Dad')])); assert(tries([], [wed('Bro', 'Wif')])); assert(tries(['X'], [par('Wif', 'X'), wed('X', 'Lone')]));
assert(!tries(['X'], [par('Me', 'X'), par('Wif', 'X')])); assert(!tries(['X'], [par('Bro', 'X'), par('Sis2', 'X')]));
const M = K.main(G, 'Gus'); has(M, 'Me', 'Wif', 'Al', 'GusSib', 'Second', 'CouW'); not(M, 'Dad', 'AlMa', 'Sis2Ma', 'Lone');
console.log('all good');
