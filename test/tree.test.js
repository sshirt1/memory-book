// Run: node test/tree.test.js
const F = require('../tree.js'), assert = require('assert');
const P = (id, sex = '') => ({ id, name: id, sex }), par = (a, b, type = 'birth') => ({ kind: 'parent', a, b, type }), wed = (a, b, type = 'married') => ({ kind: 'partner', a, b, type });
const both = (a, b, ...k) => k.flatMap((c) => [par(a, c), par(b, c)]);
const people = ['Gus:m', 'Gia:f', 'Dan:m', 'Dee:f', 'Ann:f', 'Al:m', 'Me:f', 'Bro:m', 'Cou:m', 'CouW:f', 'CouKid:f', 'Hub:m', 'HubMa:f', 'HubSis:f', 'Kid:m', 'KidW:f', 'GKid:f', 'Step:f', 'StepKid:m', 'Half:m', 'Ggpa:m', 'GAunt:f', 'GCous:f', 'GCousKid:m', 'Lone', 'Ado:f', 'CouWMa:f'].map((x) => P(...x.split(':')));
const links = [wed('Gus', 'Gia'), ...both('Gus', 'Gia', 'Dan', 'Ann'), wed('Dan', 'Dee', 'former'), ...both('Dan', 'Dee', 'Me', 'Bro'), wed('Ann', 'Al'), ...both('Ann', 'Al', 'Cou'), wed('Cou', 'CouW'), ...both('Cou', 'CouW', 'CouKid'),
  wed('Me', 'Hub'), par('HubMa', 'Hub'), par('HubMa', 'HubSis'), ...both('Me', 'Hub', 'Kid'), wed('Kid', 'KidW'), ...both('Kid', 'KidW', 'GKid'), wed('Dan', 'Step'), par('Step', 'StepKid'), ...both('Dan', 'Step', 'Half'),
  par('Ggpa', 'Gus'), par('Ggpa', 'GAunt'), par('GAunt', 'GCous'), par('GCous', 'GCousKid'), par('Me', 'Ado', 'adopted'), par('CouWMa', 'CouW')];
const T = F.index(people, links), L = F.labels(T, 'Me');
const want = { Me: 'you', Dan: 'father', Gia: 'grandmother', Ggpa: 'great-grandfather', Ann: 'aunt', Al: 'uncle by marriage', Bro: 'brother', Half: 'half-brother', Cou: 'first cousin', CouKid: 'first cousin once removed', CouW: 'first cousin’s wife',
  Hub: 'husband', HubMa: 'mother-in-law', HubSis: 'sister-in-law', Kid: 'son', KidW: 'daughter-in-law', GKid: 'granddaughter', Step: 'stepmother', StepKid: 'stepbrother', GAunt: 'great-aunt', GCous: 'first cousin once removed', GCousKid: 'second cousin', Lone: '', Ado: 'daughter' };
for (const [k, v] of Object.entries(want)) assert.strictEqual(L.get(k), v, k);
assert.strictEqual(L.get('CouWMa'), 'first cousin’s mother-in-law');
assert.strictEqual(F.labels(T, 'Gus').get('GKid'), 'great-great-granddaughter'); assert.strictEqual(F.labels(T, 'CouKid').get('Me'), 'first cousin once removed');
assert(F.loops(T, 'Me', 'Gus')); assert(!F.loops(T, 'Gus', 'Lone'));
const check = (T, name) => {
  const l = F.layout(T), c = [...l.pos];
  for (const [i, [a, p]] of c.entries()) for (const [b, q] of c.slice(i + 1)) assert(Math.abs(p.x - q.x) >= F.W || Math.abs(p.y - q.y) >= F.H, name + ' overlap ' + a + ' ' + b);
  for (const [id, p] of c) { assert(isFinite(p.x + p.y)); for (const q of T.par.get(id)) assert(l.pos.get(q.id).y < p.y, name + ' parent above ' + id); }
  return l;
};
const l = check(T, 'family'); assert.deepStrictEqual(l.loose, ['Lone']);
assert.deepStrictEqual(F.path(T, 'Me', 'Al'), ['Me', 'Dan', 'Gus', 'Ann', 'Al']); assert.deepStrictEqual(F.path(T, 'Me', 'Lone'), []);
check(F.index([], []), 'empty'); check(F.index([P('a'), P('b')], [wed('a', 'b')]), 'pair');
check(F.index(['a', 'b', 'c', 'd'].map((x) => P(x)), [wed('a', 'b'), par('a', 'c'), wed('c', 'b'), par('b', 'd'), par('c', 'd')]), 'odd');
F.layout(F.index([P('a'), P('b')], [par('a', 'b'), par('b', 'a')]));   // broken data must not hang
let seed = 7; const rnd = (n) => (seed = seed * 16807 % 2147483647) % n;
const big = [P('r0'), P('r1')], bl = [wed('r0', 'r1')]; let couples = [['r0', 'r1']];
for (let g = 0; g < 5; g++) { const nx = []; for (const [a, b] of couples) for (let i = 0, n = 1 + rnd(4); i < n; i++) { const c = 'p' + big.length; big.push(P(c)); bl.push(par(a, c), par(b, c)); if (rnd(4)) { const m = 'p' + big.length; big.push(P(m)); bl.push(wed(c, m)); nx.push([c, m]); if (!rnd(3)) { const q = 'p' + big.length; big.push(P(q)); bl.push(par(q, m)); } } } couples = nx; }
const t0 = Date.now(), BT = F.index(big, bl); check(BT, 'big'); F.labels(BT, 'p5'); console.log(big.length + ' people laid out in ' + (Date.now() - t0) + ' ms');
const g = F.gedcom(T, 'Test'); assert(g.startsWith('0 HEAD') && g.trim().endsWith('0 TRLR') && g.includes('2 PEDI adopted') && g.includes('1 DIV Y'));
if (process.argv[2]) require('fs').writeFileSync(process.argv[2], F.svg(T, l, { labels: L, me: 'Me', title: 'Test family' }));
console.log('all good');
