'use strict';
// 📅 The family calendar, filling in many dates, and adding many people at once. Uses treeui.js, tree.js and dates.js.
const D = FamilyDates;
const today = () => { const t = new Date(); return D.dayNo(t.getFullYear(), t.getMonth() + 1, t.getDate()); };
const say = (n, o) => new Date(n * D.DAY).toLocaleDateString(undefined, { timeZone: 'UTC', ...o });
const ICON = {
  birthday: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7zM4 17c2 0 2-1.500 4-1.500s2 1.500 4 1.500 2-1.500 4-1.500 2 1.500 4 1.500M12 12V8M12 5.500V5M2.500 21h19"/></svg>',
  anniversary: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="14" r="5.500"/><circle cx="15" cy="14" r="5.500"/><path d="M7 5.500 9 8l2-2.500L9 4z"/></svg>',
  memory: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20C6 15.500 3.500 12.500 3.500 9A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8.500 2c0 3.500-2.500 6.500-8.500 11z"/></svg>',
  yahrzeit: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 12h8v9H8zM12 3c2.600 2.700 2.900 4 2.200 5.300a2.600 2.600 0 0 1-4.400 0C9.100 7 9.400 5.700 12 3z"/></svg>',
};
function datesOf(id) {   // for the person's card
  const p = per(id), out = [], h = D.readHeb(p.yahrzeit), t = today();
  if (p.bday) out.push(['birthday', 'Birthday: ' + D.sayDay(p.bday)]);
  for (const l of data.links) if (l.kind === 'partner' && l.type !== 'former' && l.day && (l.a === id || l.b === id)) out.push(['anniversary', 'Anniversary with ' + per(l.a === id ? l.b : l.a).name + ': ' + D.sayDay(l.day)]);
  if (h) { const [n] = D.between([{ heb: h, title: '' }], t, t + 400); out.push(['yahrzeit', 'Yahrzeit: ' + D.sayHeb(p.yahrzeit) + (n ? ' (next: ' + say(n.n, { month: 'long', day: 'numeric', year: 'numeric' }) + ')' : '')]); }
  else if (p.passed) out.push(['yahrzeit', 'Has passed away']);
  return out;
}

// ---- small pieces for forms
function pickTwo(months, value, label, max) {   // a month and a day; get() is '' when empty and null when only half is filled in
  const node = el('div', 'day'), m = el('select'), d = el('select');
  m.setAttribute('aria-label', label + ', month'); d.setAttribute('aria-label', label + ', day');
  m.put(new Option('Month', ''), ...months.map(([v, t]) => new Option(t, v)));
  const fill = () => { const was = d.value, n = m.value ? max(m.value) : 31; d.refill(new Option('Day', ''), ...Array.from({ length: n }, (_, i) => new Option(i + 1, i + 1))); d.value = +was <= n ? was : ''; };
  const set = (mm, dd) => { m.value = mm; fill(); d.value = dd; };
  set(...value); m.onchange = fill; node.put(m, d);
  return { node, set, get: () => !m.value && !d.value ? '' : m.value && d.value ? [m.value, d.value] : null };
}
function dayPick(value, label) {
  const f = pickTwo(D.MONTHS.map((t, i) => [D.two(i + 1), t]), value ? [value.slice(0, 2), +value.slice(3)] : ['', ''], label, (m) => D.DAYS[m - 1]);
  return { node: f.node, get: () => { const v = f.get(); return v ? v[0] + '-' + D.two(v[1]) : v; } };
}
function hebPick(value) {
  const h = D.readHeb(value), f = pickTwo(D.HEB.map(([t]) => [t, t]), h ? [h.month, h.day] : ['', ''], 'Yahrzeit', (m) => D.HEB.find((x) => x[0] === m)[1]);
  const node = el('div'), more = el('details', 'conv'), i = el('input'), dark = el('label', 'check'), c = el('input'), out = el('p', 'soft');
  i.type = 'date'; i.max = '2200-12-31'; i.setAttribute('aria-label', 'Regular date of passing'); c.type = 'checkbox'; dark.put(c, ' It was after sunset');
  more.put(el('summary', '', 'Only know the regular date?'), i, dark, out); node.put(f.node, more);
  out.textContent = 'We’ll work out the Hebrew date. The year is only used for that and isn’t saved.';
  i.onchange = c.onchange = () => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(i.value); if (!m || +m[1] < 1700) return; const x = D.toHeb(D.dayNo(+m[1], +m[2], +m[3]) + (c.checked ? 1 : 0)); f.set(x.month, x.day); f.node.dispatchEvent(new Event('change', { bubbles: true })); out.textContent = 'That was ' + x.day + ' ' + x.month + '. The year isn’t saved.'; };
  return { node, get: () => { const v = f.get(); return v ? v.join(' ') : v; } };
}
function growing(box, hint = 'Name') {   // name boxes: a new one appears when the last is used. Each keeps its id, so trying again never adds someone twice
  const add = () => { const i = el('input'); i.type = 'text'; i.maxLength = 60; i.autocomplete = 'off'; i.placeholder = hint; i.setAttribute('aria-label', hint); i.dataset.id = uuid(); i.addEventListener('input', () => { if (i === box.lastElementChild && i.value.trim()) add(); }); box.put(i); };
  box.refill(); add();
  return () => [...box.children].filter((i) => i.value.trim()).map((i) => ({ id: i.dataset.id, name: i.value.trim() }));
}
async function sameNames(names) {   // full names that are on the tree already
  const have = new Set(data.people.map((p) => plain(p.name))), twice = names.filter((n) => /\s/.test(n) && have.has(plain(n)));
  return !twice.length || ask('Already on the tree', twice.join(', ') + (twice.length > 1 ? ' are' : ' is') + ' already on the tree. Add someone else with the same name?', 'Add anyway');
}
// Closing a form with something typed in it asks first
function guarded(dlg, x, count) {
  $(x).onclick = async () => { if (busy || (count() && !await ask('Leave without saving?', 'What you filled in here won’t be kept.', 'Leave'))) return; $(dlg).close(); };
  $(dlg).addEventListener('cancel', (e) => { if (e.target !== $(dlg)) return; e.preventDefault(); $(x).click(); });
}

