'use strict';
// 🌳 The family tree screen. Uses the page's own helpers (call, ask, toast, el, $, data...) and tree.js.
const F = FamilyTree;
let T = null, L = null, zoom = 1, addTo = null, picked = null, pPhoto = null, wantFit = true;
const per = (id) => T.by.get(id);
const meId = () => { const id = store.get(k + '.me'); return T && T.by.has(id) ? id : null; };
const canTree = () => data.admin || (data.book.open && data.book.treeOpen);
const byName = (a, b) => a.name.localeCompare(b.name);
let labelsNow = new Map();
const known = (id) => { const s = labelsNow.get(id); return s && s !== 'you' ? 'your ' + s : s || ''; };
// "Linda Rich, child of Sonny Rich": tells two people with the same name apart
function hint(id) {
  const ps = T.par.get(id), ms = T.mates.get(id), ks = T.kids.get(id), n = (x) => per(x.id).name;
  return ps.length ? 'child of ' + ps.slice(0, 2).map(n).join(' and ') : ms.length ? 'with ' + n(ms[0]) : ks.length ? 'parent of ' + n(ks[0]) : 'not connected yet';
}

window.onTree = () => {   // after every load
  T = F.index(data.people, data.links); labelsNow = meId() ? F.labels(T, meId()) : new Map();
  const n = data.people.length;
  $('treeBtn').hidden = !n && !canTree();
  $('fixes').hidden = !(data.fixes && data.fixes.length);
  if (data.fixes) $('fixList').replaceChildren(...data.fixes.map((f) => {
    const li = el('div', 'fix'), p = per(f.person), r = el('div', 'row'), go = el('button', '', 'Open ' + (p ? p.name : 'person')), ok = el('button', '', 'Done');
    li.append(el('strong', '', (p ? p.name : '') + (f.who ? ' (from ' + f.who + ')' : '')), el('p', '', f.body));
    go.onclick = () => { openTree(); showPerson(f.person); };
    ok.onclick = async () => { ok.disabled = true; try { await call({ action: 'fix_done', id: f.id }); } catch (e) { toast(e.message); } load(true); };
    r.append(go, ok); li.append(r); return li;
  }));
  const sel = $('whoAmI'), was = sel.value;
  sel.replaceChildren(new Option('Not on the tree, or skip', ''), ...[...data.people].sort(byName).map((p) => new Option(p.name + ' (' + hint(p.id) + ')', p.id)));
  sel.value = T.by.has(was) ? was : '';
  $('whoBox').hidden = !n;
  if (!$('tree').hidden) drawTree();
};

