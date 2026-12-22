'use strict';
// 🌿 Showing (and saving, printing or sharing) just part of the tree, and putting brothers and sisters in order. Uses treeui.js.
// part: null for the whole tree, or { who, kind, far, mates, hide: Set }. It only changes what this screen shows, never the tree itself.
let part = null, S = null;
const KINDS = { close: ['Close family', 'Parents, grandparents, brothers and sisters, children and grandchildren'], below: ['Everyone who comes from them', 'Children, grandchildren and on down'], above: ['Their ancestors', 'Parents, grandparents and on up'], both: ['Ancestors and descendants', 'Straight up and straight down'], side: ['All their relatives', 'Aunts, uncles and cousins too'] };
const partTitle = (p) => { if (!p.who) return 'Family tree'; const n = per(p.who).name; return { close: n + '’s close family', below: n + ' and descendants', above: n + '’s ancestors', both: n + '’s ancestors and descendants', side: n + '’s relatives' }[p.kind]; };
function partIds(p) {
  const all = p.who ? F.part(T, p.who, p) : new Set(T.by.keys()); if (!p.hide.size) return all;
  const start = data.people[0].id, tries = [p.who, start, ...T.mates.get(start).map((m) => m.id), ...all].filter((x) => x && all.has(x) && !p.hide.has(x));
  return tries.length ? F.without(T, all, p.hide, tries[0]) : new Set();
}
function shownTree() {   // what the screen, the picture, the printout and the file are made of
  if (part && part.who && !T.by.has(part.who)) part = null;
  if (part) { part.hide = new Set([...part.hide].filter((x) => T.by.has(x))); if (!part.who && !part.hide.size) part = null; }
  if (!part) return S = T;
  const ids = partIds(part); if (ids.size < 2) { part = null; return S = T; }
  return S = F.index(data.people.filter((p) => ids.has(p.id)), data.links.filter((l) => ids.has(l.a) && ids.has(l.b)));
}
function drawPartBar() {
  $('partBar').hidden = !part; $('tPart').hidden = data.people.length < 5; if (!part) return;
  $('paWhat').textContent = part.who ? partTitle(part) : 'Some people left out'; $('paN').textContent = S.by.size + ' of ' + data.people.length + ' people'; $('paSave').hidden = $('tExport').hidden;
}
function setPart(p) { part = p; wantFit = true; closePerson(); drawTree(); }
const wholeTree = () => setPart(null);