// ---- adding a whole row
let boxes = new Map();   // what is typed stays when another row is picked
const rowsOf = () => { const m = new Map(); for (const [id, p] of L.pos) m.set(p.y, [...(m.get(p.y) || []), [p.x, id]]); return [...m].sort((a, b) => a[0] - b[0]).map(([, l]) => l.sort((a, b) => a[0] - b[0]).map((x) => x[1])); };
function families(row) {   // couples, and people on their own
  const out = new Map(), put = (...ids) => out.set([...ids].sort().join(), ids);
  for (const id of row) {
    const ps = new Set(T.mates.get(id).filter((m) => m.type !== 'former').map((m) => m.id)); for (const c of F.own(T.kids.get(id))) for (const p of F.own(T.par.get(c.id))) if (p.id !== id) ps.add(p.id);
    if (ps.size) ps.forEach((p) => { if (!out.has([id, p].sort().join())) put(id, p); }); else put(id);
  }
  return [...out.values()];
}
function openMany() {
  boxes = new Map(); const rows = rowsOf(), at = rows.findIndex((r) => r.includes(meId() || first));
  $('mRow').refill(...rows.map((r, i) => new Option(r.slice(0, 3).map((id) => per(id).name.split(' ')[0]).join(', ') + (r.length > 3 ? ' and ' + (r.length - 3) + ' more' : ''), i))); $('mRow').value = Math.max(0, at);
  $('mLast').value = ''; $('mErr').textContent = ''; drawMany(); closePerson(); stopTour(); $('many').showModal(); $('many').scrollTop = 0;
}
function drawMany() {
  const what = $('mWhat').value, row = rowsOf()[$('mRow').value];
  const units = what === 'child' ? families(row) : row.filter((id) => !T.mates.get(id).some((m) => m.type !== 'former')).map((id) => [id]);
  $('mList').refill(...units.map((ids) => {
    const key = what + ids.join(); if (boxes.has(key)) return boxes.get(key).node;
    const node = el('div', 'unit'), names = el('div', 'names'), kids = what === 'child' ? F.own(T.kids.get(ids[0])).filter((c) => ids.length < 2 || T.par.get(c.id).some((p) => p.id === ids[1])).map((c) => per(c.id).name) : [];
    node.put(el('h3', '', ids.map((x) => per(x).name).join(' and '))); if (kids.length) node.put(el('p', 'soft', 'Already here: ' + kids.join(', '))); node.put(names);
    boxes.set(key, { what, ids, node, get: what === 'child' ? growing(names, 'Child’s name') : one(names) }); return node;
  }));
  if (!units.length) $('mList').put(el('p', '', 'Everyone in this row already has someone.'));
  countMany();
}
function one(box) { const get = growing(box, 'Husband, wife or partner’s name'); box.firstChild.addEventListener('input', () => { while (box.children.length > 1) box.lastChild.remove(); }); return get; }
const typed = () => [...boxes.values()].flatMap((b) => b.get());
function countMany() { const n = typed().length; $('mSave').disabled = !n; $('mSave').textContent = !n ? 'Add' : n === 1 ? 'Add 1 person' : 'Add ' + n + ' people'; }
$('tMany').onclick = openMany; $('mWhat').onchange = $('mRow').onchange = drawMany; $('mList').addEventListener('input', countMany);
guarded('many', 'mX', () => typed().length);
$('many').querySelector('form').onsubmit = async (ev) => {
  ev.preventDefault(); if (busy || !typed().length) return;
  const last = $('mLast').value.trim(), jobs = [...boxes.values()].flatMap((b) => b.get().map((x) => {
    const name = (b.what === 'child' && last && !/\s/.test(x.name) ? x.name + ' ' + last : x.name).slice(0, 60);
    return { p: { id: x.id, name }, links: b.ids.map((id) => b.what === 'child' ? { id: uuid(), kind: 'parent', type: 'birth', a: id, b: x.id } : { id: uuid(), kind: 'partner', type: 'married', a: id, b: x.id }) };
  }));
  if (!await sameNames(jobs.map((j) => j.p.name))) return;
  let side = 0; busy = true; $('mErr').textContent = ''; $('mSave').disabled = true; $('mSave').textContent = 'Saving…';
  try {
    needToken(); for (let i = 0; i < jobs.length; i += 50) { const now = jobs.slice(i, i + 50); side += (await call({ action: 'tree_add', people: now.map((j) => j.p), links: now.flatMap((j) => j.links) })).side || 0; }
    $('many').close(); await load(true); fitTree(); toast(jobs.length === 1 ? jobs[0].p.name + ' is on the tree.' : jobs.length + ' people are on the tree.' + (side ? ' Only their side of the family can see ' + (side === jobs.length ? 'them.' : side + ' of them.') : ''));
  } catch (e) { $('mErr').textContent = e.message + ' Your names are still here. Tap Add to try again.'; }
  busy = false; countMany();
};