function drawTree() {
  L = F.layout(T);
  const me = meId(), can = canTree();
  $('treePic').innerHTML = L.pos.size ? F.svg(T, L, { labels: labelsNow, me, photo: (p) => p.photo, clip: 's' }) : '';
  $('treePic').hidden = !L.pos.size;
  for (const g of $('treePic').querySelectorAll('[data-id]')) {
    const p = per(g.dataset.id); g.setAttribute('role', 'button'); g.setAttribute('tabindex', '0'); g.setAttribute('aria-label', p.name + (known(p.id) ? ', ' + known(p.id) : ''));
  }
  $('tAdd').hidden = !can; $('tExport').hidden = !data.people.length;
  $('tMe').textContent = me ? 'You: ' + per(me).name : 'Which one is me?';
  $('tHint').textContent = !data.people.length ? 'Nobody is on the tree yet.' : (can ? 'Tap a person to see their family or add a relative.' : 'Tap a person to see their family.');
  $('looseBox').hidden = !L.loose.length;
  $('loose').replaceChildren(...L.loose.map((id) => chip(id, per(id).note)));
  if (wantFit && L.pos.size) { wantFit = false; fitTree(); }
  setZoom(zoom);
}
function chip(id, sub) {
  const b = el('button', 'chip', per(id).name); b.type = 'button'; if (sub) b.append(el('small', '', sub));
  b.onclick = () => showPerson(id); return b;
}
const full = () => ({ w: L.w + 60, h: L.h + 60 });
function setZoom(z, keep) {
  const box = $('treePic'), s = box.querySelector('svg'); if (!s) return;
  const old = zoom; zoom = Math.min(1.6, Math.max(0.12, z));
  const cx = box.scrollLeft + box.clientWidth / 2, cy = box.scrollTop + box.clientHeight / 2;
  s.setAttribute('width', full().w * zoom); s.setAttribute('height', full().h * zoom);
  if (keep) { box.scrollLeft = cx * zoom / old - box.clientWidth / 2; box.scrollTop = cy * zoom / old - box.clientHeight / 2; }
}
function fitTree() {
  const box = $('treePic'), all = Math.min(box.clientWidth / full().w, box.clientHeight / full().h);
  setZoom(Math.min(1, Math.max(all, innerWidth < 700 ? 0.7 : 0.6)));   // never so small that names can't be read
  centerOn(meId() || [...L.pos.keys()][0]);
}
function centerOn(id) {
  const p = L.pos.get(id), box = $('treePic'); if (!p) return;
  box.scrollLeft = (p.x + 30 + F.W / 2) * zoom - box.clientWidth / 2; box.scrollTop = (p.y + 30 + F.H / 2) * zoom - box.clientHeight / 2;
}
$('zIn').onclick = () => setZoom(zoom * 1.3, true); $('zOut').onclick = () => setZoom(zoom / 1.3, true);
$('zAll').onclick = () => { const b = $('treePic'); setZoom(Math.min(1, b.clientWidth / full().w, b.clientHeight / full().h)); };
const tapped = (e) => { const g = e.target.closest && e.target.closest('[data-id]'); if (g) showPerson(g.dataset.id); };
$('treePic').addEventListener('click', tapped);
$('treePic').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapped(e); } });
let pinch = null;   // two fingers zoom the tree, not the page
$('treePic').addEventListener('touchstart', (e) => { if (e.touches.length === 2) pinch = { d: span(e), z: zoom }; }, { passive: true });
$('treePic').addEventListener('touchmove', (e) => { if (pinch && e.touches.length === 2) { e.preventDefault(); setZoom(pinch.z * span(e) / pinch.d, true); } }, { passive: false });
$('treePic').addEventListener('touchend', () => { pinch = null; });
const span = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) || 1;

function openTree() {
  if (!$('tree').hidden) return;
  document.querySelector('main').hidden = true; $('tree').hidden = false; wantFit = true; history.pushState({ tree: 1 }, '', location.href); drawTree();
}
function closeTree() { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); $('tree').hidden = true; document.querySelector('main').hidden = false; scrollTo(0, 0); }
$('treeBtn').onclick = openTree; $('tBack').onclick = () => history.back();
window.addEventListener('popstate', () => { if (!$('tree').hidden) closeTree(); });

// ---- choosing a person from a list you can search
function choose(title, ids, none) {
  $('chT').textContent = title; $('chQ').value = '';
  return new Promise((ok) => {
    let out;
    const show = () => {
      const q = plain($('chQ').value.trim()), l = ids.map(per).filter((p) => plain([p.name, p.nick, p.maiden].join(' ')).includes(q)).sort(byName);
      $('chList').replaceChildren(...l.slice(0, 60).map((p) => { const b = el('button', 'chip', p.name); b.type = 'button'; b.append(el('small', '', hint(p.id))); b.onclick = () => { out = p.id; $('choose').close(); }; return b; }));
      if (!l.length) $('chList').append(el('p', '', 'Nobody found with that name.'));
    };
    $('chQ').oninput = show; show(); $('chNone').hidden = !none; $('chNone').textContent = none || '';
    $('chNone').onclick = () => { out = ''; $('choose').close(); }; $('chX').onclick = () => $('choose').close();
    $('choose').onclose = () => ok(out); $('choose').showModal();
  });
}
$('tFind').onclick = async () => { const id = await choose('Find someone', data.people.map((p) => p.id)); if (id) { centerOn(id); showPerson(id); } };
$('tMe').onclick = async () => {
  const id = await choose('Which one is you?', data.people.map((p) => p.id), 'None of these');
  if (id === undefined) return;
  store.set(k + '.me', id || null); window.onTree(); if (id) { centerOn(id); toast('Now everyone shows how they\'re related to you.'); }
};

