'use strict';
// 🌳 The family tree screen. Uses the page's own helpers (call, ask, toast, el, $, data...) and tree.js.
const F = FamilyTree;
let T = null, L = null, addTo = null, picked = null, pPhoto = null, wantFit = true;
const per = (id) => T.by.get(id);
const meId = () => { const id = store.get(k + '.me'); return T && T.by.has(id) ? id : null; };
// Who you are and how much you want to see, on this phone and in your account when you're signed in
const setMe = async (id) => {
  store.set(k + '.me', id || null); setView({ far: myView().far, add: [], hide: [] }); if (window.meChanged) meChanged(); window.onTree();
  if (!data.me) return; try { const { ok } = await call({ action: 'account_me', person: id || null }); Object.assign(data.me, { person: id || null, ok }); if (id && !ok) toast('Saved. The person who runs this book will confirm it’s you.'); await load(true); } catch (e) { toast(e.message); }
};
const myView = () => { let v = data.me && data.me.view; if (!v) try { v = JSON.parse(store.get(k + '.view')); } catch { /* the usual */ } return { far: v && v.far || 2, add: v && v.add || [], hide: v && v.hide || [] }; };
function setView(v) { store.set(k + '.view', JSON.stringify(v)); if (data.me) { data.me.view = v; call({ action: 'account_view', view: v }).catch((e) => toast(e.message)); } }
const mySet = () => FamilyKin.near(FamilyKin.graph(data.people, data.links), meId(), myView());
const chooseMe = async () => { const id = await choose('Which one is you?', data.people.map((p) => p.id), 'None of these'); if (id !== undefined) await setMe(id); return id; };
const canTree = () => data.admin || data.fam && (data.book.open && data.book.treeOpen);
const byName = (a, b) => a.name.localeCompare(b.name);
let labelsNow = new Map();
const known = (id) => { const s = labelsNow.get(id); return s && s !== 'you' ? 'your ' + s : s || ''; };
// "child of ..." or "with ...": tells two people with the same name apart
function hint(id) {
  const ps = T.par.get(id), ms = T.mates.get(id), ks = T.kids.get(id), n = (x) => per(x.id).name;
  return ps.length ? 'child of ' + ps.slice(0, 2).map(n).join(' and ') : ms.length ? 'with ' + n(ms[0]) : ks.length ? 'parent of ' + n(ks[0]) : 'not connected yet';
}

window.onTree = () => {   // after every load
  T = F.index(data.people, data.links); labelsNow = meId() ? F.labels(T, meId()) : new Map();
  if (data.me && data.me.person && data.me.person !== store.get(k + '.me')) { store.set(k + '.me', data.me.person); labelsNow = F.labels(T, meId()); }
  const n = data.people.length;
  $('treeBtn').hidden = !n && !canTree();
  const asks = (data.accounts || []).filter((x) => x.person && !x.ok && T.by.has(x.person));
  $('fixes').hidden = !(data.fixes && data.fixes.length) && !asks.length;
  const claim = (x) => {
    const li = el('div', 'fix'), r = el('div', 'row'), yes = el('button', 'main', 'Yes, that’s them'), no = el('button', '', 'No'); li.put(el('strong', '', x.name + ' says they’re ' + per(x.person).name), el('p', '', hint(x.person)[0].toUpperCase() + hint(x.person).slice(1) + '. If you say yes, they can see the private people on their side of the family.'));
    const say = async (b, person) => { b.disabled = true; try { await call({ action: 'account_is', id: x.id, person }); toast(person ? 'Confirmed.' : 'They can pick someone else.'); } catch (e) { toast(e.message); } load(true); };
    yes.onclick = () => say(yes, x.person); no.onclick = () => say(no, null); r.put(yes, no); li.put(r); return li;
  };
  if (data.fixes) $('fixList').refill(...asks.map(claim), ...data.fixes.map((f) => {
    const li = el('div', 'fix'), p = per(f.person), r = el('div', 'row'), go = el('button', '', 'Open ' + (p ? p.name : 'person')), ok = el('button', '', 'Done');
    li.put(el('strong', '', (p ? p.name : '') + (f.who ? ' (from ' + f.who + ')' : '')), el('p', '', f.body));
    go.onclick = () => { openTree(); showPerson(f.person); };
    ok.onclick = async () => { ok.disabled = true; try { await call({ action: 'fix_done', id: f.id }); } catch (e) { toast(e.message); } load(true); };
    r.put(go, ok); li.put(r); return li;
  }));
  const sel = $('whoAmI'), was = sel.value;
  sel.refill(new Option('Not on the tree, or skip', ''), ...[...data.people].sort(byName).map((p) => new Option(p.name + ' (' + hint(p.id) + ')', p.id)));
  sel.value = T.by.has(was) ? was : '';
  $('whoBox').hidden = !n;
  if (!$('tree').hidden) drawTree();
};

