'use strict';
// 🔔 Accounts for this book (a name and a password) and alerts about family dates. Uses familyui.js and ownerui.js.
{   // its own names, so they can't clash with the other files
const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || /Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1;
const inApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const mySub = async () => { if (!canPush()) return null; const r = await navigator.serviceWorker.getRegistration('./'); return r ? r.pushManager.getSubscription() : null; };
let making = false, prefs = null, saved = '';
const DEFAULTS = { birthday: true, anniversary: true, yahrzeit: true, memory: false, all: false, when: [0], hour: 9, who: [] };
const myZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } };

window.onAccount = () => {   // after every load
  $('calBtn').hidden = !data.people.length; $('calBtn').lastChild.textContent = data.fam ? 'Calendar' : 'Family sign-in';
  $('acctBtn').hidden = !data.people.length || !data.fam; $('acctBtn').textContent = data.me ? 'Hi, ' + data.me.name.split(' ')[0] + '. My account' : 'Get alerts for family dates';
  $('cAlert').textContent = data.me ? 'My alerts' : 'Get alerts';
  if (acct && !data.me && data.fam) { acct = ''; store.set(k + '.acct', null); }   // signed out from somewhere else
  $('acctOwn').hidden = !(data.accounts && data.accounts.length); if (data.accounts) $('acctOwn').textContent = 'Family accounts (' + data.accounts.length + ')';
};
window.openCalendar = () => { if (!data.fam) return openAccount(); if (!T) return; drawCal(); if (!$('cal').open) $('cal').showModal(); $('cal').scrollTop = 0; };
$('calBtn').onclick = openCalendar; $('acctBtn').onclick = () => openAccount(); $('cAlert').onclick = () => { $('cal').close(); openAccount(); };
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'calendar' && data) openCalendar(); });

// ---- signing in
function openAccount(make) {
  $('acErr').textContent = $('apErr').textContent = ''; making = make !== undefined ? make : data.fam && !data.me && !store.get(k + '.had');
  if (data.me) { prefs = structuredClone({ ...DEFAULTS, ...data.me.prefs }); saved = JSON.stringify(prefs); $('acPwBox').open = false; $('acOld').value = $('acNew').value = ''; }
  picking = false; drawAccount(); if (!$('acct').open) $('acct').showModal(); $('acct').scrollTop = 0;
}
function drawAccount() {
  const me = data.me; $('acOut').hidden = !!me; $('acIn').hidden = !me; $('acH').textContent = me ? 'My account' : making ? 'Make an account' : 'Sign in';
  if (me) { $('acWho').textContent = 'Signed in as ' + me.name + '.'; drawMe(); drawPrefs(); drawPhone(); return; }
  $('acSay').textContent = making ? 'Get alerts for birthdays, anniversaries and yahrzeits, and add your own side of the family for just that side to see.' : 'Use the name and password you chose here.';
  $('acLocked').hidden = data.fam || !making; $('acForm').hidden = !data.fam && making; $('acUnlock').hidden = !data.book.hasPass;
  $('acPass').autocomplete = making ? 'new-password' : 'current-password'; $('acTip').hidden = !making; $('acGo').textContent = making ? 'Make my account' : 'Sign in'; $('acSwap').textContent = making ? 'I already have one' : 'Make an account'; $('acForgot').hidden = making;
}
$('acSwap').onclick = () => openAccount(!making); $('acUnlock').onclick = () => { $('acct').close(); openLock(); };
$('acSee').onchange = () => { $('acPass').type = $('acSee').checked ? 'text' : 'password'; };
$('acForm').onsubmit = async (ev) => {
  ev.preventDefault(); if ($('acGo').disabled) return; const name = $('acName').value.trim(), password = $('acPass').value;
  if (!name || !password.trim()) { $('acErr').textContent = 'Please fill in your name and a password.'; return; }
  $('acGo').disabled = true; $('acErr').textContent = '';
  try {
    const r = await call(making ? { action: 'account_new', name, password, prefs: { ...DEFAULTS, tz: myZone() } } : { action: 'account_in', name, password });
    acct = r.acct; store.set(k + '.acct', acct); store.set(k + '.had', 1); if (r.fam) { fam = r.fam; store.set(k + '.fam', fam); }
    $('acPass').value = ''; const was = making && meId(); await load(true); if (was && !data.me.person) await setMe(was); openAccount();
  } catch (e) { $('acErr').textContent = e.message; }
  $('acGo').disabled = false;
};