// ---- filling in many dates
let slots = [];   // { kind, id, who, was, get, node }
function openDays() {
  const order = [...new Set([...tourStops(), ...data.people.map((p) => p.id)])]; slots = [];
  const mine = calSet(); if (mine) order.splice(0, order.length, ...order.filter((id) => mine.has(id)));   // the same people the calendar shows
  const slot = (kind, id, who, label, was, f) => { const node = el('div', 'slot'), t = el('div'); t.innerHTML = ICON[kind]; t.put(el('span', '', ' ' + label)); node.put(t, f.node); slots.push({ kind, id, who, was, get: f.get, node }); return node; };
  const seenLinks = new Set();
  $('dList').refill(...order.map((id) => {
    const p = per(id), box = el('div', 'unit'); box.put(el('h3', '', p.name));
    if (hint(id)) box.put(el('p', 'soft', hint(id)));
    box.put(slot('birthday', id, [id], 'Birthday', p.bday, dayPick(p.bday, p.name + '’s birthday')));
    if (p.passed) box.put(slot('yahrzeit', id, [id], 'Yahrzeit', p.yahrzeit, hebPick(p.yahrzeit)));
    for (const l of data.links) if (l.kind === 'partner' && l.type !== 'former' && (l.a === id || l.b === id) && !seenLinks.has(l.id)) { seenLinks.add(l.id); const o = per(l.a === id ? l.b : l.a).name; box.put(slot('anniversary', l.id, [l.a, l.b], 'Anniversary with ' + o, l.day, dayPick(l.day, 'Anniversary with ' + o))); }
    box.dataset.name = plain([p.name, p.nick, p.maiden].join(' ')); return box;
  }));
  $('dQ').value = ''; $('dErr').textContent = ''; sift(); countDays(); $('days').showModal(); $('days').scrollTop = 0;
}
const dirty = (s) => s.get() !== s.was;
function sift() {
  const q = plain($('dQ').value.trim()), miss = $('dMiss').checked;
  for (const s of slots) s.node.hidden = miss && !!s.was && !dirty(s);
  for (const b of $('dList').children) b.hidden = !b.dataset.name.includes(q) || ![...b.querySelectorAll('.slot')].some((s) => !s.hidden);
}
function countDays() { const n = slots.filter(dirty).length; $('dSave').disabled = !n; $('dSave').textContent = !n ? 'Save' : n === 1 ? 'Save 1 date' : 'Save ' + n + ' dates'; }
$('dQ').oninput = $('dMiss').onchange = sift; $('dList').addEventListener('change', countDays);
guarded('days', 'dX', () => slots.some(dirty));
$('days').querySelector('form').onsubmit = async (ev) => {
  ev.preventDefault(); const l = slots.filter(dirty); if (busy || !l.length) return;
  const half = l.find((s) => s.get() === null);
  if (half) { $('dQ').value = ''; sift(); $('dErr').textContent = 'A date for ' + half.who.map((x) => per(x).name).join(' and ') + ' needs both a month and a day.'; half.node.scrollIntoView({ block: 'center' }); return; }
  busy = true; $('dErr').textContent = ''; $('dSave').disabled = true; $('dSave').textContent = 'Saving…';
  try {
    needToken();
    const of = (kind) => l.filter((s) => s.kind === kind), people = [...of('birthday').map((s) => ({ id: s.id, bday: s.get() })), ...of('yahrzeit').map((s) => ({ id: s.id, yahrzeit: s.get() }))], links = of('anniversary').map((s) => ({ id: s.id, day: s.get() })), all = [...people.map((x) => ['people', x]), ...links.map((x) => ['links', x])];
    for (let i = 0; i < all.length; i += 200) { const now = all.slice(i, i + 200), pickOf = (t) => now.filter((x) => x[0] === t).map((x) => x[1]); await call({ action: 'dates_save', people: pickOf('people'), links: pickOf('links') }); }
    $('days').close(); await load(true); drawCal(); toast(l.length === 1 ? 'The date is saved.' : l.length + ' dates are saved.');
  } catch (e) { $('dErr').textContent = e.message + ' Your dates are still here. Tap Save to try again.'; }
  busy = false; countDays();
};