let seen = new Map(), chosen = null, first = null;   // where everyone was last time, who is picked, the couple it began with
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const memories = (id) => data.entries.filter((e) => e.person === id && !e.waiting);
function drawTree() {
  shownTree(); L = F.layout(S); first = !data.people.length ? null : S.by.has(data.people[0].id) ? data.people[0].id : part.who || S.by.keys().next().value;
  const me = meId(), can = canTree(), box = $('stage'), before = seen;
  const line = new Set(first ? [first, ...T.mates.get(first).map((m) => m.id)].flatMap((x) => [...T.anc(x).keys()]) : []);   // the first couple and everyone above them
  box.innerHTML = L.pos.size ? F.svg(S, L, { labels: labelsNow, me, start: first, photo: (p) => p.photo, badge: (id) => memories(id).length, clip: 's', live: true, plus: (id) => T.par.get(id).length ? '' : per(id).more === 'up' ? 'kept' : !can ? '' : line.has(id) ? 'always' : 'later' }) : '';
  seen = new Map(L.pos);
  const calm = still();
  for (const g of box.querySelectorAll('[data-plus]')) { g.setAttribute('role', 'button'); g.setAttribute('tabindex', '0'); g.setAttribute('aria-label', 'Add parents of ' + per(g.dataset.plus).name); }
  for (const g of box.querySelectorAll('[data-id]')) {
    const id = g.dataset.id, p = per(id), was = before.get(id), now = L.pos.get(id);
    g.setAttribute('role', 'button'); g.setAttribute('tabindex', '0'); g.setAttribute('aria-label', p.name + (known(id) ? ', ' + known(id) : ''));
    if (calm) continue;
    if (!was) g.firstChild.classList.add('in');   // grows in: everyone at first, later only new people
    else if (was.x !== now.x || was.y !== now.y) g.animate([{ transform: `translate(${was.x}px,${was.y}px)` }, { transform: `translate(${now.x}px,${now.y}px)` }], { duration: 700, easing: 'cubic-bezier(.3,.9,.3,1)' });
  }
  box.classList.toggle('grow', !calm && !before.size); box.classList.toggle('fade', !calm && !!before.size);
  $('tAdd').hidden = !can; $('tExport').hidden = !data.people.length; $('tMany').hidden = !can || !L.pos.size; $('tCal').hidden = !data.people.length || !data.fam; $('tExport').hidden ||= !data.fam; $('tLock').hidden = data.fam; $('tTour').hidden = L.pos.size < 3; $('tFind').hidden = data.people.length < 5;
  drawPartBar();
  $('tMe').textContent = me ? 'You: ' + per(me).name.split(' ')[0] : 'Which one is me?';
  $('tHint').textContent = !data.people.length ? 'Nobody is on the tree yet.' : 'Tap anyone' + (me ? ' to see how they\'re related to you.' : ' to meet their family.');
  $('tHint').hidden = data.people.length > 0 && !!(chosen || tour);
  $('looseBox').hidden = !L.loose.length || !!part && !part.own;
  $('loose').refill(...L.loose.map((id) => chip(id, per(id).note)));
  if (wantFit && L.pos.size) { wantFit = false; fitTree(false); }
  if (chosen && !T.by.has(chosen)) chosen = null;
  light(chosen);
}
function chip(id, sub) {
  const b = el('button', 'chip', per(id).name); b.type = 'button'; if (sub) b.put(el('small', '', sub));
  b.onclick = () => showPerson(id); return b;
}