// ---- one person
function showPerson(id) {
  const p = per(id); if (!p) return;
  const box = $('pBody'), can = canTree(), edit = can && (p.mine || data.admin); box.replaceChildren();
  if (p.photo) { const im = el('img', 'face'); im.src = p.photo; im.alt = p.name; box.append(im); }
  const h = el('h2', '', p.name); h.id = 'pH'; box.append(h);
  const facts = [p.nick && '\u201c' + p.nick + '\u201d', p.maiden && 'born ' + p.maiden, F.years(p)].filter(Boolean).join(' · ');
  if (facts) box.append(el('p', 'soft', facts));
  if (known(id)) box.append(el('p', 'rel', known(id) === 'you' ? 'This is you' : known(id)[0].toUpperCase() + known(id).slice(1)));
  if (p.note) box.append(el('p', '', p.note));
  const T1 = { adopted: 'adopted', step: 'step', former: 'former' };
  const part = (name, list) => { if (!list.length) return; box.append(el('h3', '', name)); const r = el('div', 'chips'); r.append(...list.map((x) => chip(x.id, [T1[x.type], known(x.id)].filter(Boolean).join(', ')))); box.append(r); };
  part('Parents', T.par.get(id)); part('Married or partners', T.mates.get(id)); part('Brothers and sisters', F.siblings(T, id).map((x) => ({ id: x }))); part('Children', T.kids.get(id));
  const mem = data.entries.filter((e) => e.person === id && !e.waiting);
  if (mem.length) { box.append(el('h3', '', 'Memories they wrote')); for (const e of mem) box.append(el('p', 'mem', e.body || (e.audio ? 'A voice recording' : 'Photos'))); }
  const row = (...bs) => { const r = el('div', 'row'); r.append(...bs.filter(Boolean)); if (r.children.length) box.append(r); };
  const btn = (t, f, c) => { const b = el('button', c || '', t); b.type = 'button'; b.onclick = f; return b; };
  if (can) {
    box.append(el('h3', '', 'Add their…'));
    row(btn('Child', () => openAdd('child', id)), btn('Husband, wife or partner', () => openAdd('partner', id)), btn('Parent', () => openAdd('parent', id)), btn('Brother or sister', () => openAdd('sibling', id)));
  }
  box.append(el('h3', '', 'More'));
  row(meId() !== id && btn('This is me', () => { store.set(k + '.me', id); $('person').close(); window.onTree(); toast('Now everyone shows how they\'re related to you.'); }),
    edit && btn('Edit', () => openEditPerson(id)),
    data.book.open && !edit && btn('Suggest a correction', () => openFix(id)),
    can && data.links.some((l) => (l.a === id || l.b === id) && (l.mine || data.admin)) && btn('Fix a connection', () => openWires(id)),
    data.admin && data.people.length > 1 && btn('Same person as…', () => merge(id)),
    edit && btn('Remove', () => removePerson(id), 'bad'));
  const dlg = $('person'); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
}
$('pX').onclick = () => $('person').close();
async function removePerson(id) {
  const n = data.links.filter((l) => l.a === id || l.b === id).length;
  if (!await ask('Remove ' + per(id).name + '?', n ? 'Their family stays on the tree, but anyone connected only through them will come apart from it.' : 'They will be taken off the tree.', 'Remove')) return;
  try { await call({ action: 'person_delete', id }); $('person').close(); toast('Removed.'); } catch (e) { toast(e.message); }
  load(true);
}
async function merge(gone) {
  const keep = await choose('Who is ' + per(gone).name + ' the same as?', data.people.map((p) => p.id).filter((x) => x !== gone)); if (!keep) return;
  if (!await ask('Join these two?', per(gone).name + ' (' + hint(gone) + ') and ' + per(keep).name + ' (' + hint(keep) + ') will become one person, called ' + per(keep).name + '. This can\'t be undone.', 'Join them')) return;
  try { await call({ action: 'tree_merge', keep, gone }); $('person').close(); toast('Joined.'); await load(true); showPerson(keep); } catch (e) { toast(e.message); }
}
function openWires(id) {
  const draw = () => {
    const l = data.links.filter((x) => (x.a === id || x.b === id) && (x.mine || data.admin));
    $('wList').replaceChildren(...l.map((x) => {
      const o = per(x.a === id ? x.b : x.a), d = el('div', 'fix'), b = el('button', 'bad', 'Disconnect'); b.type = 'button';
      const how = x.kind === 'partner' ? { married: 'married to', partner: 'partner of', former: 'former partner of' }[x.type] : (x.type === 'birth' ? '' : x.type === 'step' ? 'step-' : 'adoptive ') + (x.a === id ? 'parent of' : 'child of');
      b.onclick = async () => { b.disabled = true; try { await call({ action: 'link_delete', id: x.id }); await load(true); if (!T.by.has(id)) return $('wires').close(); draw(); } catch (e) { toast(e.message); b.disabled = false; } };
      d.append(el('p', '', per(id).name + ' is ' + (how === 'adoptive child of' ? 'adopted child of' : how) + ' ' + o.name + '.'), b); return d;
    }));
    if (!l.length) $('wList').append(el('p', '', 'Nothing left to change here.'));
  };
  draw(); $('person').close(); $('wires').showModal();
}
$('wX').onclick = () => { $('wires').close(); };
let fixFor = null;
function openFix(id) { fixFor = id; $('fT').textContent = 'What should change about ' + per(id).name + '?'; $('fBody').value = ''; $('fErr').textContent = ''; $('fix').showModal(); }
$('fX').onclick = () => $('fix').close();
$('fSend').onclick = async () => {
  if (!$('fBody').value.trim()) { $('fErr').textContent = 'Please write what should change.'; return; }
  $('fSend').disabled = true;
  try { await call({ action: 'fix', id: fixFor, body: $('fBody').value, who: store.get(k + '.name') || (meId() ? per(meId()).name : '') }); $('fix').close(); toast('Thank you. It was sent to the person who runs this book.'); } catch (e) { $('fErr').textContent = e.message; }
  $('fSend').disabled = false;
};