// ---- who they are on the tree, and their own side of the family
function drawMe() {
  const me = data.me, p = me.person && per(me.person); $('acMeSay').textContent = !p ? 'Say which one is you. The tree, the calendar and your alerts then start with your own family.' : me.ok ? 'You’re ' + p.name + ' on the tree. You can see your private side of the family, and add to it.' : 'You’re ' + p.name + ' on the tree. The person who runs this book still needs to confirm it. Then you’ll see the private people on your side.';
  $('acMe').textContent = p ? 'That’s not me' : 'Find me on the tree'; $('acMe').className = p ? '' : 'main'; $('acImp').hidden = !me.ok;
}
$('acMe').onclick = async () => { const id = await chooseMe(); if (id === undefined || !data.me) return; drawMe(); drawPrefs(); };

// ---- what to be alerted about
const KINDS2 = { birthday: 'Birthdays', anniversary: 'Anniversaries', yahrzeit: 'Yahrzeits', memory: 'Birthdays and anniversaries of those who passed away' }, WHEN = [[0, 'On the day'], [1, 'The day before'], [7, 'A week before']];
function drawPrefs() {
  const tick = (label, on, f, ic) => { const l = el('label', 'check'), c = el('input'), s = el('span'); c.type = 'checkbox'; c.checked = on; c.onchange = () => { f(c.checked); changed(); }; if (ic) s.innerHTML = ic; s.put(' ' + label); l.put(c, s); return l; };
  $('apKinds').refill(...Object.entries(KINDS2).map(([v, t]) => tick(t, prefs[v], (on) => { prefs[v] = on; }, ICON[v])));
  $('apWhen').refill(...WHEN.map(([n, t]) => tick(t, prefs.when.includes(n), (on) => { prefs.when = on ? [...prefs.when, n].sort() : prefs.when.filter((x) => x !== n); })));
  if (!$('apHour').children.length) for (let h = 5; h <= 21; h++) $('apHour').put(new Option((h % 12 || 12) + (h < 12 ? ' in the morning' : h < 17 ? ' in the afternoon' : ' in the evening'), h));
  $('apHour').value = String(prefs.hour);
  prefs.who = prefs.who.filter((w) => T.by.has(w.id)); const me = !!data.me.person, how = prefs.who.length || picking ? 'who' : prefs.all || !me ? 'all' : 'mine';
  $('apScope').refill(new Option(me ? 'My family' : 'My family (first say which one is you)', 'mine'), new Option('Everyone on the tree', 'all'), new Option('Only people I pick', 'who')); $('apScope').options[0].disabled = !me; $('apScope').value = how; $('apWho').hidden = $('apAdd').hidden = how !== 'who';
  $('apWho').refill(...(prefs.who.length ? prefs.who.map((w) => {
    const d = el('div', 'orow'), n = el('strong', '', per(w.id).name), s = el('select'), x = el('button', '', '×'); s.put(new Option('With family', '1'), new Option('Just them', '')); s.value = w.family ? '1' : ''; s.setAttribute('aria-label', 'Who to include with ' + per(w.id).name);
    s.onchange = () => { w.family = !!s.value; changed(); }; x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + per(w.id).name); x.onclick = () => { prefs.who = prefs.who.filter((y) => y !== w); drawPrefs(); }; d.put(n, s, x); return d;
  }) : [el('p', 'soft', 'Nobody picked yet.')])); $('apAdd').textContent = prefs.who.length ? 'Add someone else' : 'Pick someone'; changed();
}
const nowPrefs = () => ({ ...prefs, tz: myZone() || prefs.tz });
function changed() {
  const none = !Object.keys(KINDS2).some((x) => prefs[x]), when = !prefs.when.length; $('apErr').textContent = none ? 'With nothing ticked, you won’t get any alerts.' : when ? 'Please pick at least one time.' : picking && !prefs.who.length ? 'Please pick at least one person.' : '';
  $('apSave').disabled = when || picking && !prefs.who.length || JSON.stringify(prefs) === saved;
}
$('apHour').onchange = () => { prefs.hour = +$('apHour').value; changed(); };
$('apAdd').onclick = async () => { const have = new Set(prefs.who.map((w) => w.id)), id = await choose('Whose dates?', data.people.map((p) => p.id).filter((x) => !have.has(x)), ''); if (!id) return; prefs.who = [...prefs.who, { id, family: true }]; drawPrefs(); };
let picking = false; $('apScope').onchange = () => { const v = $('apScope').value; picking = v === 'who'; prefs.all = v === 'all'; if (v !== 'who') prefs.who = []; drawPrefs(); };
$('apSave').onclick = async () => { $('apSave').disabled = true; try { await call({ action: 'account_prefs', prefs: nowPrefs() }); saved = JSON.stringify(prefs); data.me.prefs = structuredClone(prefs); toast('Your choices are saved.'); } catch (e) { $('apErr').textContent = e.message; $('apSave').disabled = false; } };
async function leaveAccount() { if (data.me && !$('acIn').hidden && JSON.stringify(prefs) !== saved && !await ask('Leave without saving?', 'Your new choices won’t be kept.', 'Leave')) return; $('acct').close(); }
$('acX').onclick = leaveAccount; $('acct').addEventListener('cancel', (e) => { if (e.target !== $('acct')) return; e.preventDefault(); leaveAccount(); });
$('acct').addEventListener('close', (e) => { if (e.target === $('acct')) history.replaceState(history.state, '', link()); });