// ---- the camera: x and y are what part of the tree is in the middle, z is how close
const cam = { x: 0, y: 0, z: 1 }; let fly = 0;
const view = () => {   // the part of the screen the person card doesn't cover
  const b = $('treePic'), d = $('person'), w = b.clientWidth, h = b.clientHeight; if (!d.open) return { w, h };
  return innerWidth >= 900 ? { w: w - d.offsetWidth - 16, h } : { w, h: Math.max(170, h - Math.max(0, b.getBoundingClientRect().bottom - d.getBoundingClientRect().top)) };
};
const size = () => ({ w: L.w + 80, h: L.h + 80 });
function show() { const v = view(); $('stage').style.transform = `translate(${v.w / 2 - cam.x * cam.z}px,${v.h / 2 - cam.y * cam.z}px) scale(${cam.z})`; }
const clampZ = (z) => Math.min(2.2, Math.max(0.1, z));
function go(x, y, z, ms = 650, glide = false) {
  cancelAnimationFrame(fly); z = clampZ(z);
  if (!ms || still()) { Object.assign(cam, { x, y, z }); show(); return; }
  const a = { ...cam }, t0 = performance.now(), far = Math.hypot(x - a.x, y - a.y) * Math.min(a.z, z) / Math.max(300, innerWidth), dip = Math.min(0.45, Math.max(0, far - 0.8) * 0.3);   // far away: rise a little on the way
  ms *= 1 + Math.min(1, far * 0.4);
  const tick = (t) => { const p = Math.min(1, Math.max(0, (t - t0) / ms)), e = glide ? 1 - (1 - p) ** 3 : p < 0.5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2; cam.x = a.x + (x - a.x) * e; cam.y = a.y + (y - a.y) * e; cam.z = (a.z + (z - a.z) * e) * (1 - dip * Math.sin(Math.PI * p)); show(); if (p < 1) fly = requestAnimationFrame(tick); };
  fly = requestAnimationFrame(tick);
}
const mid = (id) => { const p = L.pos.get(id); return p && { x: p.x + 40 + F.W / 2, y: p.y + 40 + F.H / 2 - 8 }; };
function centerOn(id, z) { const p = mid(id); if (p) go(p.x, p.y, z || Math.max(cam.z, 0.9)); }
function frame(ids, id) {   // everyone on the way in one view, if they still can be read; otherwise just the person
  const c = ids.map(mid).filter(Boolean), v = view(), xs = c.map((p) => p.x), ys = c.map((p) => p.y), a = Math.min(...xs), b = Math.max(...xs), t = Math.min(...ys), u = Math.max(...ys);
  const z = Math.min(1.25, (v.w - 24) / (b - a + F.W), (v.h - 16) / (u - t + F.H));
  if (c.length > 1 && z >= 0.5) go((a + b) / 2, (t + u) / 2, z); else centerOn(id, Math.min(1.25, Math.max(cam.z, 0.9), (v.h - 8) / F.H));
}
function fitTree(slow = true) {
  const v = view(), all = Math.min(v.w / (size().w + 50), v.h / (size().h + 50)), up = size().h / 2 - 18;   // room for the + Parents buttons on top
  if (slow) return go(size().w / 2, up, Math.min(1.5, all));
  const z = Math.min(1.5, Math.max(all, 0.45)), p = all >= 0.45 ? { x: size().w / 2, y: up } : mid(part && part.who || meId()) || mid(first) || mid([...L.pos.keys()][0]);   // names have to be readable at the start
  go(p.x, p.y, z * 0.8, 0); go(p.x, p.y, z, 1100);
}
const zoomBy = (f, px, py) => {   // px, py: the spot on the screen that stays put
  const v = view(), x = px === undefined ? 0 : px - v.w / 2, y = py === undefined ? 0 : py - v.h / 2, z = clampZ(cam.z * f);
  return { x: cam.x + x / cam.z - x / z, y: cam.y + y / cam.z - y / z, z };
};
$('zIn').onclick = () => { const c = zoomBy(1.4); go(c.x, c.y, c.z, 250); }; $('zOut').onclick = () => { const c = zoomBy(1 / 1.4); go(c.x, c.y, c.z, 250); }; $('zAll').onclick = () => fitTree();
const pts = new Map(); let hold = null, tap = null;
const pic = $('treePic'), where = (e) => { const r = pic.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
pic.addEventListener('pointerdown', (e) => {
  if (e.button || e.target.closest('#zoom')) return;
  cancelAnimationFrame(fly); pts.set(e.pointerId, where(e));
  if (pts.size === 1) hold = { id: (e.target.closest('[data-id]') || { dataset: {} }).dataset.id, plus: (e.target.closest('[data-plus]') || { dataset: {} }).dataset.plus, far: 0, vx: 0, vy: 0, t: e.timeStamp }; else if (hold) hold.far = 99;
  try { pic.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
});
pic.addEventListener('pointermove', (e) => {
  if (!pts.has(e.pointerId) || !hold) return;
  const was = pts.get(e.pointerId), now = where(e), dx = now.x - was.x, dy = now.y - was.y;
  if (pts.size === 1) {
    hold.far += Math.hypot(dx, dy); const dt = Math.max(1, e.timeStamp - hold.t); hold.t = e.timeStamp; hold.vx = hold.vx * 0.6 + dx / dt * 0.4; hold.vy = hold.vy * 0.6 + dy / dt * 0.4;
    if (hold.far > 7) { cam.x -= dx / cam.z; cam.y -= dy / cam.z; pic.classList.add('drag'); show(); }
  } else {
    const o = [...pts].find(([i]) => i !== e.pointerId)[1], d0 = Math.hypot(was.x - o.x, was.y - o.y) || 1, d1 = Math.hypot(now.x - o.x, now.y - o.y) || 1;
    cam.x -= dx / 2 / cam.z; cam.y -= dy / 2 / cam.z; Object.assign(cam, zoomBy(d1 / d0, (now.x + o.x) / 2, (now.y + o.y) / 2)); show();
  }
  pts.set(e.pointerId, now);
});
const lift = (e) => {
  if (!pts.delete(e.pointerId) || pts.size || !hold) return;
  const h = hold; hold = null; pic.classList.remove('drag');
  if (h.far <= 7) { if (e.type === 'pointerup') tap = h; return; }
  const fast = e.timeStamp - h.t < 60 && Math.hypot(h.vx, h.vy) > 0.25 && !still() ? 190 / cam.z : 0, lim = size();   // keeps gliding, but never off the tree
  const x = Math.min(lim.w, Math.max(0, cam.x - h.vx * fast)), y = Math.min(lim.h, Math.max(0, cam.y - h.vy * fast));
  if (x !== cam.x || y !== cam.y) go(x, y, cam.z, 550, true);
};
// acts on the click, not when the finger lifts: otherwise the same tap also lands on whatever just opened under it
pic.addEventListener('click', () => { const h = tap; tap = null; if (!h) return; stopTour(); if (h.plus) openAdd('parent', h.plus); else if (h.id) showPerson(h.id); else closePerson(); });
pic.addEventListener('pointerup', lift); pic.addEventListener('pointercancel', lift);
pic.addEventListener('wheel', (e) => { e.preventDefault(); cancelAnimationFrame(fly); const p = where(e); Object.assign(cam, zoomBy(Math.exp(-Math.max(-80, Math.min(80, e.deltaMode ? e.deltaY * 20 : e.deltaY)) * (e.ctrlKey ? 0.012 : 0.0025)), p.x, p.y)); show(); }, { passive: false });
pic.addEventListener('keydown', (e) => { const g = e.target.closest('[data-id]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showPerson(g.dataset.id); }
  const u = e.target.closest('[data-plus]'); if (u && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openAdd('parent', u.dataset.plus); } });
pic.addEventListener('focusin', (e) => { pic.scrollLeft = pic.scrollTop = 0; const g = e.target.closest('[data-id]'); if (g && g.matches(':focus-visible')) centerOn(g.dataset.id); });
new ResizeObserver(() => { if (!$('tree').hidden && L) show(); }).observe(pic);

// ---- lighting up one person: the way from you to them, or their closest family
function wayTo(id) { const me = meId(); return me && me !== id ? F.path(T, me, id) : []; }
function light(id) {
  const st = $('stage'), way = id ? wayTo(id) : [], close = new Set(id ? [id, ...way] : []);
  if (id && !way.length) for (const x of [...T.par.get(id), ...T.kids.get(id), ...T.mates.get(id), ...F.siblings(T, id).map((s) => ({ id: s }))]) close.add(x.id);
  st.classList.toggle('lit', !!id && !!L.pos.get(id));
  for (const g of st.querySelectorAll('[data-id]')) { g.classList.toggle('on', close.has(g.dataset.id)); g.classList.toggle('pick', g.dataset.id === id); }
  for (const g of st.querySelectorAll('[data-plus]')) g.classList.toggle('pick', g.dataset.plus === id);
  const next = new Set(way.slice(1).map((x, i) => way[i] + x)), step = (a, b) => next.has(a + b) || next.has(b + a);
  L.lines.forEach((l, i) => {
    const p = st.querySelector(`[data-line="${i}"]`), h = st.querySelector(`[data-heart="${i}"]`);
    const on = !id ? false : way.length ? (l.kind === 'mate' ? step(l.a, l.b) : l.from.some((f) => l.to ? step(f, l.to) : l.kids.some((c) => step(f, c)))) : l.kind === 'mate' ? close.has(l.a) && close.has(l.b) : l.to ? close.has(l.to) && l.from.some((f) => close.has(f)) : close.has(l.from[0]);
    p.classList.toggle('on', on); p.classList.toggle('way', on && way.length > 1); if (h) h.classList.toggle('on', on || (l.kind === 'mate' && way.length > 1 && close.has(l.a) && close.has(l.b)));
  });
}
function closePerson() { chosen = null; if (T && L) light(null); if ($('person').open) $('person').close(); }

function openTree() {
  if (!$('tree').hidden) return;
  document.querySelector('main').hidden = true; $('tree').hidden = false; wantFit = true; seen = new Map(); chosen = null; if (!part) part = ownPart(); history.pushState({ tree: 1 }, '', location.href); drawTree();
}
function closeTree() { stopTour(); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); $('tree').hidden = true; document.querySelector('main').hidden = false; scrollTo(0, 0); }
$('treeBtn').onclick = openTree; $('tBack').onclick = () => history.back();
window.addEventListener('popstate', () => { if (!$('tree').hidden) closeTree(); });

// ---- the tour: visits everyone, branch by branch, with what they wrote
let tour = null;
function tourStops() {
  const out = [], put = new Set(), add = (id) => { if (!put.has(id) && L.pos.has(id)) { put.add(id); out.push(id); } };
  const walk = (id) => { if (put.has(id)) return; add(id); const ms = T.mates.get(id).map((m) => m.id); ms.forEach(add); for (const x of [id, ...ms]) for (const c of T.kids.get(x)) walk(c.id); };
  if (first) [...T.anc(first)].sort((a, b) => b[1] - a[1]).forEach(([id]) => walk(id)); [...L.pos.keys()].forEach(walk); return out;
}
function startTour() { closePerson(); tour = { ids: tourStops(), at: 0, paused: false, t: 0 }; $('tour').hidden = false; $('tHint').hidden = true; $('tuPause').textContent = 'Pause'; $('tree').classList.add('touring'); tourStop(); }
function stopTour() { if (!tour) return; clearTimeout(tour.t); tour = null; $('tour').hidden = true; $('tree').classList.remove('touring'); light(null); }
function tourStop() {
  clearTimeout(tour.t); const id = tour.ids[tour.at];
  if (!id || !T.by.has(id)) { stopTour(); fitTree(); toast('That\'s everyone so far.'); return; }
  const p = per(id), said = memories(id).find((e) => e.body), text = said ? said.body : '', quote = text.length > 180 ? text.slice(0, 177).replace(/\s+\S*$/, '') + '…' : text;
  $('tuName').textContent = p.name; $('tuSub').textContent = [known(id) === 'you' ? 'This is you' : known(id), p.nick && '“' + p.nick + '”', F.years(p)].filter(Boolean).join(' · ') || hint(id);
  $('tuSay').textContent = quote && '“' + quote + '”'; $('tuSay').hidden = !quote; $('tuN').textContent = (tour.at + 1) + ' of ' + tour.ids.length;
  light(id); const c = mid(id), z = Math.min(1.35, innerWidth / 330); go(c.x, c.y + Math.min(150, $('tour').offsetHeight * 0.45) / z, z, 900);
  if (!tour.paused) tour.t = setTimeout(() => { if (tour) { tour.at++; tourStop(); } }, 3800 + quote.length * 55);
}
$('tTour').onclick = startTour; $('tuStop').onclick = () => { stopTour(); fitTree(); };
$('tuNext').onclick = () => { tour.at++; tourStop(); }; $('tuBack').onclick = () => { tour.at = Math.max(0, tour.at - 1); tourStop(); };
$('tuPause').onclick = () => { tour.paused = !tour.paused; $('tuPause').textContent = tour.paused ? 'Play' : 'Pause'; tourStop(); };

// ---- choosing a person from a list you can search
function choose(title, ids, none) {
  $('chT').textContent = title; $('chQ').value = '';
  return new Promise((ok) => {
    let out;
    const show = () => {
      const q = plain($('chQ').value.trim()), l = ids.map(per).filter((p) => plain([p.name, p.nick, p.maiden].join(' ')).includes(q)).sort(byName);
      $('chList').refill(...l.slice(0, 60).map((p) => { const b = el('button', 'chip', p.name); b.type = 'button'; b.put(el('small', '', hint(p.id))); b.onclick = () => { out = p.id; $('choose').close(); }; return b; }));
      if (!l.length) $('chList').put(el('p', '', 'Nobody found with that name.'));
    };
    $('chQ').oninput = show; show(); $('chNone').hidden = !none; $('chNone').textContent = none || '';
    $('chNone').onclick = () => { out = ''; $('choose').close(); }; $('chX').onclick = () => $('choose').close();
    $('choose').onclose = () => ok(out); $('choose').showModal();
  });
}
$('tFind').onclick = async () => { const id = await choose('Find someone', data.people.map((p) => p.id)); if (id) showPerson(id); };
$('tMe').onclick = async () => {
  const id = await chooseMe(); if (id === undefined) return;
  if (id) { centerOn(id); toast('Now tap anyone. Everyone shows how they\'re related to you.'); }
};

// ---- one person
function showPerson(id) {
  const p = per(id); if (!p) return;
  stopTour(); chosen = id;
  const box = $('pBody'), can = canTree(), own = can && (p.mine || data.admin); box.refill();
  const top = el('div', 'top'), side = el('div'), h = el('h2', '', p.name); h.id = 'pH';
  if (p.photo) { const im = el('img', 'face'); im.src = p.photo; im.alt = p.name; top.put(im); }
  side.put(h); top.put(side); box.put(top);
  const facts = [p.nick && '\u201c' + p.nick + '\u201d', p.maiden && 'born ' + p.maiden, F.years(p)].filter(Boolean).join(' · ');
  if (facts) side.put(el('p', 'soft', facts));
  if (known(id)) side.put(el('p', 'rel', known(id) === 'you' ? 'This is you' : known(id)[0].toUpperCase() + known(id).slice(1)));
  const way = wayTo(id);
  if (way.length > 2) { const w = el('p', 'way'); way.forEach((x, i) => { if (i) w.put(el('span', '', ' → ')); const b = el('button', '', x === meId() ? 'You' : per(x).name); b.type = 'button'; b.onclick = () => showPerson(x); w.put(b); }); box.put(w); }
  const say = datesOf(id); if (say.length) { const d = el('div', 'facts'); say.forEach(([icon, t]) => { const r = el('p'); r.innerHTML = ICON[icon]; r.put(' ' + t); d.put(r); }); box.put(d); }
  if (p.note) box.put(el('p', '', p.note));
  if (p.seen) box.put(el('p', 'soft', p.seen === 'me' ? 'Only you can see them.' : 'Only their side of the family can see them.'));
  if (p.more) box.put(el('p', 'soft', 'They have more family here that is kept private to that side.'));
  const T1 = { adopted: 'adopted', step: 'step', former: 'former' };
  const group = (name, list) => { if (!list.length) return; box.put(el('h3', '', name)); const r = el('div', 'chips'); r.put(...list.map((x) => chip(x.id, [T1[x.type], known(x.id)].filter(Boolean).join(', ')))); box.put(r); };
  group('Parents', T.par.get(id)); group('Married or partners', T.mates.get(id)); group('Brothers and sisters', F.siblings(T, id).map((x) => ({ id: x }))); group('Children', T.kids.get(id));
  if (!L.pos.has(id) && F.layout(T).pos.has(id)) { const u = el('div', 'facts'), b = el('button', 'main', 'Show the whole tree'); u.put(el('p', '', part && part.own ? 'They’re outside your family view.' : 'They’re not in the part you’re looking at.')); b.type = 'button'; b.onclick = () => { wholeTree(); showPerson(id); };
    const r = el('div', 'row'); if (part && part.own) { const a = el('button', '', 'Add them to my family'); a.type = 'button'; a.onclick = () => addToMine(id); r.put(a); } r.put(b); u.put(r); box.put(u); }
  const mem = memories(id);
  if (mem.length) { box.put(el('h3', '', 'Memories they wrote')); for (const e of mem) box.put(el('p', 'mem', e.body || (e.audio ? 'A voice recording' : 'Photos'))); }
  const row = (...bs) => { const r = el('div', 'row'); r.put(...bs.filter(Boolean)); if (r.children.length) box.put(r); };
  const btn = (t, f, c) => { const b = el('button', c || '', t); b.type = 'button'; b.onclick = f; return b; };
  if (can) {
    box.put(el('h3', '', 'Add their…'));
    row(btn('Children', () => openAdd('child', id)), btn('Husband, wife or partner', () => openAdd('partner', id)), btn(T.par.get(id).length ? 'Parent' : 'Parents', () => openAdd('parent', id)), btn('Brothers or sisters', () => openAdd('sibling', id)));
  }
  if (!data.fam) { const u = el('div', 'facts'); u.put(el('p', '', 'Only names show here. Photos, dates and stories are for the family.')); const b = el('button', 'main', 'Unlock'); b.type = 'button'; b.onclick = openLock; u.put(b); box.put(u); }
  if (L.pos.size > 1) { box.put(el('h3', '', 'What you see')); row(btn('Show only their family', () => openPart(id)), L.pos.has(id) && btn('Leave them out of my view', () => leaveOut(id))); }
  box.put(el('h3', '', 'More'));
  const sibs = [id, ...F.siblings(T, id)], kids = F.own(T.kids.get(id)).map((c) => c.id);
  if (can) row(sibs.length > 1 && btn('Put brothers and sisters in age order', () => openOrder(sibs, per(id).name + '’s brothers and sisters')), kids.length > 1 && btn('Put children in age order', () => openOrder(kids, per(id).name + '’s children')));
  row(can && btn('Edit photo, birthday and more', () => openEditPerson(id), 'main'), meId() !== id && btn('This is me', () => { $('person').close(); toast('Now everyone shows how they\'re related to you.'); setMe(id); }),
    can && p.may && (data.me || data.admin) && btn('Who can see them', () => openSeenBy(id)),
    data.book.open && !can && data.fam && btn('Suggest a correction', () => openFix(id)),
    can && data.links.some((l) => (l.a === id || l.b === id) && (l.mine || data.admin)) && btn('Fix a connection', () => openWires(id)),
    data.admin && data.people.length > 1 && btn('Same person as…', () => merge(id)),
    data.admin && btn('Hide who this is', () => hidePerson(id)),
    data.book.open && !own && btn('Ask to take them off', () => askOff(id)),
    own && btn('Remove', () => removePerson(id), 'bad'));
  const dlg = $('person'); if (!dlg.open) dlg.show(); dlg.scrollTop = 0; light(id);   // not modal: the tree stays in reach
  if (L.pos.has(id)) frame(way.length ? way : [id], id);
  $('tHint').hidden = true;
}
$('pX').onclick = closePerson;
$('person').addEventListener('close', () => { if (T && L && !$('tree').hidden && !$('person').open && !tour) { chosen = null; light(null); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('tree').hidden && !document.querySelector('dialog:modal')) { if (tour) $('tuStop').click(); else closePerson(); } });
async function hidePerson(id) {   // the family below them stays connected
  if (!await ask('Hide who ' + per(id).name + ' is?', 'The spot stays, so the family stays connected, but it will only say “Private”. The name, photo, dates and everything else about them are taken off.', 'Hide them')) return;
  try { await call({ action: 'person_hide', id }); closePerson(); toast('Hidden. The spot now says Private.'); } catch (e) { toast(e.message); }
  load(true);
}
async function askOff(id) {
  if (!await ask('Ask to take ' + per(id).name + ' off the tree?', 'This sends a request to the person who runs this book. Nothing changes until they do it.', 'Send request')) return;
  try { await call({ action: 'fix', remove: true, id, body: 'Please take them off the tree.', who: store.get(k + '.name') || (meId() ? per(meId()).name : '') }); toast('Your request was sent.'); } catch (e) { toast(e.message); }
}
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
    $('wList').refill(...l.map((x) => {
      const o = per(x.a === id ? x.b : x.a), d = el('div', 'fix'), b = el('button', 'bad', 'Disconnect'); b.type = 'button';
      const how = x.kind === 'partner' ? { married: 'married to', partner: 'partner of', former: 'former partner of' }[x.type] : (x.type === 'birth' ? '' : x.type === 'step' ? 'step-' : 'adoptive ') + (x.a === id ? 'parent of' : 'child of');
      b.onclick = async () => { b.disabled = true; try { await call({ action: 'link_delete', id: x.id }); await load(true); if (!T.by.has(id)) return $('wires').close(); draw(); } catch (e) { toast(e.message); b.disabled = false; } };
      d.put(el('p', '', per(id).name + ' is ' + (how === 'adoptive child of' ? 'adopted child of' : how) + ' ' + o.name + '.'), b); return d;
    }));
    if (!l.length) $('wList').put(el('p', '', 'Nothing left to change here.'));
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
  $('nPassed').checked = !!(p && p.passed); $('nYz').hidden = !$('nPassed').checked; $('nBorn').value = p ? p.born.replace('~', 'about ') : ''; $('nDied').value = p ? p.died.replace('~', 'about ') : '';
  dayIn = dayPick(p ? p.bday : '', 'Birthday'); $('nBday').refill(dayIn.node); hebIn = hebPick(p ? p.yahrzeit : ''); $('nYzIn').refill(hebIn.node); annIn = []; $('nAnn').refill(); $('nAlso').hidden = true;
  document.querySelectorAll('input[name=sex]').forEach((r) => { r.checked = r.value === (p ? p.sex : ''); });
  pPhoto = null; picked = null; drawFace(p && p.photo); $('nErr').textContent = ''; $('nSame').hidden = $('nPicked').hidden = true; $('nNew').hidden = false; $('nHow').refill();
  $('nMore').open = !!p; $('nMore').hidden = false; $('nSave').disabled = false; $('nSave').textContent = 'Save';
}
let dayIn = null, hebIn = null, annIn = [], more = () => [];
$('nPassed').onchange = () => { $('nYz').hidden = !$('nPassed').checked; };
function annField(id, label, day) { const f = dayPick(day, label); annIn.push([id, f, day]); $('nAnn').put(el('label', '', label), f.node); return f; }
function drawFace(u) { $('nFace').hidden = !u; if (u) $('nFace').src = u; $('nPhotoDel').hidden = !u; }
$('nPhoto').onclick = () => $('nFile').click();
$('nFile').onchange = async () => { const f = $('nFile').files[0]; $('nFile').value = ''; if (!f) return; try { const b = await shrink(f, 700); pPhoto = { blob: b }; drawFace(URL.createObjectURL(b)); $('nErr').textContent = ''; } catch { $('nErr').textContent = 'Couldn\'t open that photo. Try a screenshot of it instead.'; } };
$('nPhotoDel').onclick = () => { pPhoto = { gone: true }; drawFace(null); };
const yearNow = (f) => $('nPassed').checked ? $(f).value.trim().replace(/^(c\.?|ca\.?|about|abt\.?|~)\s*(?=\d{4}$)/i, '~') : '';
const factsNow = () => ({ name: $('nName').value.trim(), nick: $('nNick').value, maiden: $('nMaiden').value, note: $('nNote').value, sex: sexOf(), passed: $('nPassed').checked, born: yearNow('nBorn'), died: yearNow('nDied'), bday: dayIn.get(), yahrzeit: $('nPassed').checked ? hebIn.get() : '' });

function field(label, node) { const d = el('div'); const l = el('label', '', label); node.id = 'h' + $('nHow').children.length; l.htmlFor = node.id; d.put(l, node); $('nHow').put(d); return node; }
function select(label, opts) { const s = el('select'); opts.forEach(([v, t]) => s.put(new Option(t, v))); return field(label, s); }
function tick(label, on) { const l = el('label', 'check'), c = el('input'); c.type = 'checkbox'; c.checked = on; l.put(c, document.createTextNode(' ' + label)); $('nHow').put(l); return c; }
let how = null;
function openAdd(rel, id) {
  addTo = { rel, id, edit: null, pid: uuid(), qid: uuid() }; resetForm(null); how = {};
  const x = id && per(id), first = x && x.name;
  $('nH').textContent = { child: `Add ${first}’s children`, partner: `Add ${first}’s husband, wife or partner`, parent: `Add ${first}’s ${id && !T.par.get(id).length ? 'parents' : 'parent'}`, sibling: `Add ${first}’s brothers or sisters`, loose: 'Add someone' }[rel];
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
    // the same new parent usually belongs to the brothers and sisters too
    if (ps.length === 1) how.kids = F.own(T.kids.get(ps[0].id)).filter((c) => c.id !== id && F.own(T.par.get(c.id)).length === 1).map((c) => [c.id, tick('Also a parent of ' + per(c.id).name, true)]);
    if (!T.par.get(id).length) { how.second = el('input'); how.second.type = 'text'; how.second.maxLength = 60; how.second.autocomplete = 'off'; field('Their other parent’s name (optional)', how.second); how.wed = tick('These two were married or partners', true); }
  }
  if (rel === 'child' || rel === 'sibling') { $('nAlso').hidden = false; more = growing($('nMoreNames')); }
  if (rel === 'partner') {
    how.type = select('They are…', [['married', 'Married'], ['partner', 'Partners'], ['former', 'Not together anymore']]); how.day = dayPick('', 'Anniversary'); $('nHow').put(el('label', '', 'Anniversary (optional)'), how.day.node);
    how.kids = F.own(T.kids.get(id)).filter((c) => F.own(T.par.get(c.id)).length === 1).map((c) => [c.id, tick('Also a parent of ' + per(c.id).name, true)]);
  }
  if (rel === 'sibling') {
    const ps = F.own(T.par.get(id));
    if (ps.length) { how.shared = ps.map((p) => [p.id, tick('Also a child of ' + per(p.id).name, true)]); } else { how.parent = el('input'); how.parent.type = 'text'; how.parent.maxLength = 60; field('A parent they share (leave empty if you’re not sure)', how.parent); }
  }
  drawWho(id, rel); $('person').close(); $('nDlg').showModal(); $('nDlg').scrollTop = 0; $('nName').focus();
}
$('tAdd').onclick = async () => {
  if (!data.people.length) return openAdd('loose', null);
  const id = await choose('Who are they related to?', data.people.map((p) => p.id), 'I’m not sure how they connect');
  if (id === '') openAdd('loose', null); else if (id) showPerson(id);
};
function openEditPerson(id) {
  const p = per(id); addTo = { rel: 'edit', id, edit: p }; resetForm(p); $('nWho').hidden = true; how = {}; $('nH').textContent = 'Edit ' + p.name; for (const l of data.links) if (l.kind === 'partner' && l.type !== 'former' && (l.a === id || l.b === id)) annField(l.id, 'Anniversary with ' + per(l.a === id ? l.b : l.a).name, l.day); $('nNoteBox').hidden = !p.note && !(L && L.loose.includes(id)); addTo.start = JSON.stringify(factsNow()); $('person').close(); $('nDlg').showModal(); $('nDlg').scrollTop = 0;
}
// Is this name already on the tree? Then offer to connect that person rather than add a second one.
$('nName').oninput = () => {
  if (addTo.edit) return;
  const w = plain($('nName').value).split(/\s+/).filter((x) => x.length > 1), hit = !w.length ? [] : data.people.filter((p) => {
    if (p.id === addTo.id) return false; const all = plain([p.name, p.nick, p.maiden].join(' ')).split(/\s+/);
    return all.some((x) => x === w[0]) && (w.length < 2 || w.slice(1).every((x) => all.some((y) => y.startsWith(x))) );
  });
  $('nSame').hidden = !hit.length;
  $('nSameList').refill(...hit.slice(0, 4).map((p) => { const b = el('button', 'chip', p.name); b.type = 'button'; b.put(el('small', '', hint(p.id))); b.onclick = () => pick(p.id); return b; }));
};
function pick(id) { picked = id; $('nPicked').hidden = !id; $('nNew').hidden = $('nWho').hidden = !!id; $('nMore').hidden = !!id; $('nAlso').hidden = !!id || !['child', 'sibling'].includes(addTo.rel); if (id) $('nPickedName').textContent = 'Connecting ' + per(id).name + ' (' + hint(id) + ')'; }
$('nUnpick').onclick = () => pick(null);
$('nFrom').onclick = async () => { const id = await choose('Who is it?', data.people.map((p) => p.id).filter((x) => x !== addTo.id)); if (id) pick(id); };
$('nX').onclick = async () => { if (busy) return; if (!picked && !addTo.edit && $('nName').value.trim() && !await ask('Leave without saving?', $('nName').value.trim() + ' won’t be added.', 'Leave') || addTo.edit && JSON.stringify(factsNow()) !== addTo.start && !await ask('Leave without saving?', 'Your changes to ' + addTo.edit.name + ' won’t be kept.', 'Leave')) return; $('nDlg').close(); };
$('nDlg').addEventListener('cancel', (e) => { if (e.target !== $('nDlg')) return; e.preventDefault(); $('nX').click(); });
$('nDlg').querySelector('form').onsubmit = async (ev) => {
  ev.preventDefault(); if (busy) return;
  const f = factsNow(), err = (s) => { $('nErr').textContent = s; };
  if (!picked && !f.name) { err('Please add a name.'); $('nName').focus(); return; }
  if (!picked && [f.born, f.died].some((y) => y && !/^~?\d{4}$/.test(y))) { err('Years need 4 numbers, like 1938 or about 1938.'); $('nMore').open = true; return; }
  if ((!picked && (f.bday === null || f.yahrzeit === null)) || annIn.some(([, x]) => x.get() === null) || (how.day && how.day.get() === null)) { err('A date needs both a month and a day.'); if (!picked) $('nMore').open = true; return; }
  const { rel, id, edit } = addTo, P = picked || addTo.pid, people = picked ? [] : [{ id: P, ...f }], links = [], wire = (kind, type, a, b) => { if (a !== b) links.push({ id: uuid(), kind, type, a, b }); };
  if (rel === 'loose' && picked) { $('nDlg').close(); showPerson(picked); return; }
  if (rel === 'child') { const t = how.type.value; wire('parent', t, id, P); if (how.other && how.other.value && t !== 'step') wire('parent', t, how.other.value, P); else if (t === 'step' && how.other && how.other.value) wire('parent', 'birth', how.other.value, P); }
  if (rel === 'parent') { wire('parent', how.type.value, P, id); if (how.with && how.with.value) wire('partner', 'married', P, how.with.value);
    if (how.type.value !== 'step') for (const [c, t] of how.kids || []) if (t.checked) wire('parent', how.type.value, P, c);
    const n = how.second ? how.second.value.trim() : ''; if (n) { people.push({ id: addTo.qid, name: n }); wire('parent', how.type.value, addTo.qid, id); if (how.wed.checked) wire('partner', 'married', P, addTo.qid); }
  }
  if (rel === 'partner') { wire('partner', how.type.value, id, P); if (how.type.value !== 'former') links[links.length - 1].day = how.day.get(); for (const [c, t] of how.kids) if (t.checked) wire('parent', 'birth', P, c); }
  if (rel === 'sibling') {
    if (how.shared) { const s = how.shared.filter(([, t]) => t.checked); if (!s.length) { err('Pick at least one parent they share.'); return; } for (const [p] of s) wire('parent', 'birth', p, P); }
    else {
      const his = picked ? F.own(T.par.get(picked)) : [], n = how.parent.value.trim();
      if (his.length) his.forEach((p) => wire('parent', 'birth', p.id, id));
      else { people.push({ id: addTo.qid, name: n || ('Parent of ' + per(id).name).slice(0, 60) }); wire('parent', 'birth', addTo.qid, id); wire('parent', 'birth', addTo.qid, P); }
    }
  }
  const also = !picked && (rel === 'child' || rel === 'sibling') ? more() : [];   // the others get the same parents
  const theirs = links.filter((l) => l.kind === 'parent' && l.b === P); for (const x of also) { people.push(x); theirs.forEach((l) => wire('parent', l.type, l.a, x.id)); }
  if (also.length && !await sameNames([{ name: f.name }, ...also].map((x) => x.name))) return;
  busy = true; err(''); $('nSave').disabled = true; $('nSave').textContent = 'Saving…'; let saved = false, side = 0;
  try {
    needToken();
    if (edit) { await call({ action: 'person_save', id, person: f }); const days = annIn.filter(([, x, was]) => x.get() !== was).map(([l, x]) => ({ id: l, day: x.get() })); if (days.length) await call({ action: 'dates_save', links: days }); } else ({ side } = await call({ action: 'tree_add', people, links, ...((data.me || data.admin) && { seen: whoNow() }) }));
    saved = true;
    const who = edit ? id : P;
    if (!picked && pPhoto) { if (pPhoto.blob) await call({ action: 'person_photo', id: who }, pPhoto.blob); else if (edit && edit.photo) await call({ action: 'person_photo_delete', id }); }
    $('nDlg').close(); await load(true); toast(edit ? 'Saved.' : (picked ? 'Connected.' : also.length ? also.length + 1 + ' people are on the tree.' : f.name + ' is on the tree.') + (side && whoNow() !== 'me' ? ' Only their side of the family can see them.' : ''));
    if (!edit) showPerson(id && rel !== 'loose' ? id : who);
  } catch (e) {
    err(saved ? 'They were saved, but the photo didn’t go through. ' + e.message + ' Tap Save to try again.' : e.message);
  }
  busy = false; $('nSave').disabled = false; $('nSave').textContent = 'Save';
};

