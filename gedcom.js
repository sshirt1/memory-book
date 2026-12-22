'use strict';
// 📥 Reads a family tree file (GEDCOM, from Ancestry and others) and works out who is already on the tree. No page and no network.
// Nothing on the tree is ever replaced: an import only adds people and connections and fills in what is empty.
globalThis.FamilyImport = (() => {
  const D = globalThis.FamilyDates || require('./dates.js');
  const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}\- ]/gu, '').trim();
  const words = (s) => plain(s).split(/\s+/).filter(Boolean);

  function records(text) {
    const out = []; let stack = [];
    for (const line of text.replace(/^\ufeff/, '').split(/\r\n|\n|\r/)) {
      const m = /^\s*(\d+)\s+(?:(@[^@]+@)\s+)?([A-Za-z0-9_]+)(?: (.*))?$/.exec(line); if (!m) continue;
      const n = { tag: m[3].toUpperCase(), value: m[4] || '', id: m[2] || '', kids: [] }, level = +m[1];
      if (!level) { out.push(n); stack = [n]; } else if (stack[level - 1]) { stack[level - 1].kids.push(n); stack = [...stack.slice(0, level), n]; }
    }
    return out;
  }
  const all = (n, tag) => n.kids.filter((x) => x.tag === tag), one = (n, tag) => { const x = all(n, tag)[0]; return x ? x.value.trim() : ''; };
  const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function date(s) {   // { y, about, md, full }: only plain dates, "Abt. 1900" and the like
    s = String(s || '').trim(); const out = { y: '', md: '', full: null };
    if (/^(@#D(?!GREGORIAN)|from|bet|to\b|bef|aft)/i.test(s)) return out;
    const about = /^(abt|about|est|cal|circa|ca?)\b\.?/i.test(s); s = s.replace(/^@#DGREGORIAN@\s*/i, '').replace(/^(abt|about|est|cal|circa|ca?|int)\b\.?\s*/i, '');
    const m = /^(?:(?:(\d{1,2})\s+)?([A-Za-z]{3,9})\.?\s+)?(\d{4})\b/.exec(s); if (!m) return out;
    out.y = (about ? '~' : '') + m[3]; const mo = m[2] ? MON.indexOf(m[2].slice(0, 3).toLowerCase()) + 1 : 0;
    if (mo && m[1] && !about) { const md = D.two(mo) + '-' + D.two(+m[1]); if (D.okDay(md)) { out.md = md; out.full = D.dayNo(+m[3], mo, +m[1]); } }
    return out;
  }
  const last = (s) => { const w = words(s); return w.length > 1 ? w[w.length - 1] : ''; };

  // → { people: [{ id, name, first, surname, other, sex, passed, born, died, bday, dead }], links }
  function read(text, year = new Date().getFullYear()) {
    const recs = records(text); if (!recs.length || recs[0].tag !== 'HEAD') throw new Error('not_gedcom');
    const people = new Map(), links = [];
    for (const r of recs) if (r.tag === 'INDI' && r.id) {
      const names = all(r, 'NAME').map((n) => { const m = /^([^/]*)(?:\/([^/]*)\/)?(.*)$/.exec(n.value), sur = (m[2] || '').trim(); return { name: [m[1], sur, m[3]].join(' ').replace(/\s+/g, ' ').trim(), first: m[1].trim(), sur, nick: one(n, 'NICK') }; });
      const n = names[0] || { name: '', first: '', sur: '' }, deaths = all(r, 'DEAT'), births = all(r, 'BIRT').map((b) => date(one(b, 'DATE')));
      const b = births.find((x) => x.md) || births.find((x) => x.y) || date(''), dead = deaths.map((x) => date(one(x, 'DATE'))), d = dead.find((x) => x.full !== null) || dead.find((x) => x.y) || date('');
      people.set(r.id, { id: r.id, name: (n.name || 'Unknown').slice(0, 60), first: n.first, surname: n.sur, surnames: [...new Set(names.map((x) => plain(x.sur)).filter(Boolean))], firsts: names.map((x) => x.first), nick: (names.find((x) => x.nick) || { nick: '' }).nick.slice(0, 40),
        sex: one(r, 'SEX') === 'F' ? 'f' : one(r, 'SEX') === 'M' ? 'm' : '', passed: deaths.length > 0 || all(r, 'BURI').length > 0, born: b.y, bday: b.md, died: d.y, dead: d.full });
    }
    for (const f of recs) if (f.tag === 'FAM') {
      const ps = [...new Set([...all(f, 'HUSB'), ...all(f, 'WIFE')].map((x) => x.value.trim()))].filter((x) => people.has(x));
      const marr = all(f, 'MARR').map((m) => date(one(m, 'DATE'))).find((x) => x.md);
      if (ps.length === 2) links.push({ kind: 'partner', type: all(f, 'DIV').length ? 'former' : 'married', a: ps[0], b: ps[1], day: marr ? marr.md : '' });
      for (const c of all(f, 'CHIL')) {
        const id = c.value.trim(); if (!people.has(id)) continue;
        const pedi = all(recs.find((r) => r.id === id), 'FAMC').filter((x) => x.value.trim() === f.id).map((x) => one(x, 'PEDI'))[0] || '';
        ps.forEach((p) => { const rel = (one(c, p === one(f, 'HUSB') ? '_FREL' : '_MREL') || pedi).toLowerCase(); if (p !== id && !links.some((l) => l.kind === 'parent' && l.a === p && l.b === id)) links.push({ kind: 'parent', type: /adopt/.test(rel) ? 'adopted' : /step/.test(rel) ? 'step' : 'birth', a: p, b: id }); });
      }
    }
    // Files often leave out that someone from long ago has died: work out the latest year they can have been born
    const latest = new Map([...people.values()].map((p) => [p.id, p.born ? +p.born.replace('~', '') : Infinity]));
    for (let again = true, i = 0; again && i < 60; i++) { again = false; for (const l of links) if (l.kind === 'parent' && latest.get(l.b) - 15 < latest.get(l.a)) { latest.set(l.a, latest.get(l.b) - 15); again = true; } }
    for (const p of people.values()) { if (latest.get(p.id) <= year - 105) p.passed = true; if (!p.passed) p.born = p.died = ''; }   // no years for the living
    return { people: [...people.values()], links };
  }

  // ---- who is already on the tree?
  const NICK = [['susan', 'susie', 'sue', 'suzanne'], ['joseph', 'joe', 'joey', 'yosef'], ['steven', 'stephen', 'steve'], ['sandra', 'sandy', 'alexander'], ['laurie', 'lori', 'laura', 'lauren'], ['michael', 'mike', 'mickey'], ['jonathan', 'jon', 'john', 'jack'], ['robert', 'bob', 'rob', 'bobby'], ['william', 'bill', 'will', 'billy'],
    ['elizabeth', 'betty', 'liz', 'beth', 'betsy'], ['james', 'jim', 'jimmy', 'jamie'], ['margaret', 'peggy', 'maggie', 'meg'], ['richard', 'dick', 'rick', 'rich'], ['katherine', 'catherine', 'kathy', 'kate', 'cathy'], ['daniel', 'dan', 'danny'], ['samuel', 'sam', 'shmuel'], ['anthony', 'tony'], ['edward', 'ed', 'ted'], ['theodore', 'ted'], ['rebecca', 'becky', 'rivka'],
    ['deborah', 'debbie', 'debra'], ['patricia', 'pat', 'patty'], ['barbara', 'barb'], ['gerald', 'jerry', 'jerome'], ['martin', 'marty'], ['thomas', 'tom'], ['charles', 'charlie', 'chuck'], ['benjamin', 'ben', 'binyomin'], ['jacob', 'jake', 'yaakov'], ['david', 'dave', 'dovid'], ['abraham', 'abe', 'avraham'], ['nathan', 'nate'], ['hannah', 'chana', 'anna', 'annie'], ['sarah', 'sally', 'sara']];
  const sameFirst = (a, b) => { const x = words(a)[0], y = words(b)[0]; if (!x || !y) return 0; return x === y ? 2 : (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x))) || NICK.some((g) => g.includes(x) && g.includes(y)) ? 1 : 0; };
  const near = (links) => { const m = new Map(), put = (a, k, b) => m.set(a, [...(m.get(a) || []), [k, b]]); for (const l of links) { if (l.kind === 'partner') { put(l.a, 'mate', l.b); put(l.b, 'mate', l.a); } else { put(l.a, 'kid', l.b); put(l.b, 'par', l.a); } } return m; };
  function match(file, people, links) {   // → Map: file id → { id, sure }
    const nf = near(file.links), ns = near(links), out = new Map(), taken = new Set(), F = new Map(file.people.map((p) => [p.id, p]));
    const surs = (p) => new Set([...p.surnames, ...(nf.get(p.id) || []).filter(([k]) => k === 'mate' || k === 'par').flatMap(([, x]) => F.get(x).surnames)]);
    const tied = (f, s) => (nf.get(f) || []).filter(([k, x]) => out.has(x) && (ns.get(s) || []).some(([q, y]) => q === k && y === out.get(x).id)).length;
    const score = (f, s) => {
      if (f.sex && s.sex && f.sex !== s.sex) return null;
      const first = Math.max(plain(f.name) === plain(s.name) ? 2 : 0, ...f.firsts.map((x) => sameFirst(x, s.name)), sameFirst(f.nick, s.name), sameFirst(f.first, s.nick)), mine = [last(s.name), ...last(s.name).split('-'), plain(s.maiden)].filter(Boolean), of = surs(f), sur = mine.some((x) => f.surnames.includes(x)) ? 2 : mine.some((x) => of.has(x)) ? 1 : 0, t = tied(f.id, s.id);
      if (first && (sur || t)) return { n: first + sur + t * 2, sure: t > 0 || (first === 2 && sur === 2) };
      return sur === 2 && t >= 2 ? { n: 1 + t, sure: false } : null;   // another first name, but the same family all around
    };
    for (;;) {
      let best = null;
      for (const f of file.people) { if (out.has(f.id) || !nf.has(f.id)) continue; for (const s of people) { if (taken.has(s.id)) continue; const r = score(f, s); if (r && (!best || r.n > best.r.n)) best = { f, s, r }; } }
      if (!best || best.r.n < 3) return out;
      out.set(best.f.id, { id: best.s.id, sure: best.r.sure }); taken.add(best.s.id);
    }
  }

  // same: Map file id → tree id or null (leave out); the rest are new. heb: ids whose yahrzeit is worked out. ids: Map file id → new id
  function plan(file, people, links, same, ids, heb = new Set()) {
    const by = new Map(people.map((p) => [p.id, p])), to = (id) => same.has(id) ? same.get(id) : ids.get(id), hebOf = (p) => { if (p.dead === null || !heb.has(p.id)) return ''; const h = D.toHeb(p.dead); return h.month + ' ' + h.day; };
    const out = { people: [], fill: [], links: [], days: [], clash: [] };
    for (const p of file.people) {
      const id = to(p.id); if (!id) continue; const s = by.get(id);
      if (!s) { out.people.push({ id, name: p.name, maiden: '', nick: p.nick, sex: p.sex, passed: p.passed, born: p.born, died: p.died, note: '', bday: p.bday, yahrzeit: hebOf(p) }); continue; }
      const now = last(s.name), f = {}, put = (k, v) => { if (v && !s[k]) f[k] = v; };
      put('sex', p.sex); put('bday', p.bday);
      // a last name at birth, unless the tree only has their first names
      if (p.surname && now && plain(s.name) !== plain(p.first) && !now.split('-').includes(plain(p.surname)) && plain(p.surname) !== now) put('maiden', p.surname.slice(0, 40));
      if (p.passed && !s.passed) f.passed = true;
      if (p.passed) { put('born', p.born); put('died', p.died); put('yahrzeit', hebOf(p)); if (p.first && !p.firsts.some((x) => sameFirst(x, s.name)) && !plain(s.note + s.nick).includes(words(p.first)[0])) put('note', ('Also known as ' + p.name + '.').slice(0, 200)); }
      if (Object.keys(f).length) out.fill.push({ id, ...f });
    }
    const own = new Map(); for (const l of links) if (l.kind === 'parent' && l.type !== 'step') own.set(l.b, [...(own.get(l.b) || []), l.a]);
    for (const l of file.links) {
      const a = to(l.a), b = to(l.b); if (!a || !b || a === b) continue;
      const old = links.find((x) => x.kind === l.kind && ((x.a === a && x.b === b) || (l.kind === 'partner' && x.a === b && x.b === a)));
      if (old) { if (l.kind === 'partner' && l.day && !old.day && old.type !== 'former') out.days.push({ id: old.id, day: l.day }); continue; }
      if (l.kind === 'parent' && l.type !== 'step' && by.has(b)) { const have = own.get(b) || []; if (have.length >= 2) { out.clash.push([a, b]); continue; } own.set(b, [...have, a]); }
      out.links.push({ kind: l.kind, type: l.type, a, b, ...(l.kind === 'partner' && { day: l.type === 'former' ? '' : l.day }) });
    }
    return out;
  }
  const loose = (file) => { const n = near(file.links); return file.people.filter((p) => !n.has(p.id)); };
  return { read, match, plan, loose, date };
})();
if (typeof module !== 'undefined') module.exports = globalThis.FamilyImport;