// ---- alerts on this phone or computer
async function drawPhone() {
  const sub = await mySub().catch(() => null), on = !!sub && Notification.permission === 'granted', box = $('acPhone'), p = (t) => el('p', '', t), btn = (t, f, c) => { const b = el('button', c || '', t); b.type = 'button'; b.onclick = () => f(b); return b; }, row = (...b) => { const r = el('div', 'row'); r.put(...b); return r; }; if (!data.me) return;
  box.classList.toggle('on', on);
  if (on) { const h = el('strong', '', 'Alerts are on for this ' + thing() + '.'); box.refill(h, row(btn('Send me a test', testAlert), btn('Turn off here', phoneOff))); keepDevice(sub).catch(() => {}); return; }
  if (canPush() && Notification.permission === 'denied') { box.refill(el('strong', '', 'Notifications are blocked for this site.'), p(apple ? 'On your ' + thing() + ', open Settings, tap Notifications, find this app and allow them. Then come back here.' : 'Allow notifications for this site in your browser’s settings, then come back here.')); return; }
  if (canPush()) { box.refill(el('strong', '', 'Alerts are off on this ' + thing() + '.'), row(btn('Turn on alerts here', phoneOn, 'main'))); return; }
  if (apple && !inApp()) {   // Apple only allows notifications from a page that was added to the Home Screen
    const ol = el('ol'); for (const t of ['Tap the Share button (a square with an arrow). You may need to tap the three dots first.', 'Tap “Add to Home Screen”, then “Add”.', 'Open the book from its new icon, tap “My account” and turn alerts on.']) ol.put(el('li', '', t));
    box.refill(el('strong', '', 'One more step for alerts on this ' + thing()), p('Apple only allows them from an icon on your Home Screen. In Safari:'), ol); history.replaceState(history.state, '', link('&in=' + acct)); return;   // so the new icon opens already signed in
  }
  box.refill(el('strong', '', 'This browser can’t show alerts.'), p(apple ? 'Update your ' + thing() + ' in Settings, General, Software Update, then try again.' : 'Try Chrome, Edge, Firefox or Safari.'));
}
const thing = () => apple ? (/iPhone/.test(navigator.userAgent) ? 'iPhone' : 'iPad') : /Android/.test(navigator.userAgent) ? 'phone' : 'computer';
const keepDevice = (sub) => { const j = sub.toJSON(); return call({ action: 'device_add', sub: { endpoint: j.endpoint, p256dh: j.keys.p256dh.replace(/=+$/, ''), auth: j.keys.auth.replace(/=+$/, '') } }); };
async function phoneOn(b) {
  b.disabled = true; $('acPhErr').textContent = '';
  try {
    if (await Notification.requestPermission() !== 'granted') { drawPhone(); return; }
    await navigator.serviceWorker.register('./sw.js', { scope: './' }); const r = await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(data.me.push.replace(/-/g, '+').replace(/_/g, '/') + '='), (c) => c.charCodeAt(0));
    let s = await r.pushManager.getSubscription(); const same = s && s.options.applicationServerKey && String(new Uint8Array(s.options.applicationServerKey)) === String(key); if (s && !same) { await s.unsubscribe(); s = null; }
    s = s || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    try { await keepDevice(s); } catch (e) { await s.unsubscribe().catch(() => {}); throw e; }
    if (JSON.stringify(nowPrefs()) !== JSON.stringify(data.me.prefs)) await call({ action: 'account_prefs', prefs: { ...data.me.prefs, tz: myZone() } });
    toast('Alerts are on.');
  } catch (e) { console.warn(e); $('acPhErr').textContent = e.code ? e.message : 'That didn’t work. Please check your connection and try again.'; }
  drawPhone();
}
async function phoneOff(b) { b.disabled = true; try { const s = await mySub(); if (s) { await call({ action: 'device_off', endpoint: s.endpoint }); await s.unsubscribe(); } toast('Alerts are off here.'); } catch (e) { $('acPhErr').textContent = e.message; } drawPhone(); }
async function testAlert(b) { b.disabled = true; $('acPhErr').textContent = ''; try { const { sent } = await call({ action: 'device_test' }); sent ? toast('Sent. It should show up in a moment.') : $('acPhErr').textContent = 'It couldn’t be sent. Turn alerts off and on again here.'; } catch (e) { $('acPhErr').textContent = e.message; } b.disabled = false; }