// ---- who can see someone
const MAIN = () => FamilyKin.main(FamilyKin.graph(data.people, data.links), data.people[0].id);
const WHO = { auto: ['Only their side of the family', 'Their relatives, and those people’s husbands and wives'], '': ['Everyone in the family', 'Anyone with the family link or password'], me: ['Only me', 'And the person who runs this book'] };
function radios(box, name, opts, value) { $(box).refill(...opts.map((v) => { const l = el('label', 'check'), c = el('input'), d = el('span', '', WHO[v][0]); c.type = 'radio'; c.name = name; c.value = v; c.checked = v === value; d.put(el('small', '', WHO[v][1])); l.put(c, d); return l; })); }
const whoNow = () => (document.querySelector('input[name=nSeen]:checked') || { value: 'auto' }).value;
function drawWho(id, rel) {   // families that married in stay with their side unless someone picks something else
  const x = id && per(id), G = FamilyKin.graph(data.people, data.links), core = data.people.length ? FamilyKin.kin(G, data.people[0].id) : new Set(), a = data.people.length ? new Set([data.people[0].id, ...G.mates.get(data.people[0].id)].flatMap((y) => [...reachBlood(G, y)])) : core;
  const out = !!id && (rel === 'parent' || rel === 'sibling' ? !a.has(id) : !core.has(id)); $('nWho').hidden = false; $('nWhoBox').hidden = $('nWhoSay').hidden = !(data.me || data.admin); $('nWhoOut').hidden = !!(data.me || data.admin) || !out; if (!(data.me || data.admin) && !out) $('nWho').hidden = true;
  radios('nWhoBox', 'nSeen', out ? ['auto', '', 'me'] : ['', 'me'], x && x.seen === 'me' ? 'me' : out ? 'auto' : '');
}
const reachBlood = (G, id) => { const up = new Set([id]), q = [id]; while (q.length) for (const y of G.up.get(q.pop())) if (!up.has(y)) { up.add(y); q.push(y); } const all = new Set(up), r = [...up]; while (r.length) for (const y of G.down.get(r.pop())) if (!all.has(y)) { all.add(y); r.push(y); } return all; };
$('nSign').onclick = () => { $('nDlg').close(); openAccount(); };
let seenFor = null;
function openSeenBy(id) {
  const p = per(id), G = FamilyKin.graph(data.people, data.links), main = MAIN(), side = main.has(id) ? [] : [...reachBlood(G, id)].flatMap((x) => [x, ...G.mates.get(x)]).filter((x, i, l) => l.indexOf(x) === i && !main.has(x) && per(x).may);
  seenFor = { id, side: [...new Set([id, ...side])] }; $('vH').textContent = 'Who can see ' + p.name + '?'; $('vErr').textContent = '';
  radios('vBox', 'vSeen', [...(p.seen === 'side' || !main.has(id) ? ['auto'] : []), ...(p.may > 1 ? ['', 'me'] : [])], p.seen === 'side' ? 'auto' : p.seen || (p.may > 1 ? '' : 'auto'));
  $('vAllBox').hidden = seenFor.side.length < 2; $('vAll').checked = false; $('vAllN').textContent = ' Do the same for their whole side (' + seenFor.side.length + ' people)'; $('person').close(); $('seenBy').showModal();
}
$('vX').onclick = () => $('seenBy').close();
$('seenBy').querySelector('form').onsubmit = async (ev) => {
  ev.preventDefault(); if ($('vGo').disabled) return; const v = (document.querySelector('input[name=vSeen]:checked') || {}).value, all = $('vAll').checked && !$('vAllBox').hidden, ids = !all ? [seenFor.id] : seenFor.side.filter((x) => v === 'auto' || per(x).may > 1);
  $('vGo').disabled = true; try { await call({ action: 'seen_save', ids, seen: v === 'auto' ? 'side' : v }); $('seenBy').close(); await load(true); toast(ids.length > 1 ? 'Saved for ' + ids.length + ' people.' : 'Saved.'); if (T.by.has(seenFor.id)) showPerson(seenFor.id); } catch (e) { $('vErr').textContent = e.message; } $('vGo').disabled = false;
};