// ---- choosing the part
let draft = null;
function openPart(who) {
  draft = part ? { ...part, hide: new Set(part.hide) } : { who: null, kind: 'below', far: Infinity, mates: true, hide: new Set() };
  if (who) { draft.who = who; draft.hide.delete(who); } else if (!draft.who && !draft.hide.size) draft.who = meId() || first;
  $('paKinds').replaceChildren(...Object.entries(KINDS).map(([v, [t, s]]) => { const l = el('label', 'check'), c = el('input'), d = el('span', '', t); c.type = 'radio'; c.name = 'paKind'; c.value = v; c.checked = draft.kind === v; c.onchange = () => { draft.kind = v; drawPart(); }; d.append(el('small', '', s)); l.append(c, d); return l; }));
  $('paFar').value = draft.far === Infinity ? '' : String(draft.far); $('paMates').checked = draft.mates; drawPart(); $('part').showModal(); $('part').scrollTop = 0;
}
function drawPart() {
  const n = partIds(draft).size; $('paWho').textContent = draft.who ? per(draft.who).name : 'Everyone'; $('paHow').hidden = !draft.who; $('paFarBox').hidden = !['below', 'above', 'both'].includes(draft.kind);
  $('paOut').hidden = !draft.hide.size; $('paOutList').replaceChildren(...[...draft.hide].map((id) => { const b = el('button', 'chip', per(id).name); b.type = 'button'; b.append(el('small', '', 'Tap to put back')); b.onclick = () => { draft.hide.delete(id); drawPart(); }; return b; }));
  const few = n < 2; $('paGo').disabled = few; $('paGo').textContent = few ? 'Show' : 'Show ' + n + ' people'; $('paFew').textContent = few ? 'Nobody else is there. Please choose another part.' : '';
}
$('tPart').onclick = $('paEdit').onclick = $('ePart').onclick = () => { $('export').close(); openPart(); };
$('paWho').onclick = async () => { const id = await choose('Whose family?', data.people.map((p) => p.id), 'Everyone'); if (id === undefined) return; draft.who = id || null; if (id) draft.hide.delete(id); drawPart(); };
$('paFar').onchange = () => { draft.far = +$('paFar').value || Infinity; drawPart(); }; $('paMates').onchange = () => { draft.mates = $('paMates').checked; drawPart(); };
$('part').querySelector('form').onsubmit = (ev) => { ev.preventDefault(); if ($('paGo').disabled) return; $('part').close(); setPart(draft); };
$('paX').onclick = () => $('part').close(); $('paAll').onclick = $('eAll').onclick = () => { $('export').close(); wholeTree(); }; $('paSave').onclick = () => $('tExport').click();
function leaveOut(id) {
  const next = part ? { ...part, hide: new Set([...part.hide, id]) } : { who: null, kind: 'below', far: Infinity, mates: true, hide: new Set([id]) }, was = S.by.size, now = partIds(next).size;
  if (part && part.who === id) { toast('This part of the tree is about ' + per(id).name + '. Tap Change to pick someone else.'); return; }
  if (now < 2) { toast('Nobody would be left to show.'); return; }
  const name = per(id).name; setPart(next); const n = was - now - 1; toast(name + (n > 0 ? ' and ' + n + (n === 1 ? ' person' : ' people') + ' connected through them are' : ' is') + ' left out of your view only.');
}
$('paShare').onclick = async () => {   // whoever opens it still needs the family link or password for photos and dates
  const s = (id) => id ? id.slice(0, 8) : '', u = link('&see=' + [part.kind, part.far === Infinity ? 0 : part.far, part.mates ? 1 : 0, s(part.who), ...[...part.hide].map(s)].join('.'));
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: partTitle(part), url: u }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(u); toast('Link copied. It opens the tree at this part.'); } catch { await ask('Link to this part', u, 'Done'); }
};
function openSeen(text) {
  const [kind, far, mates, who, ...hide] = text.split('.'), find = (s) => /^[0-9a-f]{8}$/.test(s || '') ? (data.people.find((p) => p.id.startsWith(s)) || {}).id : undefined, w = find(who);
  openTree(); if (!KINDS[kind] || who && !w) { toast('That part of the tree isn’t there anymore, so here is the whole tree.'); return; }
  setPart({ who: w || null, kind, far: +far || Infinity, mates: mates !== '0', hide: new Set(hide.map(find).filter((x) => x && x !== w)) });
}

// ---- brothers and sisters: oldest on the left
let line = null;   // the ids, oldest first
function openOrder(ids, title) {
  const full = F.layout(T).pos; line = [...ids].sort((a, b) => full.get(a).x - full.get(b).x); line.was = line.join(); $('oH').textContent = title; $('oErr').textContent = ''; drawOrder(); $('person').close(); $('order').showModal(); $('order').scrollTop = 0;
}
function drawOrder(focus) {
  const move = (i, d) => { [line[i], line[i + d]] = [line[i + d], line[i]]; drawOrder([line[i + d], d]); };
  $('oList').replaceChildren(...line.map((id, i) => {
    const r = el('div', 'orow'), arrow = (d, t, off) => { const b = el('button', '', d < 0 ? '↑' : '↓'); b.type = 'button'; b.disabled = off; b.setAttribute('aria-label', 'Move ' + per(id).name + ' ' + t); b.onclick = () => move(i, d); if (focus && focus[0] === id && focus[1] === d) setTimeout(() => (off ? r.querySelector('button:not(:disabled)') : b).focus()); return b; };
    const t = el('strong', '', per(id).name); if (i === 0 || i === line.length - 1) t.append(el('small', '', i ? 'Youngest' : 'Oldest')); r.append(el('span', '', i + 1), t, arrow(-1, 'up', !i), arrow(1, 'down', i === line.length - 1)); return r;
  }));
}
$('oFlip').onclick = () => { const was = line.was; line = [...line].reverse(); line.was = was; drawOrder(); };
$('oX').onclick = async () => { if (busy || line.join() !== line.was && !await ask('Leave without saving?', 'The new order won’t be kept.', 'Leave')) return; $('order').close(); };
$('order').addEventListener('cancel', (e) => { if (e.target !== $('order')) return; e.preventDefault(); $('oX').click(); });
$('order').querySelector('form').onsubmit = async (ev) => {
  ev.preventDefault(); if (busy) return; busy = true; $('oSave').disabled = true; $('oErr').textContent = '';
  try { needToken(); await call({ action: 'order_save', ids: [...line] }); $('order').close(); await load(true); toast('Saved. Oldest is on the left.'); showPerson(line[0]); } catch (e) { $('oErr').textContent = e.message; }
  busy = false; $('oSave').disabled = false;
};