// ---- password, signing out, deleting
$('acPw').onclick = async () => { const b = $('acPw'); b.disabled = true; $('acPwErr').textContent = ''; try { await call({ action: 'account_password', old: $('acOld').value, password: $('acNew').value }); $('acOld').value = $('acNew').value = ''; $('acPwBox').open = false; toast('Your password is changed.'); } catch (e) { $('acPwErr').textContent = e.message; } b.disabled = false; };
async function forget(action) {
  const s = await mySub().catch(() => null); await call({ action, endpoint: s ? s.endpoint : undefined }); if (s) await s.unsubscribe().catch(() => {});
  acct = ''; store.set(k + '.acct', null); if (action === 'account_delete') store.set(k + '.had', null); $('acct').close(); await load(true);
}
$('acBye').onclick = async () => { if (!await ask('Sign out?', 'Alerts stop on this ' + thing() + '. Your choices are kept for when you sign in again.', 'Sign out')) return; try { await forget('account_out'); toast('Signed out.'); } catch (e) { $('acPwErr').textContent = e.message; } };
$('acGone').onclick = async () => { if (!await ask('Delete your account?', 'Your alerts stop everywhere. The memories you wrote and the family tree stay as they are. People you kept to yourself can then only be seen by the person who runs this book.', 'Delete my account')) return; try { await forget('account_delete'); toast('Your account is deleted.'); } catch (e) { $('acPwErr').textContent = e.message; } };

// ---- the owner's list
function drawPeople() {
  $('ppList').refill(...(data.accounts || []).map((a) => {
    const d = el('div', 'fix'), r = el('div', 'row'), re = el('button', '', 'New password'), rm = el('button', 'bad', 'Remove'); re.type = rm.type = 'button'; d.put(el('strong', '', a.name), el('p', 'soft', a.devices ? 'Alerts on ' + a.devices + (a.devices === 1 ? ' device' : ' devices') : 'Alerts not turned on'));
    const at = a.person && per(a.person), is = el('button', '', at ? 'Someone else on the tree' : 'Who are they on the tree?'), yes = at && !a.ok && el('button', 'main', 'Yes, that’s them'); is.type = 'button'; d.put(el('p', '', !at ? 'Hasn’t said who they are on the tree.' : a.ok ? 'On the tree: ' + at.name + '.' : 'Says they’re ' + at.name + ' (' + hint(a.person) + '). Is that right?'));
    const say = async (person) => { try { await call({ action: 'account_is', id: a.id, person }); await load(true); drawPeople(); toast('Saved.'); } catch (e) { toast(e.message); } };
    is.onclick = async () => { const id = await choose('Who is ' + a.name + '?', data.people.map((p) => p.id), 'Not on the tree'); if (id !== undefined) say(id || null); }; if (yes) { yes.type = 'button'; yes.onclick = () => say(a.person); r.put(yes); } r.put(is);
    re.onclick = async () => { if (!await ask('Give ' + a.name + ' a new password?', 'Do this if they forgot theirs. The old one stops working and they’ll need to sign in again.', 'Make a new one')) return; try { const { code } = await call({ action: 'account_reset', id: a.id }); await ask('New password for ' + a.name, code + '\n\nTell them this now. It isn’t shown again. They can change it after signing in.', 'Done'); } catch (e) { toast(e.message); } };
    rm.onclick = async () => { if (!await ask('Remove ' + a.name + '’s account?', 'Their alerts stop. If they still have the family link, they can make a new one.', 'Remove')) return; try { await call({ action: 'account_remove', id: a.id }); await load(true); drawPeople(); if (!data.accounts.length) $('people').close(); } catch (e) { toast(e.message); } };
    r.put(re, rm); d.put(r); return d;
  }));
}
$('acctOwn').onclick = () => { drawPeople(); $('people').showModal(); }; $('ppX').onclick = () => $('people').close();
if (data) { tryPart(window.onAccount); if (openFirst) { openFirst = ''; tryPart(openCalendar); } }
}
