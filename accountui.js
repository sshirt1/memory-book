'use strict';
// 🔔 Accounts for this book (a name and a password) and alerts about family dates. Uses familyui.js and ownerui.js.
{   // its own names, so they can't clash with the other files
const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || /Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1;
const inApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const mySub = async () => { if (!canPush()) return null; const r = await navigator.serviceWorker.getRegistration('./'); return r ? r.pushManager.getSubscription() : null; };
let making = false, prefs = null, saved = '';
const DEFAULTS = { birthday: true, anniversary: true, yahrzeit: true, memory: false, when: [0], hour: 9, who: [] };
const myZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } };

window.onAccount = () => {   // after every load
  $('calBtn').hidden = !data.people.length; $('calBtn').lastChild.textContent = data.fam ? 'Calendar' : 'Family sign-in';
  $('acctBtn').hidden = !data.people.length || !data.fam; $('acctBtn').textContent = data.me ? 'Hi, ' + data.me.name.split(' ')[0] + '. My alerts' : 'Get alerts for family dates';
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
  drawAccount(); if (!$('acct').open) $('acct').showModal(); $('acct').scrollTop = 0;
}
function drawAccount() {
  const me = data.me; $('acOut').hidden = !!me; $('acIn').hidden = !me; $('acH').textContent = me ? 'My alerts' : making ? 'Make an account' : 'Sign in';
  if (me) { $('acWho').textContent = 'Signed in as ' + me.name + '.'; drawPrefs(); drawPhone(); return; }
  $('acSay').textContent = making ? 'Get alerts on your phone for birthdays, anniversaries and yahrzeits. You choose which ones.' : 'Use the name and password you chose here.';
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
    $('acPass').value = ''; await load(true); openAccount();
  } catch (e) { $('acErr').textContent = e.message; }
  $('acGo').disabled = false;
};

// ---- what to be alerted about
const KINDS2 = { birthday: 'Birthdays', anniversary: 'Anniversaries', yahrzeit: 'Yahrzeits', memory: 'Birthdays and anniversaries of those who passed away' }, WHEN = [[0, 'On the day'], [1, 'The day before'], [7, 'A week before']];
function drawPrefs() {
  const tick = (label, on, f, ic) => { const l = el('label', 'check'), c = el('input'), s = el('span'); c.type = 'checkbox'; c.checked = on; c.onchange = () => { f(c.checked); changed(); }; if (ic) s.innerHTML = ic; s.put(' ' + label); l.put(c, s); return l; };
  $('apKinds').refill(...Object.entries(KINDS2).map(([v, t]) => tick(t, prefs[v], (on) => { prefs[v] = on; }, ICON[v])));
  $('apWhen').refill(...WHEN.map(([n, t]) => tick(t, prefs.when.includes(n), (on) => { prefs.when = on ? [...prefs.when, n].sort() : prefs.when.filter((x) => x !== n); })));
  if (!$('apHour').children.length) for (let h = 5; h <= 21; h++) $('apHour').put(new Option((h % 12 || 12) + (h < 12 ? ' in the morning' : h < 17 ? ' in the afternoon' : ' in the evening'), h));
  $('apHour').value = String(prefs.hour);
  prefs.who = prefs.who.filter((w) => T.by.has(w.id));
  $('apWho').refill(...(prefs.who.length ? prefs.who.map((w) => {
    const d = el('div', 'orow'), n = el('strong', '', per(w.id).name), s = el('select'), x = el('button', '', '×'); s.put(new Option('With family', '1'), new Option('Just them', '')); s.value = w.family ? '1' : ''; s.setAttribute('aria-label', 'Who to include with ' + per(w.id).name);
    s.onchange = () => { w.family = !!s.value; changed(); }; x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + per(w.id).name); x.onclick = () => { prefs.who = prefs.who.filter((y) => y !== w); drawPrefs(); }; d.put(n, s, x); return d;
  }) : [el('p', 'soft', 'Everyone on the tree.')])); $('apAdd').textContent = prefs.who.length ? 'Add someone else' : 'Only certain people'; changed();
}
const nowPrefs = () => ({ ...prefs, tz: myZone() || prefs.tz });
function changed() {
  const none = !Object.keys(KINDS2).some((x) => prefs[x]), when = !prefs.when.length; $('apErr').textContent = none ? 'With nothing ticked, you won’t get any alerts.' : when ? 'Please pick at least one time.' : '';
  $('apSave').disabled = when || JSON.stringify(prefs) === saved;
}
$('apHour').onchange = () => { prefs.hour = +$('apHour').value; changed(); };
$('apAdd').onclick = async () => { const have = new Set(prefs.who.map((w) => w.id)), id = await choose('Whose dates?', data.people.map((p) => p.id).filter((x) => !have.has(x)), prefs.who.length ? 'Everyone on the tree' : ''); if (id === undefined) return; prefs.who = id ? [...prefs.who, { id, family: true }] : []; drawPrefs(); };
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
    const ol = el('ol'); for (const t of ['Tap the Share button (a square with an arrow). You may need to tap the three dots first.', 'Tap “Add to Home Screen”, then “Add”.', 'Open the book from its new icon, tap “My alerts” and turn alerts on.']) ol.put(el('li', '', t));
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
$('acGone').onclick = async () => { if (!await ask('Delete your account?', 'Your alerts stop everywhere. The memories you wrote and the family tree stay as they are.', 'Delete my account')) return; try { await forget('account_delete'); toast('Your account is deleted.'); } catch (e) { $('acPwErr').textContent = e.message; } };

// ---- the owner's list
function drawPeople() {
  $('ppList').refill(...(data.accounts || []).map((a) => {
    const d = el('div', 'fix'), r = el('div', 'row'), re = el('button', '', 'New password'), rm = el('button', 'bad', 'Remove'); re.type = rm.type = 'button'; d.put(el('strong', '', a.name), el('p', 'soft', a.devices ? 'Alerts on ' + a.devices + (a.devices === 1 ? ' device' : ' devices') : 'Alerts not turned on'));
    re.onclick = async () => { if (!await ask('Give ' + a.name + ' a new password?', 'Do this if they forgot theirs. The old one stops working and they’ll need to sign in again.', 'Make a new one')) return; try { const { code } = await call({ action: 'account_reset', id: a.id }); await ask('New password for ' + a.name, code + '\n\nTell them this now. It isn’t shown again. They can change it after signing in.', 'Done'); } catch (e) { toast(e.message); } };
    rm.onclick = async () => { if (!await ask('Remove ' + a.name + '’s account?', 'Their alerts stop. If they still have the family link, they can make a new one.', 'Remove')) return; try { await call({ action: 'account_remove', id: a.id }); await load(true); drawPeople(); if (!data.accounts.length) $('people').close(); } catch (e) { toast(e.message); } };
    r.put(re, rm); d.put(r); return d;
  }));
}
$('acctOwn').onclick = () => { drawPeople(); $('people').showModal(); }; $('ppX').onclick = () => $('people').close();
if (data) { tryPart(window.onAccount); if (openFirst) { openFirst = ''; tryPart(openCalendar); } }
}