// ---- the calendar
let calOf = 'mine', kinds = new Set(['memory']);   // whose branch, and which kinds are hidden
const NAMES = { birthday: 'Birthdays', anniversary: 'Anniversaries', yahrzeit: 'Yahrzeits', memory: 'In memory' };
const calMine = () => calOf === 'mine' && !!meId(), calSet = () => calMine() ? mySet() : calOf && calOf !== 'mine' ? D.branch(data.links, calOf) : null;
function drawCal() {
  if (calOf && calOf !== 'mine' && !T.by.has(calOf)) calOf = 'mine';
  const mine = calMine(), just = calSet();
  const all = D.dates(data.people, data.links, just), t = today(), list = D.between(all.filter((e) => !kinds.has(e.kind)), t, t + 364);
  const living = data.people.filter((p) => !p.passed && p.name !== 'Private' && (!just || just.has(p.id))), have = living.filter((p) => p.bday).length;
  $('cSub').textContent = living.length ? have + ' of ' + living.length + ' birthdays filled in' : ''; $('cBar').firstChild.style.width = (living.length ? have / living.length * 100 : 0) + '%'; $('cBar').hidden = !living.length;
  $('cAdd').hidden = !canTree(); $('cGet').hidden = !data.book.cal || !D.dates(data.people, data.links).length;
  const my = el('button', 'pill who' + (mine ? ' on' : ''), 'My family'); my.type = 'button'; my.onclick = async () => { if (!meId() && !await chooseMe()) return; calOf = 'mine'; drawCal(); };
  const whose = el('button', 'pill who' + (mine ? '' : ' on'), mine ? 'Someone else’s' : calOf && calOf !== 'mine' ? per(calOf).name + '’s family' : 'Everyone'); whose.type = 'button';
  whose.onclick = async () => { const id = await choose('Whose family?', data.people.filter((p) => T.kids.get(p.id).length || T.mates.get(p.id).length).map((p) => p.id), 'Everyone'); if (id === undefined) return; calOf = id; drawCal(); };
  $('cPick').refill(my, whose, ...Object.keys(NAMES).filter((n) => all.some((e) => e.kind === n)).map((n) => { const b = el('button', 'pill ' + n); b.type = 'button'; b.innerHTML = ICON[n]; b.put(' ' + NAMES[n]); b.setAttribute('aria-pressed', !kinds.has(n)); b.onclick = () => { kinds.has(n) ? kinds.delete(n) : kinds.add(n); drawCal(); }; return b; }));
  let month = ''; const out = [];
  for (const e of list) {
    const m = say(e.n, { month: 'long', year: 'numeric' }); if (m !== month) { month = m; out.push(el('h3', 'month', m)); }
    const b = el('button', 'date ' + e.kind), tile = el('span', 'tile'), txt = el('span'), far = e.n - t; b.type = 'button';
    tile.put(el('b', '', say(e.n, { day: 'numeric' })), el('small', '', say(e.n, { weekday: 'short' }))); txt.put(el('strong', '', e.title), el('small', '', [far === 0 ? 'Today' : far === 1 ? 'Tomorrow' : far < 31 ? 'In ' + far + ' days' : '', e.note].filter(Boolean).join('. ')));
    const ic = el('span', 'mark'); ic.innerHTML = ICON[e.kind]; if (far === 0) b.classList.add('now'); b.put(tile, txt, ic); b.onclick = () => { $('cal').close(); openTree(); showPerson(e.ids[0]); }; out.push(b);
  }
  if (!list.length) out.push(el('p', 'empty', all.length ? 'Nothing to show with these choices.' : just ? 'No dates in this family yet.' : canTree() ? 'No dates yet. Add the first birthday, anniversary or yahrzeit.' : 'No dates yet.'));
  $('cList').refill(...out);
}
$('tCal').onclick = () => { closePerson(); stopTour(); drawCal(); $('cal').showModal(); $('cal').scrollTop = 0; };
$('cX').onclick = () => $('cal').close(); $('cAdd').onclick = openDays; $('gX').onclick = () => $('get').close();
$('cGet').onclick = () => {
  const mine = calMine(), who = mine || calOf === 'mine' ? '' : calOf, v = myView(), mem = !kinds.has('memory'), u = API + '?cal=' + (data.me ? data.me.cal : data.book.cal) + (mine ? data.me && data.me.person ? '&mine=1' : '&me=' + meId() + '&far=' + v.far + (v.add.length ? '&add=' + v.add.join() : '') + (v.hide.length ? '&hide=' + v.hide.join() : '') : who ? '&of=' + who : '') + (mem ? '&mem=1' : ''), web = u.replace('https:', 'webcal:'), name = mine ? 'My family' : who ? per(who).name + '’s family' : data.book.title;
  $('gWho').textContent = (mine ? 'Dates for your family.' : who ? 'Dates for ' + name + '.' : 'Dates for everyone on the tree.') + ' To change whose dates, close this and pick at the top.';
  $('gApple').href = web; $('gGoogle').href = 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(web); $('gOut').href = 'https://outlook.live.com/calendar/0/addfromweb?url=' + encodeURIComponent(u) + '&name=' + encodeURIComponent('Family dates');
  $('gFile').onclick = () => { give(new Blob([D.ics('Family dates: ' + name, D.dates(data.people, data.links, calSet()).filter((e) => mem || e.kind !== 'memory'), today())], { type: 'text/calendar' }), 'family-dates.ics'); toast('The file is in your downloads. Open it to add the dates.'); };
  $('gCopy').onclick = async () => { try { await navigator.clipboard.writeText(u); toast('Copied.'); } catch { await ask('The calendar’s address', u, 'Done'); } };
  $('get').showModal();
};