// ---- adding and editing
const sexOf = () => (document.querySelector('input[name=sex]:checked') || {}).value || '';
function resetForm(p) {
  $('nName').value = p ? p.name : ''; $('nNick').value = p ? p.nick : ''; $('nMaiden').value = p ? p.maiden : ''; $('nNote').value = p ? p.note : '';
  $('nPassed').checked = !!(p && p.passed); $('nBorn').value = p ? p.born : ''; $('nDied').value = p ? p.died : ''; $('nYears').hidden = !$('nPassed').checked;
  document.querySelectorAll('input[name=sex]').forEach((r) => { r.checked = r.value === (p ? p.sex : ''); });
  pPhoto = null; picked = null; drawFace(p && p.photo); $('nErr').textContent = ''; $('nSame').hidden = $('nPicked').hidden = true; $('nNew').hidden = false; $('nHow').replaceChildren();
  $('nMore').open = !!p; $('nSave').disabled = false; $('nSave').textContent = 'Save';
}
$('nPassed').onchange = () => { $('nYears').hidden = !$('nPassed').checked; };
function drawFace(u) { $('nFace').hidden = !u; if (u) $('nFace').src = u; $('nPhotoDel').hidden = !u; }
$('nPhoto').onclick = () => $('nFile').click();
$('nFile').onchange = async () => { const f = $('nFile').files[0]; $('nFile').value = ''; if (!f) return; try { const b = await shrink(f, 700); pPhoto = { blob: b }; drawFace(URL.createObjectURL(b)); $('nErr').textContent = ''; } catch { $('nErr').textContent = 'Couldn\'t open that photo. Try a screenshot of it instead.'; } };
$('nPhotoDel').onclick = () => { pPhoto = { gone: true }; drawFace(null); };
const factsNow = () => ({ name: $('nName').value.trim(), nick: $('nNick').value, maiden: $('nMaiden').value, note: $('nNote').value, sex: sexOf(), passed: $('nPassed').checked, born: $('nBorn').value.trim(), died: $('nDied').value.trim() });

