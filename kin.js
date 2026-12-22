'use strict';
// 👪 Whose family is whose: what "my family" is, and who can see someone kept to one side of the family.
// No page, no network. The server uses it too (it decides what is sent), and test/kin.test.js checks it.
globalThis.FamilyKin = (() => {
  // Birth and adopted parents only, and no former partners
  function graph(people, links) {
    const up = new Map(), down = new Map(), mates = new Map(), all = new Map();
    for (const p of people) { up.set(p.id, []); down.set(p.id, []); mates.set(p.id, []); all.set(p.id, []); }
    for (const l of links) {
      if (!up.has(l.a) || !up.has(l.b) || l.a === l.b) continue;
      all.get(l.a).push(l.b); all.get(l.b).push(l.a);
      if (l.kind === 'partner') { if (l.type !== 'former') { mates.get(l.a).push(l.b); mates.get(l.b).push(l.a); } } else if (l.type !== 'step') { up.get(l.b).push(l.a); down.get(l.a).push(l.b); }
    }
    return { up, down, mates, all };
  }
  const walk = (from, next, far = Infinity) => {   // everyone reached, with how many steps it took
    const m = new Map(); let now = []; for (const x of from) if (!m.has(x)) { m.set(x, 0); now.push(x); }
    for (let n = 1; now.length && n <= far; n++) { const then = []; for (const x of now) for (const y of next.get(x) || []) if (!m.has(y)) { m.set(y, n); then.push(y); } now = then; }
    return m;
  };
  const withMates = (G, set) => { for (const x of [...set]) for (const m of G.mates.get(x) || []) set.add(m); return set; };
  const blood = (G, ids) => new Set(walk(walk(ids, G.up).keys(), G.down).keys());
  // The relatives of someone and of their husband or wife, with their husbands and wives. It works both ways: if A is in B's, B is in A's.
  const kin = (G, id) => { if (!G.up.has(id)) return new Set(); const out = new Set(); for (const x of withMates(G, new Set([id]))) for (const y of blood(G, [x])) out.add(y); return withMates(G, out); };
  // The family the book is about: the first person's relatives and their partner's
  const main = (G, first) => kin(G, first);

  // "My family": every ancestor, everyone who comes from ancestors up to `far` generations up, and the same for a husband or wife.
  // view: { far: 1 | 2 | 3, add: [ids, each with their own family below], hide: [ids, and whoever is connected only through them] }
  function near(G, who, view = {}) {
    if (!G.up.has(who)) return new Set();
    const far = view.far || 2, out = new Set();
    for (const x of withMates(G, new Set([who]))) {
      const above = walk([x], G.up); for (const y of above.keys()) out.add(y);
      for (const y of walk([...above].filter(([, n]) => n <= far).map(([y]) => y), G.down).keys()) out.add(y);
    }
    for (const x of view.add || []) if (G.up.has(x)) for (const y of walk(withMates(G, new Set([x])), G.down).keys()) out.add(y);
    withMates(G, out);
    for (const x of [...out]) for (const c of G.down.get(x)) if (out.has(c)) for (const p of G.up.get(c)) out.add(p);   // a child's other parent
    const hide = new Set((view.hide || []).filter((x) => x !== who)); if (!hide.size) return out;
    const reach = (ok) => { const s = new Set([who]), q = [who]; while (q.length) for (const y of G.all.get(q.pop())) if (ok(y) && !s.has(y)) { s.add(y); q.push(y); } return s; };
    const was = reach((x) => out.has(x)), now = reach((x) => out.has(x) && !hide.has(x));
    return new Set([...out].filter((x) => !hide.has(x) && (!was.has(x) || now.has(x))));
  }

  // Who one visitor may see. people: [{ id, seen: '' everyone | 'side' that side of the family | 'me' only the keeper, keeper: account id }]
  // v: { all: the book's owner, fam, acct: account id, person: who they are on the tree, only once the owner confirmed it }
  function visible(G, people, v) {
    if (v.all) return new Set(people.map((p) => p.id));
    const mine = v.fam && v.person ? kin(G, v.person) : null;
    return new Set(people.filter((p) => !p.seen || v.fam && (v.acct && p.keeper === v.acct || p.seen === 'side' && mine && mine.has(p.id))).map((p) => p.id));
  }
  // Would new connections let anyone who was already here see someone hidden from the person making them?
  function opens(old, fresh, before, after, hidden) {
    const A = graph(old, before), B = graph([...old, ...fresh], after), here = new Set(A.up.keys());
    return hidden.some((id) => { const was = kin(A, id); for (const x of kin(B, id)) if (here.has(x) && !was.has(x)) return true; return false; });
  }
  return { graph, kin, main, near, visible, opens };
})();
if (typeof module !== 'undefined') module.exports = globalThis.FamilyKin;
