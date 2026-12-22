'use strict';
// 🔒 Unlocking the family tree, the owner's family link and password, and importing a family tree file. Uses treeui.js, familyui.js and gedcom.js.
const famUrl = (key) => link('&fam=' + key);
function openLockDone() { openTree(); if (!data.fam) toast('This family link doesn’t work anymore. Please ask for the new one.'); }
function openLock() {
  $('lSay').textContent = data.book.hasPass ? 'Photos, dates and stories on the tree are for the family.' : 'Photos, dates and stories on the tree are for the family. Please ask the person who runs this book for the family link.';
  $('lBox').hidden = $('lGo').hidden = !data.book.hasPass; $('lPass').value = ''; $('lErr').textContent = ''; $('lSee').checked = false; $('lPass').type = 'password'; $('lock').showModal();
}
$('tLock').onclick = openLock; $('lX').onclick = () => $('lock').close(); $('lSee').onchange = () => { $('lPass').type = $('lSee').checked ? 'text' : 'password'; };
$('lock').querySelector('form').onsubmit = async (ev) => {
  ev.preventDefault(); if (!$('lPass').value.trim() || $('lGo').disabled) return; $('lGo').disabled = true; $('lErr').textContent = '';
  try { fam = (await call({ action: 'unlock', password: $('lPass').value })).fam; store.set(k + '.fam', fam); const was = chosen; $('lock').close(); await load(true); toast('Unlocked. This phone will remember it.'); if (was) showPerson(was); } catch (e) { $('lErr').textContent = e.message; }
  $('lGo').disabled = false;
};

// ---- the owner's side
const drawFam = () => { $('faNow').textContent = data.book.hasPass ? '(one is set)' : '(none yet)'; $('faOff').hidden = !data.book.hasPass; };
$('famBtn').onclick = () => { $('faPass').value = ''; $('faErr').textContent = ''; drawFam(); $('fam').showModal(); };
$('faX').onclick = () => $('fam').close();
$('faCopy').onclick = async () => { try { await navigator.clipboard.writeText(famUrl(data.book.fam)); toast('Copied. Send it to family only.'); } catch { await ask('The family link', famUrl(data.book.fam), 'Done'); } };
async function savePass(password) { $('faErr').textContent = ''; try { await call({ action: 'family_password', password }); await load(true); $('faPass').value = ''; drawFam(); toast(password ? 'The password is saved.' : 'Password removed. Only the family link opens the tree now.'); } catch (e) { $('faErr').textContent = e.message; } }
$('fam').querySelector('form').onsubmit = (ev) => { ev.preventDefault(); const p = $('faPass').value.trim(); if (!p) { $('faErr').textContent = 'Please type a password.'; return; } savePass(p); };
$('faOff').onclick = () => savePass('');
$('faNew').onclick = async () => {
  if (!await ask('Lock everyone out?', 'The family link you sent, every phone that was unlocked and every family account stop working, and calendars people added stop updating. Accounts work again for anyone you give the new link. You’ll get a new link to send. The password stays the same unless you change it too.', 'Lock everyone out')) return;
  try { await call({ action: 'family_reset' }); await load(true); toast('Done. Copy the new family link to send it.'); } catch (e) { $('faErr').textContent = e.message; }
};