function field(label, node) { const d = el('div'); const l = el('label', '', label); node.id = 'h' + $('nHow').children.length; l.htmlFor = node.id; d.append(l, node); $('nHow').append(d); return node; }
function select(label, opts) { const s = el('select'); opts.forEach(([v, t]) => s.append(new Option(t, v))); return field(label, s); }
function tick(label, on) { const l = el('label', 'check'), c = el('input'); c.type = 'checkbox'; c.checked = on; l.append(c, document.createTextNode(' ' + label)); $('nHow').append(l); return c; }
let how = null;
function openAdd(rel, id) {
  addTo = { rel, id, edit: null, pid: uuid(), qid: uuid() }; resetForm(null); how = {};
  const x = id && per(id), first = x && x.name;
  $('nH').textContent = { child: `Add ${first}’s child`, partner: `Add ${first}’s husband, wife or partner`, parent: `Add ${first}’s parent`, sibling: `Add ${first}’s brother or sister`, loose: 'Add someone' }[rel];
  $('nNoteBox').hidden = rel !== 'loose';
  if (rel === 'child') {
    const ms = T.mates.get(id), others = new Set(ms.map((m) => m.id)); for (const c of F.own(T.kids.get(id))) for (const p of F.own(T.par.get(c.id))) if (p.id !== id) others.add(p.id);
    if (others.size) { how.other = select('Their other parent', [...[...others].map((o) => [o, per(o).name]), ['', 'Someone else, or not sure']]); const now = ms.find((m) => m.type !== 'former'); how.other.value = now ? now.id : others.size === 1 ? [...others][0] : ''; }
    how.type = select('They are ' + first + '’s…', [['birth', 'Child'], ['adopted', 'Adopted child'], ['step', 'Stepchild']]);
  }
  if (rel === 'parent') {
    const ps = F.own(T.par.get(id));
    how.type = select('They are ' + first + '’s…', [['birth', 'Parent'], ['adopted', 'Adoptive parent'], ['step', 'Step-parent']]); if (ps.length > 1) how.type.value = 'step';
    if (ps.length) how.with = select('Married to, or partner of', [...ps.map((p) => [p.id, per(p.id).name]), ['', 'Nobody listed here']]); if (ps.length > 1) how.with.value = '';
  }
  if (rel === 'partner') {
    how.type = select('They are…', [['married', 'Married'], ['partner', 'Partners'], ['former', 'Not together anymore']]);
    how.kids = F.own(T.kids.get(id)).filter((c) => F.own(T.par.get(c.id)).length === 1).map((c) => [c.id, tick('Also a parent of ' + per(c.id).name, true)]);
  }
  if (rel === 'sibling') {
    const ps = F.own(T.par.get(id));
    if (ps.length) { how.shared = ps.map((p) => [p.id, tick('Also a child of ' + per(p.id).name, true)]); } else { how.parent = el('input'); how.parent.type = 'text'; how.parent.maxLength = 60; field('A parent they share (leave empty if you’re not sure)', how.parent); }
  }
  $('person').close(); $('nDlg').showModal(); $('nDlg').scrollTop = 0; $('nName').focus();
}
$('tAdd').onclick = async () => {
  if (!data.people.length) return openAdd('loose', null);
  const id = await choose('Who are they related to?', data.people.map((p) => p.id), 'I’m not sure how they connect');
  if (id === '') openAdd('loose', null); else if (id) showPerson(id);
};
function openEditPerson(id) {
  const p = per(id); addTo = { rel: 'edit', id, edit: p }; resetForm(p); how = {}; $('nH').textContent = 'Edit ' + p.name; $('nNoteBox').hidden = !p.note && !(L && L.loose.includes(id)); $('person').close(); $('nDlg').showModal(); $('nDlg').scrollTop = 0;
}
// Is this name already on the tree? Then offer to connect that person rather than add a second one.
$('nName').oninput = () => {
  if (addTo.edit) return;
  const w = plain($('nName').value).split(/\s+/).filter((x) => x.length > 1), hit = !w.length ? [] : data.people.filter((p) => {
    if (p.id === addTo.id) return false; const all = plain([p.name, p.nick, p.maiden].join(' ')).split(/\s+/);
    return all.some((x) => x === w[0]) && (w.length < 2 || w.slice(1).every((x) => all.some((y) => y.startsWith(x))) );
  });
  $('nSame').hidden = !hit.length;
  $('nSameList').replaceChildren(...hit.slice(0, 4).map((p) => { const b = el('button', 'chip', p.name); b.type = 'button'; b.append(el('small', '', hint(p.id))); b.onclick = () => pick(p.id); return b; }));
};
function pick(id) { picked = id; $('nPicked').hidden = !id; $('nNew').hidden = !!id; if (id) $('nPickedName').textContent = 'Connecting ' + per(id).name + ' (' + hint(id) + ')'; }
$('nUnpick').onclick = () => pick(null);
$('nFrom').onclick = async () => { const id = await choose('Who is it?', data.people.map((p) => p.id).filter((x) => x !== addTo.id)); if (id) pick(id); };
$('nX').onclick = async () => { if (busy) return; if (!picked && !addTo.edit && $('nName').value.trim() && !await ask('Leave without saving?', $('nName').value.trim() + ' won’t be added.', 'Leave')) return; $('nDlg').close(); };
$('nDlg').addEventListener('cancel', (e) => { if (e.target !== $('nDlg')) return; e.preventDefault(); $('nX').click(); });
$('nDlg').querySelector('form').onsubmit = async (ev) => {
  ev.preventDefault(); if (busy) return;
  const f = factsNow(), err = (s) => { $('nErr').textContent = s; };
  if (!picked && !f.name) { err('Please add a name.'); $('nName').focus(); return; }
  if (!picked && f.passed && [f.born, f.died].some((y) => y && !/^\d{4}$/.test(y))) { err('Years need 4 numbers, like 1938.'); $('nMore').open = true; return; }
  const { rel, id, edit } = addTo, P = picked || addTo.pid, people = picked ? [] : [{ id: P, ...f }], links = [], wire = (kind, type, a, b) => { if (a !== b) links.push({ id: uuid(), kind, type, a, b }); };
  if (rel === 'loose' && picked) { $('nDlg').close(); showPerson(picked); return; }
  if (rel === 'child') { const t = how.type.value; wire('parent', t, id, P); if (how.other && how.other.value && t !== 'step') wire('parent', t, how.other.value, P); else if (t === 'step' && how.other && how.other.value) wire('parent', 'birth', how.other.value, P); }
  if (rel === 'parent') { wire('parent', how.type.value, P, id); if (how.with && how.with.value) wire('partner', 'married', P, how.with.value); }
  if (rel === 'partner') { wire('partner', how.type.value, id, P); for (const [c, t] of how.kids) if (t.checked) wire('parent', 'birth', P, c); }
  if (rel === 'sibling') {
    if (how.shared) { const s = how.shared.filter(([, t]) => t.checked); if (!s.length) { err('Pick at least one parent they share.'); return; } for (const [p] of s) wire('parent', 'birth', p, P); }
    else {
      const his = picked ? F.own(T.par.get(picked)) : [], n = how.parent.value.trim();
      if (his.length) his.forEach((p) => wire('parent', 'birth', p.id, id));
      else { people.push({ id: addTo.qid, name: n || ('Parent of ' + per(id).name).slice(0, 60) }); wire('parent', 'birth', addTo.qid, id); wire('parent', 'birth', addTo.qid, P); }
    }
  }
  busy = true; err(''); $('nSave').disabled = true; $('nSave').textContent = 'Saving…'; let saved = false;
  try {
    needToken();
    if (edit) await call({ action: 'person_save', id, person: f }); else await call({ action: 'tree_add', people, links });
    saved = true;
    const who = edit ? id : P;
    if (!picked && pPhoto) { if (pPhoto.blob) await call({ action: 'person_photo', id: who }, pPhoto.blob); else if (edit && edit.photo) await call({ action: 'person_photo_delete', id }); }
    $('nDlg').close(); await load(true); centerOn(who); toast(edit ? 'Saved.' : (picked ? 'Connected.' : f.name + ' is on the tree.'));
    if (!edit) showPerson(id && rel !== 'loose' ? id : who);
  } catch (e) {
    err(saved ? 'They were saved, but the photo didn’t go through. ' + e.message + ' Tap Save to try again.' : e.message);
  }
  busy = false; $('nSave').disabled = false; $('nSave').textContent = 'Save';
};