// ---- exporting
async function photosInside(X) {   // the picture has to carry its photos with it
  const m = new Map();
  await Promise.all([...X.by.values()].filter((p) => p.photo).map(async (p) => {
    try { const b = await (await fetch(p.photo)).blob(); m.set(p.id, await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); })); } catch { /* shows their initials instead */ }
  }));
  return m;
}
const treeTitle = () => 'Family tree: ' + data.book.title;
const outTitle = () => part && part.who ? partTitle(part) : treeTitle(), outName = () => part && part.who ? partTitle(part).normalize('NFD').replace(/[^\p{L}\p{N} ]/gu, '').trim().replace(/\s+/g, '-').toLowerCase() : 'family-tree';
async function treeSvg(X = S) { const ph = await photosInside(X); return F.svg(X, F.layout(X), { start: X.by.has(data.people[0].id) ? data.people[0].id : part && part.who, title: X === T ? treeTitle() : outTitle(), photo: (p) => ph.get(p.id), clip: 'x' }); }
function give(blob, name) { const a = el('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
async function exporting(b, f) { const t = b.textContent; b.disabled = true; b.textContent = 'Getting it ready…'; $('eErr').textContent = ''; try { await f(); } catch { $('eErr').textContent = 'That didn’t work. Please try again.'; } b.disabled = false; b.textContent = t; }
$('tExport').onclick = () => { $('eErr').textContent = ''; const n = part ? 0 : F.layout(T).loose.length; $('eWhat').textContent = part ? (part.who ? partTitle(part) + ': ' : 'Only the part you’re looking at: ') + S.by.size + ' of ' + data.people.length + ' people.' + (S.by.size && [...S.by.values()].some((p) => p.seen) ? ' It includes people not everyone in the family can see.' : '') : 'The whole tree: ' + data.people.length + ' people.'; $('eAll').hidden = !part; $('ePart').textContent = part ? 'Change part' : 'Choose just a part'; $('eLoose').hidden = !n; $('eLoose').textContent = n + (n === 1 ? ' person isn’t' : ' people aren’t') + ' connected yet, so they won’t be in the picture.'; $('export').showModal(); };
$('eX').onclick = () => $('export').close();
$('ePng').onclick = () => exporting($('ePng'), async () => {
  const s = await treeSvg(), im = new Image(), u = URL.createObjectURL(new Blob([s], { type: 'image/svg+xml' }));
  try {
    im.src = u; await im.decode();
    const w = im.naturalWidth, h = im.naturalHeight, z = Math.min(3, Math.sqrt(16e6 / (w * h)), 8000 / Math.max(w, h)), c = el('canvas');   // phones can't make bigger pictures
    c.width = Math.floor(w * z); c.height = Math.floor(h * z); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const b = await new Promise((r) => c.toBlob(r, 'image/png')); if (!b) throw 0;
    give(b, outName() + '.png'); toast('The picture is in your downloads.');
  } finally { URL.revokeObjectURL(u); }
});
$('ePdf').onclick = () => exporting($('ePdf'), async () => {
  $('treeSheet').innerHTML = await treeSvg(); const l = $('treeSheet').firstChild, wide = +l.getAttribute('width') > +l.getAttribute('height');
  await Promise.all([...l.querySelectorAll('image')].map((i) => { const x = new Image(); x.src = i.getAttribute('href'); return x.decode().catch(() => {}); }));
  l.removeAttribute('width'); l.removeAttribute('height');
  const st = el('style', '', '@page{size:' + (wide ? 'landscape' : 'portrait') + ';margin:10mm}'); document.head.put(st); document.body.classList.add('treeSheet');
  window.addEventListener('afterprint', () => { st.remove(); document.body.classList.remove('treeSheet'); $('treeSheet').refill(); }, { once: true });
  $('export').close(); window.print();
});
$('eGed').onclick = () => exporting($('eGed'), async () => { give(new Blob([F.gedcom(S, outTitle())], { type: 'application/octet-stream' }), outName() + '.ged'); toast('The file is in your downloads.'); });
// for the full backup
window.treeFiles = async () => { if (!data.people.length) return []; const t = new TextEncoder(); return [{ name: 'family-tree.svg', bytes: t.encode(await treeSvg(T)) }, { name: 'family-tree.ged', bytes: t.encode(F.gedcom(T, treeTitle())) }, { name: 'family-dates.ics', bytes: t.encode(D.ics(treeTitle(), D.dates(data.people, data.links), today())) }]; };