// ---- importing
let imp = null;   // { file, same: Map(file id → tree id or null), sure, ids, off: Set, noHeb: Set }
async function unzip(buf) {   // Ancestry hands out a .zip: take the first .ged inside
  const b = new Uint8Array(buf), v = new DataView(buf); if (b.length < 4 || v.getUint32(0, true) !== 0x04034b50) return b;
  let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('zip');
  for (let i = v.getUint16(e + 10, true), at = v.getUint32(e + 16, true); i--;) {
    const how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), big = v.getUint32(at + 24, true), n = v.getUint16(at + 28, true), name = new TextDecoder().decode(b.slice(at + 46, at + 46 + n)), off = v.getUint32(at + 42, true);
    if (/\.ged(com)?$/i.test(name) && !name.startsWith('__MACOSX')) {
      if (big > 40e6) throw new Error('big'); const from = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), part = b.slice(from, from + size);
      return how === 0 ? part : new Uint8Array(await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    }
    at += 46 + n + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  throw new Error('zip');
}
const decode = (b) => b[0] === 0xff && b[1] === 0xfe ? new TextDecoder('utf-16le').decode(b) : b[0] === 0xfe && b[1] === 0xff ? new TextDecoder('utf-16be').decode(b) : (() => { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); } })();
$('impBtn').onclick = $('acImp').onclick = () => { imp = null; $('iStart').hidden = false; $('iLook').hidden = $('iGo').hidden = true; $('iErr').textContent = ''; $('imp').showModal(); };
$('iPick').onclick = () => $('iFile').click();
$('iFile').onchange = async () => {
  const f = $('iFile').files[0]; $('iFile').value = ''; if (!f) return; $('iErr').textContent = '';
  try {
    if (f.size > 40e6) throw 0; const file = FamilyImport.read(decode(await unzip(await f.arrayBuffer()))); if (!file.people.length) throw 0;
    startImport(file);
  } catch { $('iErr').textContent = 'That doesn’t look like a family tree file. It should end in .ged or .zip.'; }
};
function startImport(file) {
  const m = FamilyImport.match(file, data.people, data.links), names = new Set(data.people.map((p) => plain(p.name)));
  imp = { file, sure: new Set([...m].filter(([, x]) => x.sure).map(([id]) => id)), same: new Map([...m].map(([id, x]) => [id, x.id])), ids: new Map(file.people.map((p) => [p.id, uuid()])), off: new Set(FamilyImport.loose(file).filter((p) => names.has(plain(p.name)) && !m.has(p.id)).map((p) => p.id)), noHeb: new Set() };
  $('iStart').hidden = true; $('iLook').hidden = $('iGo').hidden = false; $('iHeb').checked = false; $('iSeen').value = 'auto'; $('iHeb').parentNode.hidden = !file.people.some((p) => p.dead !== null); drawImport(); $('imp').scrollTop = 0;
}
function planNow() {
  const same = new Map(imp.same); imp.off.forEach((id) => same.set(id, null));
  return FamilyImport.plan(imp.file, data.people, data.links, same, imp.ids, $('iHeb').checked ? new Set(imp.file.people.filter((p) => !imp.noHeb.has(p.id)).map((p) => p.id)) : new Set());
}
function drawImport() {
  const p = planNow(), fill = new Map(p.fill.map((x) => [x.id, x])), fresh = new Map(p.people.map((x) => [x.id, x])), add = (t, l) => l.length ? [el('h3', 'month', t), ...l] : [];
  const who = new Map(imp.file.people.map((x) => [x.id, x.name])), kin = (id) => { const l = imp.file.links, ps = l.filter((x) => x.kind === 'parent' && x.b === id).map((x) => who.get(x.a)), ms = l.filter((x) => x.kind === 'partner' && (x.a === id || x.b === id)).map((x) => who.get(x.a === id ? x.b : x.a)), ks = l.filter((x) => x.kind === 'parent' && x.a === id).map((x) => who.get(x.b)); return ps.length ? 'child of ' + ps.join(' and ') : ms.length ? 'with ' + ms[0] : ks.length ? 'parent of ' + ks[0] : 'not connected to anyone'; };
  const heb = (x, y) => { if (!$('iHeb').checked || x.dead === null || imp.off.has(x.id)) return ''; const l = el('label', 'check'), c = el('input'); c.type = 'checkbox'; c.checked = !imp.noHeb.has(x.id); c.onchange = () => { c.checked ? imp.noHeb.delete(x.id) : imp.noHeb.add(x.id); drawImport(); }; l.put(c, ' Yahrzeit' + (y ? ': ' + D.sayHeb(y) : '')); return l; };
  const facts = (f) => [f.name && F.years(f), f.bday && 'birthday ' + D.sayDay(f.bday), f.maiden && 'last name at birth ' + f.maiden, !f.name && (f.born || f.died) && 'years', !f.name && f.passed && 'passed away', f.note].filter(Boolean).join(', ');
  const btn = (t, f) => { const b = el('button', '', t); b.type = 'button'; b.onclick = f; return b; };
  const other = async (x) => { const free = data.people.filter((q) => ![...imp.same.values()].includes(q.id)).map((q) => q.id), id = await choose('Who is ' + x.name + '?', free, 'Someone new'); if (id === undefined) return; id ? imp.same.set(x.id, id) : imp.same.delete(x.id); imp.off.delete(x.id); imp.sure.add(x.id); drawImport(); };
  const sames = [], news = []; let check = 0;
  for (const x of imp.file.people) {
    const r = el('div', 'pair'), t = el('div'), c = el('input');
    if (imp.same.has(x.id)) {
      const f = fill.get(imp.same.get(x.id)); if (!imp.sure.has(x.id)) { r.classList.add('ask'); check++; }
      t.put(el('strong', '', x.name === per(imp.same.get(x.id)).name ? x.name : x.name + ' is ' + per(imp.same.get(x.id)).name), el('small', '', (imp.sure.has(x.id) ? '' : 'Please check this one. ') + (f && facts(f) ? 'Adds ' + facts(f) : 'Nothing to add')), heb(x, f && f.yahrzeit)); r.put(t, btn('Change', () => other(x))); imp.sure.has(x.id) ? sames.push(r) : sames.unshift(r);
    } else {
      const f = fresh.get(imp.ids.get(x.id)); c.type = 'checkbox'; c.checked = !imp.off.has(x.id); c.setAttribute('aria-label', 'Add ' + x.name); c.onchange = () => { c.checked ? imp.off.delete(x.id) : imp.off.add(x.id); drawImport(); };
      t.put(el('strong', '', x.name), el('small', '', [kin(x.id), f ? facts(f) : 'left out'].filter(Boolean).join('. ')), heb(x, f && f.yahrzeit)); r.put(c, t, btn('Already here', () => other(x))); news.push(r);
    }
  }
  const at = $('imp').scrollTop;
  $('iSum').textContent = imp.file.people.length + ' people in the file. ' + imp.same.size + ' are already on your tree and ' + p.people.length + ' are new.' + (check ? ' Please check the ' + (check === 1 ? 'one' : check) + ' marked in yellow.' : '') + (p.clash.length ? ' Some people already have two parents here, so other parents in the file are left out.' : '');
  $('iList').refill(...add('Already on your tree', sames), ...add('New people', news)); $('imp').scrollTop = at;
  $('iHebSay').hidden = !$('iHeb').checked; const work = p.people.length || p.fill.length || p.links.length || p.days.length; $('iGo').disabled = !work; $('iGo').textContent = p.people.length ? 'Import ' + p.people.length + (p.people.length === 1 ? ' person' : ' people') : 'Import'; return p;
}
$('iHeb').onchange = drawImport;
$('iX').onclick = async () => { if (busy || (imp && !await ask('Leave without importing?', 'Nothing from the file will be added.', 'Leave'))) return; $('imp').close(); };
$('imp').addEventListener('cancel', (e) => { if (e.target !== $('imp')) return; e.preventDefault(); $('iX').click(); });
$('iGo').onclick = async () => {
  if (busy || !imp) return; const p = planNow(); busy = true; $('iErr').textContent = ''; $('iGo').disabled = true; $('iGo').textContent = 'Importing…';
  try {
    needToken(); const r = await call({ action: 'tree_import', seen: $('iSeen').value, people: p.people, fill: p.fill, days: p.days, links: p.links.map((l) => ({ id: uuid(), ...l })) });
    imp = null; $('imp').close(); await load(true); if (!data.admin) { $('acct').close(); } openTree(); if (r.side || r.added > 5) wholeTree(); toast('Imported. ' + (p.people.length ? p.people.length + ' new on the tree.' : 'Your tree is up to date.'));
  } catch (e) { $('iErr').textContent = e.message; }
  busy = false; if (imp) drawImport();
};
if (data) { tryPart(window.onTree); if (famLink) { famLink = false; openLockDone(); } if (seeText) { const s = seeText; seeText = ''; openSeen(s); } }