// ---- exporting
async function photosInside() {   // the picture has to carry its photos with it
  const m = new Map();
  await Promise.all(data.people.filter((p) => p.photo).map(async (p) => {
    try { const b = await (await fetch(p.photo)).blob(); m.set(p.id, await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); })); } catch { /* shows their initials instead */ }
  }));
  return m;
}
const treeTitle = () => 'Family tree: ' + data.book.title;
async function treeSvg() { const ph = await photosInside(); return F.svg(T, F.layout(T), { title: treeTitle(), photo: (p) => ph.get(p.id), clip: 'x' }); }
function give(blob, name) { const a = el('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
async function exporting(b, f) { const t = b.textContent; b.disabled = true; b.textContent = 'Getting it ready…'; $('eErr').textContent = ''; try { await f(); } catch { $('eErr').textContent = 'That didn’t work. Please try again.'; } b.disabled = false; b.textContent = t; }
$('tExport').onclick = () => { $('eErr').textContent = ''; const n = F.layout(T).loose.length; $('eLoose').hidden = !n; $('eLoose').textContent = n + (n === 1 ? ' person isn’t' : ' people aren’t') + ' connected yet, so they won’t be in the picture.'; $('export').showModal(); };
$('eX').onclick = () => $('export').close();
$('ePng').onclick = () => exporting($('ePng'), async () => {
  const s = await treeSvg(), im = new Image(), u = URL.createObjectURL(new Blob([s], { type: 'image/svg+xml' }));
  try {
    im.src = u; await im.decode();
    const w = im.naturalWidth, h = im.naturalHeight, z = Math.min(3, Math.sqrt(16e6 / (w * h)), 8000 / Math.max(w, h)), c = el('canvas');   // phones can't make bigger pictures
    c.width = Math.floor(w * z); c.height = Math.floor(h * z); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const b = await new Promise((r) => c.toBlob(r, 'image/png')); if (!b) throw 0;
    give(b, 'family-tree.png'); toast('The picture is in your downloads.');
  } finally { URL.revokeObjectURL(u); }
});
$('ePdf').onclick = () => exporting($('ePdf'), async () => {
  $('treeSheet').innerHTML = await treeSvg(); const l = $('treeSheet').firstChild, wide = +l.getAttribute('width') > +l.getAttribute('height');
  await Promise.all([...l.querySelectorAll('image')].map((i) => { const x = new Image(); x.src = i.getAttribute('href'); return x.decode().catch(() => {}); }));
  l.removeAttribute('width'); l.removeAttribute('height');
  const st = el('style', '', '@page{size:' + (wide ? 'landscape' : 'portrait') + ';margin:10mm}'); document.head.append(st); document.body.classList.add('treeSheet');
  window.addEventListener('afterprint', () => { st.remove(); document.body.classList.remove('treeSheet'); $('treeSheet').replaceChildren(); }, { once: true });
  $('export').close(); window.print();
});
$('eGed').onclick = () => exporting($('eGed'), async () => { give(new Blob([F.gedcom(T, treeTitle())], { type: 'application/octet-stream' }), 'family-tree.ged'); toast('The file is in your downloads.'); });
// for the full backup
window.treeFiles = async () => { if (!data.people.length) return []; const t = new TextEncoder(); return [{ name: 'family-tree.svg', bytes: t.encode(await treeSvg()) }, { name: 'family-tree.ged', bytes: t.encode(F.gedcom(T, treeTitle())) }]; };
if (data) window.onTree();
