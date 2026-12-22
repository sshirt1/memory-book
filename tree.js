'use strict';
// 🌳 The thinking part of the family tree: no page, no network, so test/tree.test.js can check it.
// people: [{ id, name, sex: 'f' | 'm' | '', passed, born, died, maiden, nick, note }]
// links:  [{ kind: 'parent', a: <parent>, b: <child>, type: 'birth' | 'adopted' | 'step' }
//          { kind: 'partner', a, b, type: 'married' | 'partner' | 'former' }]
const FamilyTree = (() => {
  function index(people, links) {
    const by = new Map(people.map((p) => [p.id, p])), par = new Map(), kids = new Map(), mates = new Map();
    for (const p of people) { par.set(p.id, []); kids.set(p.id, []); mates.set(p.id, []); }
    for (const l of links) {
      if (!by.has(l.a) || !by.has(l.b) || l.a === l.b) continue;
      if (l.kind === 'parent') { par.get(l.b).push({ id: l.a, type: l.type }); kids.get(l.a).push({ id: l.b, type: l.type }); }
      else { mates.get(l.a).push({ id: l.b, type: l.type }); mates.get(l.b).push({ id: l.a, type: l.type }); }
    }
    // Brothers and sisters by age: the order the family set (rank), or else birth years when all of them are known
    const groups = [];   // [[oldest, ..., youngest], ...] for the layout
    for (const [id, l] of kids) {
      const p = (x) => by.get(x.id), own = l.filter((x) => x.type !== 'step'), year = (x) => +String(p(x).born || '').replace('~', '');
      const age = own.some((x) => p(x).rank) ? (x) => p(x).rank || 999 : own.length > 1 && own.every(year) ? year : null;
      if (!age) continue;
      l.sort((a, b) => (a.type === 'step') - (b.type === 'step') || age(a) - age(b));
      const steps = []; for (const x of own.sort((a, b) => age(a) - age(b))) { const last = steps[steps.length - 1]; if (last && last.age === age(x)) last.ids.push(x.id); else steps.push({ age: age(x), ids: [x.id] }); }
      if (steps.length > 1) groups.push(steps.map((s) => s.ids));
    }
    const up = new Map();
    const anc = (id) => {   // everyone above (birth and adopted), with how many generations up; includes the person at 0
      if (up.has(id)) return up.get(id);
      const m = new Map([[id, 0]]), q = [id];
      while (q.length) { const x = q.shift(); for (const p of par.get(x)) if (p.type !== 'step' && !m.has(p.id)) { m.set(p.id, m.get(x) + 1); q.push(p.id); } }
      up.set(id, m); return m;
    };
    return { by, par, kids, mates, anc, groups };
  }
  const own = (list) => list.filter((x) => x.type !== 'step');
  function siblings(T, id) {
    const out = new Set();
    for (const p of own(T.par.get(id))) for (const k of own(T.kids.get(p.id))) if (k.id !== id) out.add(k.id);
    return [...out];
  }

  // ---- who is P to M?
  const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
  const ord = (n) => ORD[n] || n + 'th';
  const greats = (n) => n <= 0 ? '' : n <= 2 ? 'great-'.repeat(n) : ord(n) + ' great-';
  const word = (p, f, m, n) => p.sex === 'f' ? f : p.sex === 'm' ? m : n;
  function blood(T, M, P) {
    const a = T.anc(M), b = T.anc(P), p = T.by.get(P);
    let u = 0, v = 0, best = Infinity;
    for (const [id, d] of a) if (b.has(id) && d + b.get(id) < best) { best = d + b.get(id); u = d; v = b.get(id); }
    if (best === Infinity || M === P) return null;
    let s;
    if (v === 0) s = u === 1 ? word(p, 'mother', 'father', 'parent') : greats(u - 2) + word(p, 'grandmother', 'grandfather', 'grandparent');
    else if (u === 0) s = v === 1 ? word(p, 'daughter', 'son', 'child') : greats(v - 2) + word(p, 'granddaughter', 'grandson', 'grandchild');
    else if (u === 1 && v === 1) {
      const x = own(T.par.get(M)).map((q) => q.id), y = own(T.par.get(P)).map((q) => q.id);
      s = (x.length > 1 && y.length > 1 && x.filter((q) => y.includes(q)).length === 1 ? 'half-' : '') + word(p, 'sister', 'brother', 'sibling');
    } else if (u === 1) s = greats(v - 2) + word(p, 'niece', 'nephew', 'niece or nephew');
    else if (v === 1) s = greats(u - 2) + word(p, 'aunt', 'uncle', 'aunt or uncle');
    else {
      const away = Math.abs(u - v);
      s = ord(Math.min(u, v) - 1) + ' cousin' + (away ? away === 1 ? ' once removed' : away === 2 ? ' twice removed' : ' ' + away + ' times removed' : '');
    }
    return { s, d: best, u, v };
  }
  function mate(T, M, P) {
    const l = T.mates.get(M).find((x) => x.id === P), p = T.by.get(P);
    return l ? { s: l.type === 'married' ? word(p, 'wife', 'husband', 'spouse') : l.type === 'former' ? 'former partner' : 'partner', d: 1 } : null;
  }
  function step(T, M, P) {
    const p = T.by.get(P);
    if (T.par.get(M).some((x) => x.id === P)) return { s: word(p, 'stepmother', 'stepfather', 'step-parent'), d: 1 };
    if (T.kids.get(M).some((x) => x.id === P)) return { s: word(p, 'stepdaughter', 'stepson', 'stepchild'), d: 1 };
    return null;
  }
  const basic = (T, M, P) => blood(T, M, P) || mate(T, M, P) || step(T, M, P);
  function marriage(T, M, P) {
    const p = T.by.get(P), now = (id) => T.mates.get(id).filter((x) => x.type !== 'former').map((x) => x.id);
    for (const s of now(M)) {   // my partner's family
      const b = blood(T, s, P); if (!b) continue;
      if (b.v === 0 && b.u === 1) return word(p, 'mother-in-law', 'father-in-law', 'parent-in-law');
      if (b.u === 0 && b.v === 1) return word(p, 'stepdaughter', 'stepson', 'stepchild');
      if (b.u === 1 && b.v === 1) return word(p, 'sister-in-law', 'brother-in-law', 'sibling-in-law');
    }
    for (const r of now(P)) {   // married into my family
      const b = blood(T, M, r); if (!b) continue;
      if (b.v === 0) return b.u === 1 ? word(p, 'stepmother', 'stepfather', 'step-parent') : 'step-' + greats(b.u - 2) + word(p, 'grandmother', 'grandfather', 'grandparent');
      if (b.u === 0 && b.v === 1) return word(p, 'daughter-in-law', 'son-in-law', 'child-in-law');
      if (b.u === 1 && b.v === 1) return word(p, 'sister-in-law', 'brother-in-law', 'sibling-in-law');
      if (b.v === 1) return greats(b.u - 2) + word(p, 'aunt', 'uncle', 'aunt or uncle') + ' by marriage';
    }
    const steps = new Set();
    for (const x of T.par.get(M)) { if (x.type === 'step') steps.add(x.id); else now(x.id).forEach((y) => steps.add(y)); }
    for (const x of steps) if (T.kids.get(x).some((c) => c.id === P)) return word(p, 'stepsister', 'stepbrother', 'stepsibling');
    return null;
  }
  // Every person's label for one "me": Map id → text ('' when nothing connects them)
  function labels(T, M) {
    const out = new Map(); if (!T.by.has(M)) return out;
    const near = [...T.by.keys()].map((id) => [id, id === M ? null : basic(T, M, id)]).filter((x) => x[1]);
    const seen = new Set([M]), q = [M];
    while (q.length) { const x = q.shift(); for (const l of [T.par, T.kids, T.mates]) for (const y of l.get(x)) if (!seen.has(y.id)) { seen.add(y.id); q.push(y.id); } }
    for (const id of T.by.keys()) {
      if (id === M) { out.set(id, 'you'); continue; }
      let s = (basic(T, M, id) || {}).s || marriage(T, M, id);
      if (!s && seen.has(id)) {
        let best = Infinity;   // through one person in between: "first cousin's husband"
        for (const [r, first] of near) {
          if (r === id || first.d >= best) continue;
          let then = basic(T, r, id); if (!then) { const m = marriage(T, r, id); then = m && { s: m, d: 2.5 }; }
          if (then && first.d + then.d < best) { best = first.d + then.d; s = first.s + '\u2019s ' + then.s; }
        }
        s = s || 'related by marriage';
      }
      out.set(id, s || '');
    }
    return out;
  }
  // Would "a is a parent of b" make someone their own ancestor?
  const loops = (T, a, b) => { const s = new Set([a]), q = [a]; while (q.length) for (const p of T.par.get(q.shift())) if (!s.has(p.id)) { s.add(p.id); q.push(p.id); } return s.has(b); };

  // ---- part of a tree
  // kind: 'below', 'above', 'both', 'close' (grandparents to grandchildren, brothers and sisters) or 'side' (every relative); far: how many generations; mates: their partners too
  function part(T, who, { kind = 'below', far = Infinity, mates = true } = {}) {
    const out = new Set([who]);
    const run = (from, list, n) => { let now = [from]; for (let i = 0; i < n && now.length; i++) { const next = []; for (const x of now) for (const y of own(list.get(x))) if (!next.includes(y.id)) next.push(y.id); next.forEach((x) => out.add(x)); now = next.filter((x) => x !== from); if (i > 60) break; } };
    if (kind === 'close') { run(who, T.par, 2); run(who, T.kids, 2); siblings(T, who).forEach((x) => out.add(x)); own(T.par.get(who)).forEach((p) => out.add(p.id)); }
    if (kind === 'above' || kind === 'both') run(who, T.par, far);
    if (kind === 'below' || kind === 'both') run(who, T.kids, far);
    if (kind === 'side') { const seen = new Set(), q = [...T.anc(who).keys()]; while (q.length) { const x = q.pop(); if (seen.has(x)) continue; seen.add(x); out.add(x); own(T.kids.get(x)).forEach((c) => q.push(c.id)); } }
    if (mates) for (const x of [...out]) { T.mates.get(x).forEach((m) => out.add(m.id)); for (const c of own(T.kids.get(x))) if (out.has(c.id)) own(T.par.get(c.id)).forEach((p) => out.add(p.id)); }
    return out;
  }
  // Takes people out, and with them everyone who was connected to the anchor only through them
  function without(T, set, hide, anchor) {
    const reach = (ok) => { const s = new Set(ok(anchor) ? [anchor] : []), q = [...s]; while (q.length) { const x = q.pop(); for (const l of [T.par, T.kids, T.mates]) for (const y of l.get(x)) if (ok(y.id) && !s.has(y.id)) { s.add(y.id); q.push(y.id); } } return s; };
    const was = reach((x) => set.has(x)), now = reach((x) => set.has(x) && !hide.has(x));
    return new Set([...set].filter((x) => !hide.has(x) && (!was.has(x) || now.has(x))));
  }

  // ---- drawing: people in rows by generation, partners side by side
  const W = 150, H = 172, GAP = 16, BLOCK = 40, ROW = 84, CY = 46, R = 42;   // CY and R: the portrait inside each person's space
  const n1 = (x) => Math.round(x * 10) / 10;
  function layout(T) {
    const joined = [...T.by.keys()].filter((id) => T.par.get(id).length || T.kids.get(id).length || T.mates.get(id).length);
    const loose = [...T.by.keys()].filter((id) => !joined.includes(id));
    const order = new Map(joined.map((id, i) => [id, i])), pos = new Map(), lines = []; let left = 0, tall = 0;
    const done = new Set();
    const comps = [];
    for (const start of joined) {
      if (done.has(start)) continue;
      const gen = new Map([[start, 0]]), q = [start]; done.add(start);
      while (q.length) {
        const x = q.shift();
        for (const [l, d] of [[T.mates, 0], [T.par, -1], [T.kids, 1]]) for (const y of l.get(x)) if (!done.has(y.id)) { done.add(y.id); gen.set(y.id, gen.get(x) + d); q.push(y.id); }
      }
      comps.push(gen);
    }
    comps.sort((a, b) => b.size - a.size);
    for (const gen of comps) {
      const ids = [...gen.keys()].sort((a, b) => order.get(a) - order.get(b));
      for (let i = 0, moved = true; moved && i < ids.length + 2; i++) {   // a child is always below every parent
        moved = false;
        for (const id of ids) for (const p of T.par.get(id)) if (gen.get(id) <= gen.get(p.id)) { gen.set(id, gen.get(p.id) + 1); moved = true; }
      }
      const low = Math.min(...gen.values()); for (const id of ids) gen.set(id, gen.get(id) - low);
      // families: the same parents → their children
      const fam = new Map();
      const addFam = (ps, c, dash) => { const key = [...ps].sort().join() + dash; if (!fam.has(key)) fam.set(key, { ps, kids: [], dash }); fam.get(key).kids.push(c); };
      for (const id of ids) {
        const real = own(T.par.get(id)).map((p) => p.id); if (real.length) addFam(real, id, '');
        for (const s of T.par.get(id)) if (s.type === 'step' && !T.mates.get(s.id).some((m) => real.includes(m.id))) addFam([s.id], id, 'step');
      }
      for (const f of fam.values()) { const l = T.kids.get(f.ps[0]).map((k) => k.id); f.kids.sort((a, b) => l.indexOf(a) - l.indexOf(b)); }   // by age where that is known
      // blocks: partners and co-parents of one generation stand together
      const next = new Map(ids.map((id) => [id, new Set()]));
      const tie = (a, b) => { if (a !== b && gen.get(a) === gen.get(b)) { next.get(a).add(b); next.get(b).add(a); } };
      for (const id of ids) for (const m of T.mates.get(id)) tie(id, m.id);
      for (const f of fam.values()) for (const a of f.ps) for (const b of f.ps) tie(a, b);
      const blockOf = new Map(), blocks = [];
      for (const id of [...ids].sort((a, b) => (next.get(a).size === 1 ? 0 : 1) - (next.get(b).size === 1 ? 0 : 1) || order.get(a) - order.get(b))) {
        if (blockOf.has(id)) continue;
        const b = { ids: [], gen: gen.get(id), x: 0 }; blocks.push(b);
        const walk = (x) => { if (blockOf.has(x)) return; blockOf.set(x, b); b.ids.push(x); [...next.get(x)].sort((m, n) => next.get(m).size - next.get(n).size).forEach(walk); };
        walk(id); b.w = b.ids.length * W + (b.ids.length - 1) * GAP;
      }
      const rows = []; for (const b of blocks) (rows[b.gen] = rows[b.gen] || []).push(b);
      for (let i = 0; i < rows.length; i++) rows[i] = rows[i] || [];
      const fams = [...fam.values()];
      const kidsOf = new Map(blocks.map((b) => [b, []]));
      for (const f of fams) for (const p of new Set(f.ps.map((x) => blockOf.get(x)))) kidsOf.get(p).push(...f.kids);
      // first order: whole families together, the biggest first
      const size = (b, s = new Set()) => { if (s.has(b)) return s.size; s.add(b); for (const k of kidsOf.get(b)) size(blockOf.get(k), s); return s.size; };
      const sizes = new Map(blocks.map((b) => [b, size(b)])), put = new Set(), sorted = rows.map(() => []);
      const place = (b) => { if (put.has(b)) return; put.add(b); sorted[b.gen].push(b); for (const k of kidsOf.get(b)) place(blockOf.get(k)); };
      [...blocks].sort((a, b) => a.gen - b.gen || sizes.get(b) - sizes.get(a)).forEach(place);
      const cx = (id) => { const b = blockOf.get(id); return b.x + b.ids.indexOf(id) * (W + GAP) + W / 2; };
      const mid = (f) => f.ps.reduce((t, p) => t + cx(p), 0) / f.ps.length;
      const pack = (row) => { let x = 0; for (const b of row) { b.x = x; x += b.w + BLOCK; } };
      const upOf = new Map(ids.map((id) => [id, fams.filter((f) => f.kids.includes(id))]));
      const crossings = () => {
        let n = 0; const e = fams.flatMap((f) => f.kids.map((k) => [gen.get(k), mid(f), cx(k)]));
        for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) if (e[i][0] === e[j][0] && (e[i][1] - e[j][1]) * (e[i][2] - e[j][2]) < 0) n++;
        return n;
      };
      const mean = (l) => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
      // where each block would like to be; from: 'up' parents, 'down' children, '' both
      const wish = (b, from) => {
        const w = [];
        if (from !== 'down') b.ids.forEach((id, i) => { for (const f of upOf.get(id)) w.push(mid(f) - i * (W + GAP) - W / 2); });
        if (from !== 'up') for (const f of fams) if (blockOf.get(f.ps[0]) === b) w.push(b.x + mean(f.kids.map(cx)) - mid(f));
        return mean(w);
      };
      const settle = (row, from) => {   // nearest places to the wishes without overlapping (pool adjacent violators)
        let off = 0; const g = [];
        for (const b of row) {
          const w = wish(b, from); let c = { sum: ((w === null ? b.x : w) - off) * (w === null ? 0.05 : 1), n: w === null ? 0.05 : 1, list: [[b, off]] };
          while (g.length && g[g.length - 1].sum / g[g.length - 1].n > c.sum / c.n) { const p = g.pop(); c = { sum: p.sum + c.sum, n: p.n + c.n, list: p.list.concat(c.list) }; }
          g.push(c); off += b.w + BLOCK;
        }
        for (const c of g) for (const [b, o] of c.list) b.x = c.sum / c.n + o;
      };
      const flip = (b) => {
        const u = b.ids.map((id) => mean(upOf.get(id).map(mid))), known = u.filter((x) => x !== null);
        if (known.length > 1 && u.find((x) => x !== null) > [...u].reverse().find((x) => x !== null)) b.ids.reverse();
        else if (known.length === 1 && b.ids.length === 2 && upOf.get(b.ids[0]).length + upOf.get(b.ids[1]).length === 1) {
          const row = sorted[b.gen], i = row.indexOf(b), sib = (o) => o && o.ids.some((x) => upOf.get(x).some((f) => b.ids.some((y) => f.kids.includes(y))));
          const inner = upOf.get(b.ids[0]).length ? 0 : 1;   // stand on the side where the brothers and sisters are
          if ((sib(row[i - 1]) && !sib(row[i + 1]) && inner === 1) || (sib(row[i + 1]) && !sib(row[i - 1]) && inner === 0)) b.ids.reverse();
        }
      };
      // Older brothers and sisters stand to the left of younger ones
      const lines2 = T.groups.map((g) => g.map((s) => s.filter((id) => blockOf.has(id)))).filter((g) => g.some((s) => s.length));
      const pairsOf = lines2.flatMap((g) => g.flatMap((s, i) => g.slice(i + 1).flatMap((t) => s.flatMap((a) => t.map((b) => [a, b]))))).filter(([a, b]) => gen.get(a) === gen.get(b) && blockOf.get(a) !== blockOf.get(b));
      const wrong = () => pairsOf.filter(([a, b]) => cx(a) > cx(b)).length;
      const byAge = (r) => {   // the group keeps its places in the row, and its members trade them
        for (let i = 0; i < 6; i++) {
          let moved = false;
          for (const g of lines2) {
            const at = new Map(); g.forEach((s, n) => s.forEach((id) => { const b = blockOf.get(id); if (r.includes(b) && !at.has(b)) at.set(b, n); })); if (at.size < 2) continue;
            const spots = r.map((b, n) => at.has(b) ? n : -1).filter((n) => n >= 0), want = spots.map((n) => r[n]).sort((a, b) => at.get(a) - at.get(b));
            spots.forEach((n, j) => { if (r[n] !== want[j]) { r[n] = want[j]; moved = true; } });
          }
          if (!moved) return;
        }
      };
      const wide = blocks.filter((b) => b.ids.length > 2);   // someone with two partners: which one stands where
      const turn = () => { for (const b of wide) { const n = crossings(); b.ids.reverse(); if (crossings() >= n) b.ids.reverse(); } };
      sorted.forEach((r) => { byAge(r); pack(r); });
      const keep = () => ({ n: crossings() + wrong() * 1000, rows: sorted.map((r) => [...r]), ids: new Map(blocks.map((b) => [b, [...b.ids]])) });
      for (let i = 0; i < 3; i++) for (const r of sorted) settle(r, '');
      let best = keep();
      for (let i = 0; i < 20 && best.n; i++) {
        const down = i % 2 === 0;
        for (const r of down ? sorted : [...sorted].reverse()) {
          const w = new Map(r.map((b) => { const v = wish(b, down ? 'up' : 'down'); return [b, (v === null ? b.x : v) + b.w / 2]; }));
          r.sort((a, b) => w.get(a) - w.get(b)); byAge(r); pack(r); settle(r, down ? 'up' : 'down'); if (down) r.forEach(flip);
        }
        for (const r of sorted) settle(r, '');
        turn(); const now = keep(); if (now.n < best.n) best = now;
      }
      best.rows.forEach((r, i) => { sorted[i] = r; }); for (const [b, l] of best.ids) b.ids = l;
      sorted.forEach(pack);
      for (let i = 0; i < 40; i++) { for (const r of sorted) { if (i < 6) r.forEach(flip); settle(r, i % 3 ? '' : 'up'); } for (const r of [...sorted].reverse()) settle(r, i % 3 ? '' : 'down'); }
      for (const r of [...sorted].reverse()) settle(r, '');
      const y = rows.map((_, i) => i * (H + ROW)), shift = left - Math.min(...blocks.map((b) => b.x));
      for (const b of blocks) b.ids.forEach((id, i) => pos.set(id, { x: b.x + shift + i * (W + GAP), y: y[b.gen] }));
      const at = (id) => { const p = pos.get(id); return { x: p.x + W / 2, y: p.y }; };
      const curve = (x1, y1, x2, y2) => `M${n1(x1)} ${n1(y1)}C${n1(x1)} ${n1(y1 + (y2 - y1) * 0.6)} ${n1(x2)} ${n1(y2 - (y2 - y1) * 0.6)} ${n1(x2)} ${n1(y2)}`;
      const pairs = new Set();
      const beside = (a, b) => { const p = at(a), q = at(b); return p.y === q.y && Math.abs(p.x - q.x) < W + GAP + 1; };
      const couple = (a, b, former) => {   // a line between two people, over the heads of anyone standing between them
        const key = [a, b].sort().join(); if (pairs.has(key)) return; pairs.add(key);
        const [p, q] = [at(a), at(b)].sort((m, n) => m.x - n.x), close = beside(a, b), up = Math.min(p.y, q.y) - 34;
        lines.push({ kind: 'mate', a, b, former, at: { x: (p.x + q.x) / 2, y: close ? p.y + CY : up + 11 }, d: close ? `M${n1(p.x + R)} ${p.y + CY}H${n1(q.x - R)}` : `M${n1(p.x)} ${p.y + 4}C${n1(p.x)} ${up} ${n1(q.x)} ${up} ${n1(q.x)} ${q.y + 4}` });
      };
      for (const id of ids) for (const m of T.mates.get(id)) couple(id, m.id, m.type === 'former');
      for (const f of fams) {
        const near = f.ps.length === 2 && beside(...f.ps), low = Math.max(...f.ps.map((p) => at(p).y)), x = f.ps.reduce((t, p) => t + at(p).x, 0) / f.ps.length;
        if (near) couple(f.ps[0], f.ps[1], true);
        else if (f.ps.length > 1) for (const p of f.ps) lines.push({ kind: 'kid', from: [p], to: null, kids: f.kids, d: curve(at(p).x, at(p).y + H - 6, x, low + H + 20) });
        for (const k of f.kids) lines.push({ kind: 'kid', from: f.ps, to: k, step: !!f.dash, d: near ? `M${n1(x)} ${low + CY}V${low + H - 30}` + curve(x, low + H - 30, at(k).x, at(k).y + 4).replace(/^M[^C]*/, '') : curve(x, low + H + (f.ps.length > 1 ? 20 : -30), at(k).x, at(k).y + 4) });
      }
      left += Math.max(...blocks.map((b) => b.x + b.w)) - Math.min(...blocks.map((b) => b.x)) + 110;
      tall = Math.max(tall, y[y.length - 1] + H);
    }
    return { pos, lines, loose, w: Math.max(W, left - 110), h: tall || H };
  }

  // The shortest way from one person to another, as a list of ids ([] when nothing connects them)
  function path(T, a, b) {
    const cost = new Map([[a, 0]]), from = new Map(), open = new Set([a]);
    while (open.size) {
      let x = null; for (const o of open) if (x === null || cost.get(o) < cost.get(x)) x = o;
      open.delete(x);
      if (x === b) { const out = [b]; while (out[0] !== a) out.unshift(from.get(out[0])); return out; }
      for (const [l, c] of [[T.par, 1], [T.kids, 1], [T.mates, 1.4]]) for (const y of l.get(x)) {
        const n = cost.get(x) + c + (y.type === 'former' ? 1 : 0);
        if (!cost.has(y.id) || n < cost.get(y.id)) { cost.set(y.id, n); from.set(y.id, x); open.add(y.id); }
      }
    }
    return [];
  }

  // ---- colors: gold for the couple the tree began with, and one color for each branch that grows from them
  const GOLD = '#d8962a', COLORS = ['#178083', '#d9574c', '#7657c0', '#458a42', '#2f6fc2', '#c4457f', '#c26a1c', '#5d6b1f', '#8a4fa8', '#0f7a5a'];
  function colors(T, start) {
    const out = new Map(), side = new Map(); let n = 0;
    const spread = (id) => {
      const q = [id];
      while (q.length) {
        const x = q.shift(), c = out.get(x);
        for (const m of T.mates.get(x)) if (!out.has(m.id)) { out.set(m.id, c); q.push(m.id); }
        for (const k of T.kids.get(x)) if (!out.has(k.id)) { out.set(k.id, c === GOLD ? COLORS[n++ % COLORS.length] : c); q.push(k.id); }
        if (!q.length) for (const y of [...out.keys()]) for (const p of T.par.get(y)) if (!out.has(p.id)) {
          // above the first couple, his side and her side get a color each
          if (out.get(y) === GOLD && !side.has(y)) side.set(y, COLORS[n++ % COLORS.length]);
          out.set(p.id, side.get(y) || out.get(y)); q.push(p.id);
        }
      }
    };
    for (const id of [start, ...T.by.keys()]) if (T.by.has(id) && !out.has(id)) { out.set(id, id === start ? GOLD : COLORS[n++ % COLORS.length]); spread(id); }
    return out;
  }

  // ---- the picture
  const esc = (s) => String(s).replace(/[\u0000-\u001f]/g, ' ').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const years = (p) => p.passed && (p.born || p.died) ? (p.born || '?').replace('~', 'c. ') + ' \u2013 ' + (p.died || '?').replace('~', 'c. ') : '';
  function wrap(s, max, rows) {
    const out = ['']; for (const w of s.split(/\s+/)) { const l = out[out.length - 1]; if (!l) out[out.length - 1] = w; else if ((l + ' ' + w).length <= max) out[out.length - 1] = l + ' ' + w; else out.push(w); }
    if (out.length > rows) { out.length = rows; out[rows - 1] += '\u2026'; }
    return out.map((l) => l.length > max + 1 ? l.slice(0, max) + '\u2026' : l);
  }
  const HEART = 'M0 7C-8 1-9-3-9-5-9-8-7-10-4.5-10-2.5-10-1-9 0-7 1-9 2.5-10 4.5-10 7-10 9-8 9-5 9-3 8 1 0 7Z';
  // o: { labels: Map, photo: (person) → address or data, badge: (id) → number, title, me, start: the first person, clip: a prefix so two pictures on one page don't mix, live: true on the screen }
  function svg(T, L, o = {}) {
    const PAD = 40, top = o.title ? 120 : PAD, w = L.w + PAD * 2, h = L.h + top + PAD, c = o.clip || 'c', col = colors(T, o.start || T.by.keys().next().value);
    const ids = [...L.pos.keys()], line = (l) => `<path class="${l.kind}" d="${l.d}" pathLength="1" fill="none" stroke-linecap="round"`;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="system-ui,-apple-system,Segoe UI,Arial,sans-serif" text-anchor="middle">`;
    if (!o.live) s += `<rect width="${w}" height="${h}" fill="#fff"/>`;
    if (o.title) s += `<text x="${w / 2}" y="66" font-family="Georgia,serif" font-weight="600" font-size="${Math.min(44, w / (o.title.length * 0.6))}" fill="#21363a">${esc(o.title)}</text>`;
    s += `<g transform="translate(${PAD} ${top})">`;
    L.lines.forEach((l, i) => {
      const color = l.kind === 'mate' ? GOLD : col.get(l.to || l.kids[0]), solo = l.former || l.step;
      // a dashed line can't also be "drawn" by the growing animation, so it only fades in
      s += line(l).replace(' pathLength="1"', solo ? '' : ' pathLength="1"').replace('class="' + l.kind, `data-line="${i}" class="${l.kind}${solo ? ' dash' : ''}`) + ` stroke="${color}" stroke-width="${l.kind === 'mate' ? 5 : 4}" ${solo ? 'stroke-dasharray="3 10"' : ''} stroke-opacity="${l.kind === 'mate' ? 1 : 0.75}"/>`;
    });
    L.lines.forEach((l, i) => {
      if (l.kind === 'mate' && !l.former) s += `<g class="heart" data-heart="${i}" transform="translate(${n1(l.at.x)} ${n1(l.at.y)})"><circle r="15" fill="#fff"/><path d="${HEART}" fill="#d9574c" transform="translate(0 1.5)"/></g>`;
    });
    const low = Math.min(...ids.map((id) => L.pos.get(id).y), 0);
    ids.forEach((id, n) => {
      const at = L.pos.get(id), p = T.by.get(id), photo = o.photo && o.photo(p), rows = wrap(p.name, 17, 2), who = o.labels && o.labels.get(id), me = o.me === id, color = col.get(id), mem = o.badge ? o.badge(id) : 0;
      s += `<g data-id="${esc(id)}" transform="translate(${n1(at.x)} ${n1(at.y)})"><g class="pop" style="--g:${Math.round((at.y - low) / (H + ROW))}">`;
      s += `<rect x="4" y="0" width="${W - 8}" height="${H}" fill="#fff" fill-opacity="0"/>`;   // so the whole space can be tapped
      if (me) s += `<circle class="pulse" cx="75" cy="${CY}" r="${R + 5}" fill="none" stroke="${GOLD}" stroke-width="4"/>`;
      s += `<circle cx="75" cy="${CY}" r="${R}" fill="${color}"/>`;
      s += photo ? `<circle cx="75" cy="${CY}" r="${R - 4}" fill="#fff"/><clipPath id="${c}${n}"><circle cx="75" cy="${CY}" r="${R - 6}"/></clipPath><image href="${esc(photo)}" x="${75 - R + 6}" y="${CY - R + 6}" width="${R * 2 - 12}" height="${R * 2 - 12}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${c}${n})"/>`
        : `<circle cx="75" cy="${CY}" r="${R - 5}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2"/><text x="75" y="${CY + 10}" font-size="28" font-weight="700" fill="#fff">${esc(p.name.split(/\s+/).filter(Boolean).map((x) => [...x][0]).filter((_, i, a) => !i || i === a.length - 1).join('').toUpperCase())}</text>`;
      if (mem) s += `<g class="mem" transform="translate(107 14)"><circle r="15" fill="#fff"/><path d="M-9-7h18v12H1l-5 5V5h-5z" fill="${color}"/></g>`;
      if (o.live && p.seen) s += `<g class="lock" transform="translate(107 72)"><circle r="14" fill="#fff"/><path d="M-6-1h12v8h-12zM-3.500-1v-3.500a3.500 3.500 0 0 1 7 0V-1" fill="none" stroke="#566a6d" stroke-width="2.200" stroke-linejoin="round"/></g>`;   // not everyone sees them
      if (p.passed) s += `<g class="candle" transform="translate(43 72)"><circle r="14" fill="#fff"/><path d="M-3.5 0h7v9h-7z" fill="#e9dcc0"/><path d="M0-10c3.5 3.6 4 5.200 3 7.100a3.400 3.400 0 0 1-6 0c-1-1.900-.5-3.500 3-7.100z" fill="#e58a1f"/></g>`;   // a candle for those who have passed away
      s += `<g paint-order="stroke" stroke="${o.live ? '#f1f6f5' : '#fff'}" stroke-width="5" stroke-linejoin="round">`;
      rows.forEach((t, i) => { s += `<text x="75" y="${108 + i * 18}" font-size="16" font-weight="700" fill="#21363a">${esc(t)}</text>`; });
      let y = 108 + rows.length * 18;
      if (years(p)) { s += `<text x="75" y="${y}" font-size="13" fill="#566a6d">${esc(years(p))}</text>`; y += 17; }
      if (who) for (const t of wrap(who === 'you' ? 'You' : who, 22, y > 150 ? 1 : 2)) { s += `<text x="75" y="${y}" font-size="14" font-weight="600" fill="${color === GOLD ? '#93610f' : color}">${esc(t)}</text>`; y += 16; }
      s += '</g></g></g>';
    });
    if (o.plus) for (const id of ids) {   // "+ Parents" above everyone whose parents aren't on the tree
      const kind = o.plus(id), at = L.pos.get(id); if (!kind) continue;
      if (kind === 'kept') { s += `<g class="kept" transform="translate(${n1(at.x + W / 2)} ${n1(at.y - 34)})"><path d="M0 17V36" stroke="#7d9694" stroke-width="3" stroke-dasharray="2 6" stroke-linecap="round"/><rect x="-72" y="-17" width="144" height="34" rx="17" fill="#eef3f2"/><text y="5" font-size="14" fill="#566a6d">More, kept private</text></g>`; continue; }
      s += `<g class="plus ${kind}" data-plus="${esc(id)}" transform="translate(${n1(at.x + W / 2)} ${n1(at.y - 34)})"><path d="M0 19V36" stroke="#7d9694" stroke-width="3" stroke-dasharray="2 6" stroke-linecap="round"/><rect x="-54" y="-19" width="108" height="38" rx="19" fill="#fff" stroke="#1d5257" stroke-width="2" stroke-dasharray="6 5"/><text y="6" font-size="16" font-weight="700" fill="#1d5257">+ Parents</text></g>`;
    }
    return s + '</g></svg>';
  }

  // ---- GEDCOM 5.5.1, the file Ancestry, MyHeritage and the others import
  function gedcom(T, title) {
    const out = [], clean = (s) => String(s || '').replace(/[\r\n@]+/g, ' ').trim(), no = new Map([...T.by.keys()].map((id, i) => [id, '@I' + (i + 1) + '@'])), fam = new Map();
    const get = (ids) => { const key = [...ids].sort().join(); if (!fam.has(key)) fam.set(key, { ids: [...ids], kids: [], no: '@F' + (fam.size + 1) + '@' }); return fam.get(key); };
    for (const id of T.by.keys()) for (const m of T.mates.get(id)) Object.assign(get([id, m.id]), { type: m.type });
    for (const id of T.by.keys()) for (const t of ['birth', 'adopted', 'step']) {
      const ps = T.par.get(id).filter((p) => p.type === t).map((p) => p.id);
      for (let i = 0; i < ps.length; i += 2) {
        if (t === 'step' && T.mates.get(ps[i]).some((m) => own(T.par.get(id)).some((p) => p.id === m.id))) { i--; continue; }   // clear from the marriage
        get(ps.slice(i, i + 2)).kids.push({ id, t });
      }
    }
    for (const f of fam.values()) if (f.ids.length) { const l = T.kids.get(f.ids[0]).map((x) => x.id); f.kids.sort((a, b) => l.indexOf(a.id) - l.indexOf(b.id)); }
    out.push('0 HEAD', '1 SOUR MemoryBook', '1 GEDC', '2 VERS 5.5.1', '2 FORM LINEAGE-LINKED', '1 CHAR UTF-8', '1 SUBM @S1@', '0 @S1@ SUBM', '1 NAME ' + (clean(title) || 'Family'));
    for (const [id, p] of T.by) {
      const parts = clean(p.name).replace(/\//g, ' ').split(/\s+/), last = parts.length > 1 ? parts.pop() : '', maiden = clean(p.maiden).replace(/\//g, ' ');
      out.push(`0 ${no.get(id)} INDI`, `1 NAME ${parts.join(' ')} /${maiden || last}/`);
      if (p.nick) out.push('2 NICK ' + clean(p.nick));
      if (maiden && last) out.push(`1 NAME ${parts.join(' ')} /${last}/`, '2 TYPE married');
      out.push('1 SEX ' + (p.sex === 'f' ? 'F' : p.sex === 'm' ? 'M' : 'U'));
      if (p.passed) { if (p.born) out.push('1 BIRT', '2 DATE ' + clean(p.born).replace('~', 'ABT ')); if (p.died) out.push('1 DEAT', '2 DATE ' + clean(p.died).replace('~', 'ABT ')); else out.push('1 DEAT Y'); }
      if (!p.born && p.bday) out.push('1 BIRT', '2 DATE (' + p.bday.replace(/^(..)-(..)$/, (_, m, d) => +d + ' ' + 'JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC'.substr(m * 3 - 3, 3)) + ')');
      if (p.yahrzeit) out.push('1 NOTE Yahrzeit: ' + clean(p.yahrzeit).replace(/^(.+) (\d+)$/, '$2 $1'));
      if (p.note) out.push('1 NOTE ' + clean(p.note));
      for (const f of fam.values()) { if (f.ids.includes(id)) out.push('1 FAMS ' + f.no); for (const k of f.kids) if (k.id === id) { out.push('1 FAMC ' + f.no); if (k.t === 'step') out.push('2 NOTE Step-parent'); else out.push('2 PEDI ' + k.t); } }
    }
    for (const f of fam.values()) {
      const ps = f.ids.map((id) => T.by.get(id)); if (ps.length > 1 ? (ps[0].sex === 'f' && ps[1].sex !== 'f') || (ps[1].sex === 'm' && ps[0].sex !== 'm') : false) ps.reverse();
      out.push(`0 ${f.no} FAM`);
      ps.forEach((p, i) => out.push((ps.length === 1 ? p.sex === 'f' ? '1 WIFE ' : '1 HUSB ' : i ? '1 WIFE ' : '1 HUSB ') + no.get(p.id)));
      if (f.type === 'married') out.push('1 MARR Y'); if (f.type === 'former') out.push('1 DIV Y');
      for (const k of f.kids) out.push('1 CHIL ' + no.get(k.id));
    }
    return out.concat('0 TRLR', '').join('\r\n');
  }
  return { index, part, without, own, siblings, labels, loops, path, layout, svg, gedcom, years, W, H, CY };
})();
if (typeof module !== 'undefined') module.exports = FamilyTree;
