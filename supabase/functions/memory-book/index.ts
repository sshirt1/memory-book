// 📖 Memory book: everything the page reads or writes goes through here.
// Deploy as "memory-book" with "Verify JWT" OFF: guests have no accounts, so this function does the checking.
// Needs supabase/memory_book.sql.
//
// k      = the book's key (in the QR code): needed for everything
// tokens = secrets kept on the writer's phone: only their hash is stored, and only they can change what they added
// fam    = the family key: without it (or the owner's key) the tree is only names and who is related to whom.
//          It comes from the family link, or from the family password through 'unlock'
// acct   = the session of someone signed in to an account on this book (as good as the family key)
// Some people are only for their side of the family (memory_people.seen). EVERY action that reads or changes people goes through
// world(): someone hidden from the asker must look exactly as if they weren't there.
// admin  = the owner's key: can change, approve or remove anything, and edit the book's own settings
//
// POST JSON { action: 'list' | 'save' | 'delete' | 'photo_delete' | 'caption' | 'audio_delete' | 'heart' | 'approve' |
//             'tree_add' | 'person_save' | 'person_delete' | 'person_photo_delete' | 'link_delete' | 'person_hide' | 'dates_save' | 'tree_import' | 'unlock' | 'family_password' | 'family_reset' | 'fix' | 'fix_done' | 'tree_merge' |
//             'account_new' | 'account_in' | 'account_out' | 'account_prefs' | 'account_password' | 'account_delete' | 'account_reset' | 'account_remove' | 'account_me' | 'account_view' | 'account_is' | 'seen_save' | 'device_add' | 'device_off' | 'device_test' |
//             'book' | 'cover_delete', k, tokens, admin, ... }
// GET  ?cal=<the book's calendar key, or an account's>&mine=1 (that account's own family)&me=&far=&add=&hide= (somebody's family, see kin.js)&of=<person: only their branch>&mem=1 (birthdays and anniversaries of those who passed, too) → the family calendar, for calendar apps
// POST form  meta = JSON { action: 'photo' | 'audio' | 'cover' | 'person_photo', k, tokens, admin, entry, id }, file = a JPEG or a recording
import { createClient } from 'npm:@supabase/supabase-js@2';
import { pushHost, pushKeys, send } from './push.ts';
import '../../../dates.js';
import '../../../kin.js';

const D = (globalThis as any).FamilyDates, K = (globalThis as any).FamilyKin;

const URL_ = Deno.env.get('SUPABASE_URL')!;
const db = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const BUCKET = 'memory-book';
const MAX = { entries: 1500, perAuthor: 60, photosPerEntry: 6, photos: 1500, recordings: 200, people: 3000, links: 12000, peoplePerAuthor: 500, atOnce: 80, fixes: 300, hearts: 2000, perMinute: 60, bytes: 3 * 1024 * 1024, audio: 6 * 1024 * 1024 };
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
class Stop extends Error { constructor(public code: string, public status = 400) { super(code); } }
const reply = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEY = /^[A-Za-z0-9_-]{12,64}$/;
const TOKEN = /^[A-Za-z0-9_-]{24,64}$/;
const sha = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const text = (v: unknown, max: number) => {
  const s = (typeof v === 'string' ? v : '').replace(/\u0000/g, '').trim();
  if (s.length > max) throw new Stop('too_long');
  return s;
};
// The family password: capital letters and spaces around it don't matter, because phones add them
const slow = async (pass: string, salt: string) => {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFKC').trim().toLowerCase()), 'PBKDF2', false, ['deriveBits']);
  return [...new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 150000 }, key, 256))].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const newKey = () => (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '');
const must = <T>(r: { data: T; error: unknown }): T => { if (r.error) throw r.error; return r.data; };
const many = async (q: PromiseLike<{ count: number | null; error: unknown }>) => {
  const r = await q; if (r.error) throw r.error; return r.count ?? 0;
};
const url = (path: string) => `${URL_}/storage/v1/object/public/${BUCKET}/${path}`;
const removeFiles = async (paths: string[]) => {
  if (paths.length) must(await db.storage.from(BUCKET).remove(paths));
};
// All rows of a query, past the 1000-row limit of one request
const all = async (page: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: unknown }>) => {
  const out: any[] = [];
  for (let at = 0; ; at += 1000) {
    const rows = must(await page(at, at + 999)) || [];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
};

// What someone wants alerts for, made safe. who: [] is everyone, otherwise people, each with or without their family
const cleanPrefs = (p: any) => {
  const zone = (z: unknown) => { try { new Intl.DateTimeFormat('en', { timeZone: String(z) }); return String(z).slice(0, 60); } catch { return 'America/New_York'; } };
  const days = (Array.isArray(p?.when) ? p.when : [0]).filter((n: unknown) => [0, 1, 7].includes(n as number)), hour = Number(p?.hour);
  return { birthday: p?.birthday !== false, anniversary: p?.anniversary !== false, yahrzeit: p?.yahrzeit !== false, memory: p?.memory === true, all: p?.all === true, when: [...new Set(days.length ? days : [0])].sort(),
    hour: Number.isInteger(hour) && hour >= 5 && hour <= 21 ? hour : 9, tz: zone(p?.tz),
    who: (Array.isArray(p?.who) ? p.who : []).filter((x: any) => typeof x?.id === 'string' && UUID.test(x.id)).slice(0, 100).map((x: any) => ({ id: x.id, family: x.family === true })) };
};
// The part of the tree someone wants to see: how far out, and who they added or left out
const cleanView = (v: any) => {
  const ids = (l: any) => [...new Set((Array.isArray(l) ? l : []).filter((x: unknown) => typeof x === 'string' && UUID.test(x)))].slice(0, 200);
  return { far: [1, 2, 3].includes(v?.far) ? v.far : 2, add: ids(v?.add), hide: ids(v?.hide) };
};
const GRAPH = 'id, name, passed, bday, yahrzeit, seen, keeper';
const graphOf = (book: string) => Promise.all([
  all((a, b) => db.from('memory_people').select(GRAPH).eq('book_id', book).order('id').range(a, b)),
  all((a, b) => db.from('memory_links').select('id, kind, type, a, b, day').eq('book_id', book).order('id').range(a, b))]);
const accountSees = (G: any, people: any[], c: any) => K.visible(G, people, { fam: true, acct: c.id, person: c.person_ok && c.person_id });
const only = (see: Set<string>, people: any[], links: any[]) => [people.filter((p) => see.has(p.id)), links.filter((l) => see.has(l.a) && see.has(l.b))];
// Runs every hour: one alert a day at most, at the hour each person picked, about nothing but dates on the calendar
async function alertsDue(secret: unknown) {
  if (typeof secret !== 'string' || secret !== (await pushKeys(db)).due_secret) throw new Stop('not_owner', 403);
  const accounts = await all((a, b) => db.from('memory_accounts').select('id, book_id, fam_key, prefs, person_id, person_ok, view, memory_devices!inner(endpoint, p256dh, auth), memory_books!inner(family_key)').order('id').range(a, b));
  const books = new Map<string, any[]>(); let sent = 0;
  for (const c of accounts) {
    if (c.fam_key !== c.memory_books.family_key) continue;
    const p = cleanPrefs(c.prefs), t = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: p.tz, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, +x.value]));
    if (t.hour < p.hour || t.hour > p.hour + 3) continue;   // a few hours late is still fine, the next night isn't
    if (!books.has(c.book_id)) { const [people, links] = await graphOf(c.book_id); books.set(c.book_id, [people, links, K.graph(people, links)]); }
    const [every, wires, G] = books.get(c.book_id)!, today = Math.floor(Date.UTC(t.year, t.month - 1, t.day) / D.DAY), see = accountSees(G, every, c), [people, links] = only(see, every, wires);
    const say = D.alert(people, links, p, today, !p.all && c.person_id && see.has(c.person_id) ? K.near(K.graph(people, links), c.person_id, cleanView(c.view)) : null);
    if (!say) continue;
    const day = new Date(today * D.DAY).toISOString().slice(0, 10), r = await db.from('memory_alerted').insert({ account_id: c.id, day });
    if (r.error) { if (r.error.code === '23505') continue; throw r.error; }   // already sent today
    const n = await send(db, c.memory_devices, { ...say, tag: 'dates-' + day }); if (n) sent++; else await db.from('memory_alerted').delete().eq('account_id', c.id).eq('day', day);
  }
  await db.from('memory_alerted').delete().lt('day', new Date(Date.now() - 40 * D.DAY).toISOString().slice(0, 10));
  return { sent };
}

async function handle(req: Request) {
  if (Number(req.headers.get('content-length') || 0) > MAX.audio + 20000) throw new Stop('file_too_big');
  let m: any, file: File | null = null;
  try {
    if ((req.headers.get('content-type') || '').startsWith('multipart/form-data')) {
      const f = await req.formData();
      m = JSON.parse(String(f.get('meta')));
      const x = f.get('file');
      if (x instanceof File) file = x;
    } else m = await req.json();
  } catch { throw new Stop('bad_request'); }
  if (m?.action === 'alerts_due') return await alertsDue(m.secret);
  if (!m || typeof m !== 'object' || !KEY.test(m.k || '')) throw new Stop('no_book', 404);

  const book: any = must(await db.from('memory_books').select('*').eq('key', m.k).maybeSingle());
  if (!book) throw new Stop('no_book', 404);
  const admin = typeof m.admin === 'string' && TOKEN.test(m.admin) && (await sha(m.admin)) === book.admin_hash;
  const tokens = (Array.isArray(m.tokens) ? m.tokens : []).filter((t: unknown) => typeof t === 'string' && TOKEN.test(t)).slice(0, 10);
  const mine: string[] = await Promise.all(tokens.map(sha));
  const famKey = admin || (typeof m.fam === 'string' && m.fam.length === 64 && m.fam === book.family_key);
  // Someone signed in to their account on this book. After "Lock everyone out" it works again once they have the new family link
  let acct: any = null;
  if (typeof m.acct === 'string' && /^[0-9a-f]{64}$/.test(m.acct)) {
    const s = must(await db.from('memory_sessions').select('hash, memory_accounts!inner(id, book_id, name, pass, fam_key, prefs, person_id, person_ok, view, cal_key)').eq('hash', await sha(m.acct)).eq('memory_accounts.book_id', book.id).maybeSingle()) as any;
    acct = s?.memory_accounts || null;
    if (acct && acct.fam_key !== book.family_key) { if (famKey) must(await db.from('memory_accounts').update({ fam_key: book.family_key }).eq('id', acct.id)); else acct = null; }
  }
  const fam = famKey || !!acct;
  const needAcct = () => { if (!acct) throw new Stop('sign_in', 403); };
  // Written down before a password is checked, so many guesses at once don't slip through. Only wrong guesses stay counted
  const guess = async (check: () => Promise<boolean>) => {
    const t = must(await db.from('memory_tries').insert({ book_id: book.id }).select('id').single()) as any;
    const since = (min: number) => many(db.from('memory_tries').select('id', { count: 'exact', head: true }).eq('book_id', book.id).gte('at', new Date(Date.now() - min * 60000).toISOString()));
    if (await since(10) > 25 || await since(24 * 60) > 300) throw new Stop('too_many_tries', 429);
    if (!await check()) throw new Stop('wrong_password', 403);
    must(await db.from('memory_tries').delete().eq('id', t.id));
    must(await db.from('memory_tries').delete().lt('at', new Date(Date.now() - 2 * 86400000).toISOString()));
  };
  const hashed = async (pass: string) => { const salt = newKey(); return salt + ':' + await slow(pass, salt); };
  const matches = async (pass: string, saved: string) => { const [salt, hash] = saved.split(':'); return await slow(pass, salt) === hash; };
  const session = async (id: string) => { const token = newKey(); must(await db.from('memory_sessions').insert({ hash: await sha(token), account_id: id })); return token; };
  const needAdmin = () => { if (!admin) throw new Stop('not_owner', 403); };
  const needOpen = () => { if (!book.open && !admin) throw new Stop('closed', 403); };
  const entry = async (id: unknown) => {
    if (typeof id !== 'string' || !UUID.test(id)) throw new Stop('bad_request');
    return must(await db.from('memory_entries').select('*').eq('id', id).eq('book_id', book.id).maybeSingle()) as any;
  };
  const myEntry = async (id: unknown) => {
    const e = await entry(id);
    if (!e) throw new Stop('gone', 404);
    if (!admin && !mine.includes(e.author_hash)) throw new Stop('not_yours', 403);
    return e;
  };
  const jpeg = async () => {
    if (!file) throw new Stop('bad_request');
    if (file.size > MAX.bytes) throw new Stop('photo_too_big');
    const b = new Uint8Array(await file.arrayBuffer());
    if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) throw new Stop('not_a_photo');
    return b;
  };
  const store = async (b: Uint8Array, ext = 'jpg', contentType = 'image/jpeg') => {
    const path = `${crypto.randomUUID()}.${ext}`;
    must(await db.storage.from(BUCKET).upload(path, b, { contentType, cacheControl: '31536000' }));
    return path;
  };
  // When the owner approves memories first, anything a guest changes waits again
  const waits = book.approve && !admin;
  const recheck = async (id: string) => { if (waits) must(await db.from('memory_entries').update({ approved: false }).eq('id', id)); };

  // ---- family tree
  const needTree = () => { needOpen(); if (!fam) throw new Stop('tree_locked', 403); if (!book.tree_open && !admin) throw new Stop('tree_closed', 403); };
  // The whole tree, and which people whoever is asking may see. Read once per request
  let read: any = null;
  const world = async () => {
    if (read) return read;
    const [people, links] = await Promise.all([all((a, b) => db.from('memory_people').select('*').eq('book_id', book.id).order('created_at').order('id').range(a, b)), allLinks()]), G = K.graph(people, links);
    return read = { people, links, G, by: new Map(people.map((p) => [p.id, p])), see: K.visible(G, people, { all: admin, fam, acct: acct?.id, person: acct?.person_ok && acct.person_id }) };
  };
  // Who may change who sees someone: 2 = anything (the owner, or the account that keeps them), 1 = a confirmed relative may keep an in-law family to its side, 0 = no
  const rights = async () => {
    const { people, G, see } = await world(), kin = acct?.person_ok && acct.person_id ? K.kin(G, acct.person_id) : new Set(), main = people.length ? K.main(G, people[0].id) : new Set();
    return (p: any) => admin || (acct && p.keeper === acct.id) ? 2 : see.has(p.id) && kin.has(p.id) && !main.has(p.id) ? 1 : 0;
  };
  // What to write for new people. 'auto': the family the book is about is for everyone, other families are for their side. Without an account it's always everyone
  const place = (fresh: any[], add: any[], w: any, want: unknown, loose: string) => {
    if (want !== undefined && !['auto', '', 'me'].includes(want as string)) throw new Stop('bad_request');
    if (!acct && !admin || want === '') { for (const p of fresh) Object.assign(p, { seen: '', keeper: acct?.id || null }); return 0; }
    const every = [...w.people, ...fresh], G = K.graph(every, [...w.links, ...add]), main = every.length ? K.main(G, every[0].id) : new Set(); let n = 0;
    for (const p of fresh) { p.seen = want === 'me' ? 'me' : main.has(p.id) ? '' : G.all.get(p.id).length ? 'side' : loose; p.keeper = acct?.id || null; if (p.seen) n++; }
    return n;
  };
  // Connecting two families mustn't quietly show one side's private people to the other
  const guardPrivate = (w: any, fresh: any[], add: any[]) => {
    if (admin) return; const hidden = w.people.filter((p: any) => p.seen === 'side' && !w.see.has(p.id)).map((p: any) => p.id);
    if (hidden.length && new Set(add.flatMap((l: any) => [l.a, l.b]).filter((x: string) => w.by.has(x))).size > 1 && K.opens(w.people, fresh, w.links, [...w.links, ...add], hidden)) throw new Stop('private_link', 403);
  };
  const person = async (id: unknown) => {
    if (typeof id !== 'string' || !UUID.test(id)) throw new Stop('bad_request');
    const p = must(await db.from('memory_people').select('*').eq('id', id).eq('book_id', book.id).maybeSingle()) as any;
    if (!p || (p.seen && !(await world()).see.has(p.id))) throw new Stop('gone_person', 404);
    return p;
  };
  const myPerson = async (id: unknown) => {
    const p = await person(id);
    if (!admin && !mine.includes(p.author_hash)) throw new Stop('not_yours_person', 403);
    return p;
  };
  // Only what was sent: a page that was open since before there were dates mustn't wipe them
  const when = (x: any) => {
    const o: { bday?: string; yahrzeit?: string } = {};
    if (x?.bday !== undefined) { if (x.bday !== '' && !D.okDay(x.bday)) throw new Stop('bad_date'); o.bday = x.bday; }
    if (x?.yahrzeit !== undefined) { if (x.yahrzeit !== '' && !D.okHeb(x.yahrzeit)) throw new Stop('bad_date'); o.yahrzeit = x.yahrzeit; }
    return o;
  };
  const facts = (x: any) => {
    const passed = x?.passed === true, year = (v: unknown) => passed && typeof v === 'string' && /^~?\d{4}$/.test(v) ? v : '';
    const o = { name: text(x?.name, 60), maiden: text(x?.maiden, 40), nick: text(x?.nick, 40), sex: x?.sex === 'f' || x?.sex === 'm' ? x.sex : '', passed, ...((x?.born !== undefined || !passed) && { born: year(x?.born) }), ...((x?.died !== undefined || !passed) && { died: year(x?.died) }), note: text(x?.note, 200), ...when(x) };
    if (!o.name) throw new Stop('no_name');
    if ((o as any).yahrzeit) o.passed = true;
    return o;
  };
  const TYPES: Record<string, string[]> = { parent: ['birth', 'adopted', 'step'], partner: ['married', 'partner', 'former'] };
  const allLinks = () => all((a, b) => db.from('memory_links').select('id, kind, type, a, b, day, author_hash').eq('book_id', book.id).order('created_at').order('id').range(a, b));
  // Would these parent links make anyone their own ancestor?
  const loops = (links: any[]) => {
    const up = new Map<string, string[]>();
    for (const l of links) if (l.kind === 'parent') up.set(l.b, [...(up.get(l.b) || []), l.a]);
    const state = new Map<string, number>();
    for (const start of up.keys()) {
      const stack: [string, number][] = [[start, 0]];
      while (stack.length) {
        const top = stack[stack.length - 1], [x, i] = top;
        if (i === 0) { if (state.get(x) === 2) { stack.pop(); continue; } state.set(x, 1); }
        const next = (up.get(x) || [])[i];
        if (next === undefined) { state.set(x, 2); stack.pop(); continue; }
        top[1]++;
        if (state.get(next) === 1) return true;
        if (state.get(next) !== 2) stack.push([next, 0]);
      }
    }
    return false;
  };

  switch (m.action) {
    case 'list': {
      const [w, may, fixes] = await Promise.all([
        world(), rights(),
        admin ? all((a, b) => db.from('memory_fixes').select('id, person_id, who, body').eq('book_id', book.id).order('created_at').order('id').range(a, b)) : [],
      ]);
      const { see } = w, [people, links] = only(see, w.people, w.links), more = new Map<string, string>();   // more: relatives here are kept to their side
      if (fam) for (const l of w.links) if (see.has(l.a) !== see.has(l.b)) { const [on, off] = see.has(l.a) ? [l.a, l.b] : [l.b, l.a]; if (w.by.get(off)?.seen === 'side') more.set(on, l.kind === 'parent' && on === l.b || more.get(on) === 'up' ? 'up' : 'more'); }
      const rows = await all((a, b) => db.from('memory_entries')
        .select('id, author_hash, name, relation, body, created_at, person_id, approved, audio_path, audio_secs, memory_photos(id, path, caption, created_at), memory_hearts(who_hash)')
        .eq('book_id', book.id).order('created_at', { ascending: false }).order('id').range(a, b));
      return {
        book: { title: book.title, intro: book.intro, open: book.open, approve: book.approve, cover: book.cover_path && url(book.cover_path), treeOpen: book.tree_open, ...(fam && { cal: book.cal_key }), hasPass: !!book.family_pass, ...(admin && { fam: book.family_key }) },
        admin, fam,
        ...(acct && { me: { id: acct.id, person: see.has(acct.person_id) ? acct.person_id : null, ok: !!acct.person_id && acct.person_ok, view: cleanView(acct.view), cal: acct.cal_key, name: acct.name, prefs: cleanPrefs(acct.prefs), push: (await pushKeys(db)).public_key, devices: await many(db.from('memory_devices').select('endpoint', { count: 'exact', head: true }).eq('account_id', acct.id)) } }),
        ...(admin && { accounts: (await all((a, b) => db.from('memory_accounts').select('id, name, person_id, person_ok, memory_devices(count)').eq('book_id', book.id).order('name').order('id').range(a, b))).map((x: any) => ({ id: x.id, name: x.name, person: x.person_id, ok: !!x.person_id && x.person_ok, devices: x.memory_devices[0]?.count || 0 })) }),
        people: people.map((p) => !fam ? { id: p.id, name: p.name, rank: p.rank, maiden: '', nick: '', sex: '', passed: false, born: '', died: '', bday: '', yahrzeit: '', note: '', photo: null, mine: false } : ({ id: p.id, ...(p.seen && { seen: p.seen }), ...(more.has(p.id) && { more: more.get(p.id) }), may: may(p), name: p.name, rank: p.rank, maiden: p.maiden, nick: p.nick, sex: p.sex, passed: p.passed, born: p.born, died: p.died, bday: p.bday, yahrzeit: p.yahrzeit, note: p.note, photo: p.photo_path && url(p.photo_path), mine: mine.includes(p.author_hash) })),
        links: links.map((l) => ({ id: l.id, kind: l.kind, type: l.type, a: l.a, b: l.b, day: fam ? l.day : '', mine: fam && mine.includes(l.author_hash) })),
        ...(admin && { fixes: fixes.map((f: any) => ({ id: f.id, person: f.person_id, who: f.who, body: f.body })) }),
        entries: rows.filter((e) => e.approved || admin || mine.includes(e.author_hash)).map((e) => ({
          id: e.id, name: e.name, relation: e.relation, body: e.body, at: e.created_at, person: see.has(e.person_id) ? e.person_id : null, mine: mine.includes(e.author_hash), waiting: !e.approved,
          hearts: e.memory_hearts.length, hearted: e.memory_hearts.some((h: any) => mine.includes(h.who_hash)),
          audio: e.audio_path && { url: url(e.audio_path), secs: e.audio_secs },
          photos: e.memory_photos.sort((a: any, b: any) => a.created_at < b.created_at ? -1 : 1).map((p: any) => ({ id: p.id, url: url(p.path), caption: p.caption })),
        })),
      };
    }
    case 'save': {
      needOpen();
      const row: any = { name: text(m.name, 60), relation: text(m.relation, 80), body: text(m.body, 10000) };
      if (m.person === null || m.person === '') row.person_id = null;
      else if (m.person !== undefined) row.person_id = (await person(m.person)).id;
      if (!row.name) throw new Stop('no_name');
      const old = await entry(m.id);
      if (old) {
        await myEntry(m.id);
        must(await db.from('memory_entries').update({ ...row, updated_at: new Date().toISOString() }).eq('id', m.id));
        await recheck(m.id);
        return { ok: true };
      }
      if (m.isNew !== true) throw new Stop('gone', 404);
      if (!mine.length) throw new Stop('bad_request');
      const base = () => db.from('memory_entries').select('id', { count: 'exact', head: true }).eq('book_id', book.id);
      const [total, author, minute] = await Promise.all([
        many(base()), many(base().eq('author_hash', mine[0])),
        many(base().gte('created_at', new Date(Date.now() - 60000).toISOString())),
      ]);
      if (total >= MAX.entries || author >= MAX.perAuthor) throw new Stop('full');
      if (minute >= MAX.perMinute) throw new Stop('busy', 429);
      must(await db.from('memory_entries').insert({ id: m.id, book_id: book.id, author_hash: mine[0], approved: !waits, ...row }));
      return { ok: true };
    }
    case 'delete': {
      needOpen();
      const e = await myEntry(m.id);
      const ph = must(await db.from('memory_photos').select('path').eq('entry_id', e.id)) as any[];
      await removeFiles([...ph.map((p) => p.path), ...(e.audio_path ? [e.audio_path] : [])]);
      must(await db.from('memory_entries').delete().eq('id', e.id));
      return { ok: true };
    }
    case 'photo': {
      needOpen();
      const e = await myEntry(m.entry);
      if (typeof m.id !== 'string' || !UUID.test(m.id)) throw new Stop('bad_request');
      const caption = text(m.caption, 200);
      const have = must(await db.from('memory_photos').select('id').eq('entry_id', e.id)) as any[];
      if (have.some((p) => p.id === m.id)) return { ok: true };   // the first try did arrive
      if (have.length >= MAX.photosPerEntry) throw new Stop('too_many_photos');
      const total = await many(db.from('memory_photos').select('id, memory_entries!inner(book_id)', { count: 'exact', head: true }).eq('memory_entries.book_id', book.id));
      if (total >= MAX.photos) throw new Stop('full');
      const path = await store(await jpeg());
      const r = await db.from('memory_photos').insert({ id: m.id, entry_id: e.id, path, caption });
      if (r.error) { await removeFiles([path]); throw r.error; }
      await recheck(e.id);
      return { ok: true };
    }
    case 'photo_delete': {
      needOpen();
      const e = await myEntry(m.entry);
      if (typeof m.id !== 'string' || !UUID.test(m.id)) throw new Stop('bad_request');
      const p = must(await db.from('memory_photos').select('id, path').eq('id', m.id).eq('entry_id', e.id).maybeSingle()) as any;
      if (p) {
        await removeFiles([p.path]);
        must(await db.from('memory_photos').delete().eq('id', p.id));
      }
      return { ok: true };
    }
    case 'caption': {
      needOpen();
      const e = await myEntry(m.entry);
      if (typeof m.id !== 'string' || !UUID.test(m.id)) throw new Stop('bad_request');
      must(await db.from('memory_photos').update({ caption: text(m.caption, 200) }).eq('id', m.id).eq('entry_id', e.id));
      await recheck(e.id);
      return { ok: true };
    }
    case 'audio': {
      needOpen();
      const e = await myEntry(m.entry);
      if (!file) throw new Stop('bad_request');
      if (file.size > MAX.audio) throw new Stop('file_too_big');
      const b = new Uint8Array(await file.arrayBuffer());
      const webm = b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
      if (!webm && String.fromCharCode(...b.slice(4, 8)) !== 'ftyp') throw new Stop('not_a_recording');
      if (!e.audio_path && await many(db.from('memory_entries').select('id', { count: 'exact', head: true }).eq('book_id', book.id).not('audio_path', 'is', null)) >= MAX.recordings) throw new Stop('full_audio');
      const path = await store(b, webm ? 'webm' : 'm4a', webm ? 'audio/webm' : 'audio/mp4');
      const secs = Math.min(600, Math.max(0, Math.round(Number(m.secs) || 0)));
      const r = await db.from('memory_entries').update({ audio_path: path, audio_secs: secs }).eq('id', e.id);
      if (r.error) { await removeFiles([path]); throw r.error; }
      if (e.audio_path) await removeFiles([e.audio_path]);
      await recheck(e.id);
      return { ok: true };
    }
    case 'audio_delete': {
      needOpen();
      const e = await myEntry(m.entry);
      if (e.audio_path) {
        must(await db.from('memory_entries').update({ audio_path: null, audio_secs: 0 }).eq('id', e.id));
        await removeFiles([e.audio_path]);
      }
      return { ok: true };
    }
    case 'heart': {   // works in a closed book too: it's only reading along
      const e = await entry(m.id);
      if (!e || !e.approved) throw new Stop('gone', 404);
      if (!mine.length) throw new Stop('bad_request');
      const count = () => many(db.from('memory_hearts').select('entry_id', { count: 'exact', head: true }).eq('entry_id', e.id));
      must(await db.from('memory_hearts').delete().eq('entry_id', e.id).in('who_hash', mine));
      if (m.on === true && await count() < MAX.hearts) must(await db.from('memory_hearts').upsert({ entry_id: e.id, who_hash: mine[0] }));
      return { ok: true, hearts: await count() };
    }
    case 'approve': {
      needAdmin();
      if (!await entry(m.id)) throw new Stop('gone', 404);
      must(await db.from('memory_entries').update({ approved: true }).eq('id', m.id));
      return { ok: true };
    }
    case 'tree_add': {   // new people and what connects them, all or nothing
      needTree();
      const people = Array.isArray(m.people) ? m.people : [], links = Array.isArray(m.links) ? m.links : [];
      if (!mine.length || people.length > MAX.atOnce || links.length > MAX.atOnce * 4 || !(people.length + links.length)) throw new Stop('bad_request');
      const rows = people.map((p: any) => {
        if (typeof p?.id !== 'string' || !UUID.test(p.id)) throw new Stop('bad_request');
        return { id: p.id, book_id: book.id, author_hash: mine[0], born: '', died: '', bday: '', yahrzeit: '', ...facts(p) };
      });
      const wires = links.map((l: any) => {
        if (![l?.id, l?.a, l?.b].every((x) => typeof x === 'string' && UUID.test(x)) || l.a === l.b || !TYPES[l.kind]?.includes(l.type)) throw new Stop('bad_request');
        const [a, b] = l.kind === 'partner' && l.a > l.b ? [l.b, l.a] : [l.a, l.b];
        const day = l.kind === 'partner' && l.day ? l.day : ''; if (day && !D.okDay(day)) throw new Stop('bad_date');
        return { id: l.id, book_id: book.id, author_hash: mine[0], kind: l.kind, type: l.type, a, b, day };
      });
      const w = await world(), have = w.people, old = w.links;
      if (rows.some((p: any) => w.by.has(p.id) && !w.see.has(p.id))) throw new Stop('bad_request');
      const known = new Set([...w.see, ...rows.map((p: any) => p.id)]);
      if (wires.some((l: any) => !known.has(l.a) || !known.has(l.b))) throw new Stop('gone_person', 404);
      const fresh = rows.filter((p: any) => !w.by.has(p.id));   // the rest did arrive on the first try
      const add = wires.filter((l: any) => !old.some((o: any) => o.id === l.id || (o.kind === l.kind && o.a === l.a && o.b === l.b)));
      const his = have.filter((h: any) => mine.includes(h.author_hash));
      if (have.length + fresh.length > MAX.people || old.length + add.length > MAX.links || (!admin && his.length + fresh.length > MAX.peoplePerAuthor)) throw new Stop('full_tree');
      if (add.some((l: any) => l.kind === 'parent') && loops([...old, ...add])) throw new Stop('loop');
      guardPrivate(w, fresh, add); const side = place(fresh, add, w, m.seen, '');
      if (fresh.length) must(await db.from('memory_people').insert(fresh));
      if (add.length) {
        const r = await db.from('memory_links').insert(add);
        if (r.error) { if (fresh.length) await db.from('memory_people').delete().in('id', fresh.map((p: any) => p.id)); throw r.error; }
      }
      return { ok: true, side };
    }
    case 'seen_save': {   // { ids, seen }: who can see these people
      needTree(); if (!acct && !admin) throw new Stop('sign_in', 403);
      const ids = Array.isArray(m.ids) ? m.ids : [], w = await world(), may = await rights();
      if (!ids.length || ids.length > MAX.people || !['', 'side', 'me'].includes(m.seen)) throw new Stop('bad_request');
      const list = ids.map((id: string) => { const p = w.see.has(id) && w.by.get(id); if (!p) throw new Stop('gone_person', 404); const n = may(p); if (n < 2 && !(n === 1 && m.seen === 'side')) throw new Stop('not_yours_person', 403); return p; });
      // whoever makes someone private can undo it later
      for (const [who, set] of [[list.filter((p: any) => p.keeper || !acct), {}], [list.filter((p: any) => !p.keeper && acct), { keeper: acct?.id }]] as [any[], any][])
        for (let i = 0; i < who.length; i += 100) must(await db.from('memory_people').update({ seen: m.seen, ...set }).in('id', who.slice(i, i + 100).map((p) => p.id)).eq('book_id', book.id));
      return { ok: true };
    }
    case 'person_save': {   // anyone the owner lets in can fill in details for anyone (memory_undo keeps what was there)
      needTree();
      if (!mine.length && !admin) throw new Stop('bad_request');
      const p = await person(m.id);
      must(await db.from('memory_people').update(facts(m.person)).eq('id', p.id));
      return { ok: true };
    }
    case 'person_photo':
    case 'person_photo_delete': {
      needTree();
      if (!mine.length && !admin) throw new Stop('bad_request');
      const p = await person(m.id);
      const path = m.action === 'person_photo' ? await store(await jpeg()) : null;
      const r = await db.from('memory_people').update({ photo_path: path }).eq('id', p.id);
      if (r.error) { if (path) await removeFiles([path]); throw r.error; }
      if (p.photo_path) await removeFiles([p.photo_path]);
      return { ok: true };
    }
    case 'dates_save': {   // { people: [{ id, bday?, yahrzeit? }], links: [{ id, day }] }
      needTree();
      const people = Array.isArray(m.people) ? m.people : [], links = Array.isArray(m.links) ? m.links : [];
      if ((!mine.length && !admin) || people.length + links.length > 300 || !(people.length + links.length)) throw new Stop('bad_request');
      if (![...people, ...links].every((x: any) => typeof x?.id === 'string' && UUID.test(x.id))) throw new Stop('bad_request');
      const w = await world(), wire = new Map(w.links.map((l: any) => [l.id, l]));
      if (people.some((x: any) => !w.see.has(x.id)) || links.some((x: any) => { const l: any = wire.get(x.id); return !l || !w.see.has(l.a) || !w.see.has(l.b); })) throw new Stop('gone_person', 404);
      const jobs = [
        ...people.map((x: any) => { const o = when(x); if (!Object.keys(o).length) throw new Stop('bad_request'); return () => db.from('memory_people').update({ ...o, ...(o.yahrzeit && { passed: true }) }).eq('id', x.id).eq('book_id', book.id); }),
        ...links.map((x: any) => { if (x.day !== '' && !D.okDay(x.day)) throw new Stop('bad_date'); return () => db.from('memory_links').update({ day: x.day }).eq('id', x.id).eq('book_id', book.id).eq('kind', 'partner'); }),
      ];
      for (let i = 0; i < jobs.length; i += 10) for (const r of await Promise.all(jobs.slice(i, i + 10).map((f) => f()))) must(r as any);
      return { ok: true };
    }
    case 'order_save': {   // { ids }: brothers and sisters, oldest first
      needTree();
      const ids = Array.isArray(m.ids) ? m.ids : [];
      if ((!mine.length && !admin) || ids.length < 2 || ids.length > 100 || new Set(ids).size !== ids.length || !ids.every((x: any) => typeof x === 'string' && UUID.test(x))) throw new Stop('bad_request');
      const { see } = await world(); if (ids.some((x: string) => !see.has(x))) throw new Stop('gone_person', 404);
      for (let i = 0; i < ids.length; i += 10) for (const r of await Promise.all(ids.slice(i, i + 10).map((id: string, n: number) => db.from('memory_people').update({ rank: i + n + 1 }).eq('id', id).eq('book_id', book.id)))) must(r as any);
      return { ok: true };
    }
    case 'person_hide': {   // someone asked not to be shown: keep the spot, so the family below stays connected
      needAdmin();
      const p = await person(m.id);
      must(await db.from('memory_people').update({ name: 'Private', maiden: '', nick: '', sex: '', passed: false, born: '', died: '', bday: '', yahrzeit: '', note: '', photo_path: null }).eq('id', p.id));
      must(await db.from('memory_links').update({ day: '' }).eq('book_id', book.id).eq('kind', 'partner').or(`a.eq.${p.id},b.eq.${p.id}`));
      must(await db.from('memory_entries').update({ person_id: null }).eq('person_id', p.id));
      must(await db.from('memory_fixes').delete().eq('person_id', p.id));
      if (p.photo_path) await removeFiles([p.photo_path]);
      return { ok: true };
    }
    case 'person_delete': {
      needTree();
      const p = await myPerson(m.id);
      if (!admin && (await allLinks()).some((l) => (l.a === p.id || l.b === p.id) && !mine.includes(l.author_hash))) throw new Stop('others_connected', 403);
      must(await db.from('memory_people').delete().eq('id', p.id));
      if (p.photo_path) await removeFiles([p.photo_path]);
      return { ok: true };
    }
    case 'link_delete': {
      needTree();
      if (typeof m.id !== 'string' || !UUID.test(m.id)) throw new Stop('bad_request');
      const l = must(await db.from('memory_links').select('id, author_hash').eq('id', m.id).eq('book_id', book.id).maybeSingle()) as any;
      if (l && !admin && !mine.includes(l.author_hash)) throw new Stop('not_yours_person', 403);
      if (l) must(await db.from('memory_links').delete().eq('id', l.id));
      return { ok: true };
    }
    case 'unlock': {
      const pass = text(m.password, 100);
      if (!book.family_pass) throw new Stop('no_password');
      if (!pass) throw new Stop('wrong_password', 403);
      await guess(() => matches(pass, book.family_pass));
      return { fam: book.family_key };
    }
    // ---- accounts: only for this book, only for family
    case 'account_new': {
      if (!fam) throw new Stop('tree_locked', 403);
      const name = text(m.name, 60).replace(/\s+/g, ' '), pass = text(m.password, 100);
      if (!name) throw new Stop('no_name'); if (pass.length < 6) throw new Stop('short_password');
      if (await many(db.from('memory_accounts').select('id', { count: 'exact', head: true }).eq('book_id', book.id)) >= 500) throw new Stop('full_accounts');
      const r = await db.from('memory_accounts').insert({ book_id: book.id, name, name_key: name.normalize('NFKC').toLowerCase(), pass: await hashed(pass), fam_key: book.family_key, prefs: cleanPrefs(m.prefs) }).select('id').single();
      if (r.error?.code === '23505') throw new Stop('name_taken');
      return { acct: await session((must(r) as any).id) };
    }
    case 'account_in': {
      const name = text(m.name, 60).replace(/\s+/g, ' ').normalize('NFKC').toLowerCase(), pass = text(m.password, 100);
      const a = must(await db.from('memory_accounts').select('id, pass, fam_key').eq('book_id', book.id).eq('name_key', name).maybeSingle()) as any;
      try { await guess(async () => await matches(pass, a ? a.pass : 'x:x') && !!a); } catch (e) { throw e instanceof Stop && e.code === 'wrong_password' ? new Stop('wrong_sign_in', 403) : e; }
      if (a.fam_key !== book.family_key) { if (!famKey) throw new Stop('new_link', 403); must(await db.from('memory_accounts').update({ fam_key: book.family_key }).eq('id', a.id)); }
      return { acct: await session(a.id), fam: book.family_key };
    }
    case 'account_out': {
      needAcct(); must(await db.from('memory_sessions').delete().eq('hash', await sha(m.acct)));
      if (typeof m.endpoint === 'string') must(await db.from('memory_devices').delete().eq('endpoint', m.endpoint).eq('account_id', acct.id));
      return { ok: true };
    }
    case 'account_prefs': { needAcct(); must(await db.from('memory_accounts').update({ prefs: cleanPrefs(m.prefs) }).eq('id', acct.id)); return { ok: true }; }
    case 'account_me': case 'account_is': {   // who an account is on the tree: they say so (account_me), and the owner confirms, changes or clears it (account_is)
      if (m.action === 'account_is') needAdmin(); else needAcct();
      const who = m.person === null ? null : (await person(m.person)).id, id = m.action === 'account_me' ? acct.id : m.id;
      if (typeof id !== 'string' || !UUID.test(id)) throw new Stop('bad_request');
      const ok = !!who && (admin || (acct.person_ok && acct.person_id === who));
      must(await db.from('memory_accounts').update({ person_id: who, person_ok: ok }).eq('id', id).eq('book_id', book.id)); return { ok };
    }
    case 'account_view': { needAcct(); must(await db.from('memory_accounts').update({ view: cleanView(m.view) }).eq('id', acct.id)); return { ok: true }; }
    case 'account_password': {   // the other phones are signed out
      needAcct(); const pass = text(m.password, 100); if (pass.length < 6) throw new Stop('short_password');
      await guess(() => matches(text(m.old, 100), acct.pass));
      must(await db.from('memory_accounts').update({ pass: await hashed(pass) }).eq('id', acct.id)); must(await db.from('memory_sessions').delete().eq('account_id', acct.id).neq('hash', await sha(m.acct)));
      return { ok: true };
    }
    case 'account_delete': { needAcct(); must(await db.from('memory_accounts').delete().eq('id', acct.id)); return { ok: true }; }
    case 'device_add': {
      needAcct(); const s = m.sub, b64 = (v: unknown, n: number) => typeof v === 'string' && v.length === n && /^[A-Za-z0-9_-]+$/.test(v);
      if (typeof s?.endpoint !== 'string' || s.endpoint.length > 1000 || !pushHost(s.endpoint) || !b64(s.p256dh, 87) || !b64(s.auth, 22)) throw new Stop('bad_request');
      const have = must(await db.from('memory_devices').select('endpoint').eq('account_id', acct.id).order('created_at', { ascending: false }).limit(50)) as any[];
      if (have.length >= 10 && !have.some((d) => d.endpoint === s.endpoint)) must(await db.from('memory_devices').delete().in('endpoint', have.slice(9).map((d) => d.endpoint)));
      must(await db.from('memory_devices').upsert({ endpoint: s.endpoint, account_id: acct.id, p256dh: s.p256dh, auth: s.auth }));
      return { ok: true };
    }
    case 'device_off': { needAcct(); must(await db.from('memory_devices').delete().eq('endpoint', String(m.endpoint)).eq('account_id', acct.id)); return { ok: true }; }
    case 'device_test': {   // only to the person asking
      needAcct(); const mine2 = must(await db.from('memory_devices').select('endpoint, p256dh, auth').eq('account_id', acct.id)) as any[];
      return { sent: await send(db, mine2, { title: 'Alerts are on', body: 'You’ll hear about the family dates you picked.', tag: 'dates-test' }) };
    }
    case 'account_reset': case 'account_remove': {   // the owner: a new password for someone who forgot theirs, or take an account away
      needAdmin(); if (typeof m.id !== 'string' || !UUID.test(m.id)) throw new Stop('bad_request');
      if (m.action === 'account_remove') { must(await db.from('memory_accounts').delete().eq('id', m.id).eq('book_id', book.id)); return { ok: true }; }
      const code = [...crypto.getRandomValues(new Uint8Array(8))].map((n) => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
      const r = must(await db.from('memory_accounts').update({ pass: await hashed(code) }).eq('id', m.id).eq('book_id', book.id).select('id')) as any[]; if (!r.length) throw new Stop('bad_request');
      must(await db.from('memory_sessions').delete().eq('account_id', m.id)); return { code };
    }
    case 'family_password': {   // an empty one means only the family link opens the tree
      needAdmin();
      const pass = text(m.password, 100), salt = newKey();
      if (pass && pass.length < 6) throw new Stop('short_password');
      must(await db.from('memory_books').update({ family_pass: pass && salt + ':' + await slow(pass, salt) }).eq('id', book.id));
      return { ok: true };
    }
    case 'family_reset': {   // the old family link, everyone's unlocked phones and calendar addresses stop working
      needAdmin();
      const o = { family_key: newKey(), cal_key: newKey() };
      must(await db.from('memory_books').update(o).eq('id', book.id));
      const accts = await all((a, b) => db.from('memory_accounts').select('id').eq('book_id', book.id).order('id').range(a, b));
      for (let i = 0; i < accts.length; i += 10) for (const r of await Promise.all(accts.slice(i, i + 10).map((a) => db.from('memory_accounts').update({ cal_key: newKey() }).eq('id', a.id)))) must(r as any);
      return { fam: o.family_key };
    }
    case 'tree_import': {   // from a family tree file: adds people and connections, and fills in only what is empty
      needTree(); if (!admin && !(acct?.person_ok && acct.person_id)) throw new Stop('need_ok', 403);   // the owner knows who they are
      const arr = (x: any, max: number) => { if (x !== undefined && (!Array.isArray(x) || x.length > max)) throw new Stop('bad_request'); return x || []; };
      const people = arr(m.people, MAX.people), fill = arr(m.fill, MAX.people), links = arr(m.links, MAX.links), days = arr(m.days, MAX.links), who = mine[0] || 'owner', ids = (x: any, ...f: string[]) => { if (!f.every((k) => typeof x?.[k] === 'string' && UUID.test(x[k]))) throw new Stop('bad_request'); };
      const rows = people.map((p: any) => { ids(p, 'id'); return { id: p.id, book_id: book.id, author_hash: who, born: '', died: '', bday: '', yahrzeit: '', ...facts(p) }; });
      const wires = links.map((l: any) => {
        ids(l, 'id', 'a', 'b'); if (l.a === l.b || !TYPES[l.kind]?.includes(l.type)) throw new Stop('bad_request');
        const [a, b] = l.kind === 'partner' && l.a > l.b ? [l.b, l.a] : [l.a, l.b], day = l.kind === 'partner' && l.day ? l.day : ''; if (day && !D.okDay(day)) throw new Stop('bad_date');
        return { id: l.id, book_id: book.id, author_hash: who, kind: l.kind, type: l.type, a, b, day };
      });
      const w = await world(), have = w.people, old = w.links; if (rows.some((p: any) => w.by.has(p.id) && !w.see.has(p.id))) throw new Stop('bad_request');
      const was = new Map<string, any>(have.filter((p: any) => w.see.has(p.id)).map((p: any) => [p.id, p])), known = new Set([...was.keys(), ...rows.map((p: any) => p.id)]);
      if (wires.some((l: any) => !known.has(l.a) || !known.has(l.b))) throw new Stop('gone_person', 404);
      const fresh = rows.filter((p: any) => !was.has(p.id)), add = wires.filter((l: any) => !old.some((o: any) => o.id === l.id || (o.kind === l.kind && o.a === l.a && o.b === l.b)));
      if (have.length + fresh.length > MAX.people || old.length + add.length > MAX.links) throw new Stop('full_tree');
      if (loops([...old, ...add])) throw new Stop('loop');
      const more: any[] = [];
      for (const x of fill) {
        ids(x, 'id'); const p = was.get(x.id); if (!p) continue;
        const f: any = facts({ ...p, ...x, passed: p.passed || x.passed === true, name: p.name }), o: any = {};
        for (const k of ['maiden', 'nick', 'sex', 'passed', 'born', 'died', 'bday', 'yahrzeit', 'note']) if (!p[k] && f[k]) o[k] = f[k];
        if (Object.keys(o).length) more.push([p.id, o]);
      }
      const gifts = days.filter((d: any) => { ids(d, 'id'); if (!D.okDay(d.day)) throw new Stop('bad_date'); return old.some((o: any) => o.id === d.id && o.kind === 'partner' && !o.day && w.see.has(o.a) && w.see.has(o.b)); });
      guardPrivate(w, fresh, add); const side = place(fresh, add, w, m.seen, 'side');
      must(await db.rpc('memory_snapshot'));   // a copy of everything first
      if (fresh.length) must(await db.from('memory_people').insert(fresh));
      if (add.length) { const r = await db.from('memory_links').insert(add); if (r.error) { if (fresh.length) await db.from('memory_people').delete().in('id', fresh.slice(0, 300).map((p: any) => p.id)); throw r.error; } }
      const jobs = [...more.map(([id, o]) => () => db.from('memory_people').update(o).eq('id', id).eq('book_id', book.id)), ...gifts.map((d: any) => () => db.from('memory_links').update({ day: d.day }).eq('id', d.id).eq('book_id', book.id))];
      for (let i = 0; i < jobs.length; i += 10) for (const r of await Promise.all(jobs.slice(i, i + 10).map((f) => f()))) must(r as any);
      return { ok: true, added: fresh.length, filled: more.length, side };
    }
    case 'fix': {
      needOpen();
      const p = await person(m.id), body = text(m.body, 500), who = text(m.who, 60);
      if (!body) throw new Stop('bad_request');
      if (await many(db.from('memory_fixes').select('id', { count: 'exact', head: true }).eq('book_id', book.id)) >= MAX.fixes) throw new Stop('busy', 429);
      must(await db.from('memory_fixes').insert({ book_id: book.id, person_id: p.id, who, body }));
      return { ok: true };
    }
    case 'fix_done': {
      needAdmin();
      if (typeof m.id !== 'string' || !UUID.test(m.id)) throw new Stop('bad_request');
      must(await db.from('memory_fixes').delete().eq('id', m.id).eq('book_id', book.id));
      return { ok: true };
    }
    case 'tree_merge': {   // the same person was added twice: keep one, move everything over
      needAdmin();
      const keep = await person(m.keep), gone = await person(m.gone);
      if (keep.id === gone.id) throw new Stop('bad_request');
      const links = await allLinks(), swap = (x: string) => x === gone.id ? keep.id : x, after: any[] = [];
      for (const l of links) {
        let a = swap(l.a), b = swap(l.b); if (a === b) continue;
        if (l.kind === 'partner' && a > b) [a, b] = [b, a];
        if (!after.some((o) => o.kind === l.kind && o.a === a && o.b === b)) after.push({ ...l, a, b, moved: a !== l.a || b !== l.b });
      }
      if (loops(after)) throw new Stop('loop');
      const add = after.filter((l) => l.moved && !links.some((o) => o.kind === l.kind && o.a === l.a && o.b === l.b))
        .map((l) => ({ id: crypto.randomUUID(), book_id: book.id, author_hash: l.author_hash, kind: l.kind, type: l.type, a: l.a, b: l.b, day: l.day }));
      if (add.length) must(await db.from('memory_links').insert(add));
      const fill: any = {};
      for (const f of ['maiden', 'nick', 'sex', 'note', 'photo_path', 'bday', 'yahrzeit']) if (!keep[f] && gone[f]) fill[f] = gone[f];
      if (keep.passed || gone.passed) Object.assign(fill, { passed: true, born: keep.born || gone.born, died: keep.died || gone.died });
      if (Object.keys(fill).length) must(await db.from('memory_people').update(fill).eq('id', keep.id));
      must(await db.from('memory_entries').update({ person_id: keep.id }).eq('person_id', gone.id));
      must(await db.from('memory_accounts').update({ person_id: keep.id }).eq('person_id', gone.id));
      must(await db.from('memory_people').delete().eq('id', gone.id));
      if (gone.photo_path && fill.photo_path !== gone.photo_path) await removeFiles([gone.photo_path]);
      return { ok: true };
    }
    case 'book': {
      needAdmin();
      const title = text(m.title, 80);
      if (!title) throw new Stop('no_name');
      must(await db.from('memory_books').update({ title, intro: text(m.intro, 600), open: m.open !== false, approve: m.approve === true, ...(typeof m.treeOpen === 'boolean' && { tree_open: m.treeOpen }) }).eq('id', book.id));
      return { ok: true };
    }
    case 'cover':
    case 'cover_delete': {
      needAdmin();
      const path = m.action === 'cover' ? await store(await jpeg()) : null;
      must(await db.from('memory_books').update({ cover_path: path }).eq('id', book.id));
      if (book.cover_path) await removeFiles([book.cover_path]);
      return { ok: true };
    }
  }
  throw new Stop('bad_request');
}

async function calendar(q: URLSearchParams) {
  const key = q.get('cal') || '', of = q.get('of') || '';
  if (!/^[0-9a-f]{64}$/.test(key) || (of && !UUID.test(of))) throw new Stop('no_book', 404);
  let book: any = must(await db.from('memory_books').select('id, title').eq('cal_key', key).maybeSingle()), acct: any = null;
  if (!book) {
    acct = must(await db.from('memory_accounts').select('id, fam_key, person_id, person_ok, view, memory_books!inner(id, title, family_key)').eq('cal_key', key).maybeSingle());
    if (!acct || acct.fam_key !== acct.memory_books.family_key) throw new Stop('no_book', 404); book = acct.memory_books;
  }
  const [every, wires] = await graphOf(book.id), G = K.graph(every, wires), [people, links] = only(acct ? accountSees(G, every, acct) : K.visible(G, every, {}), every, wires);
  const who = people.find((p) => p.id === of); if (of && !who) throw new Stop('gone_person', 404);
  const list = (f: string) => (q.get(f) || '').split(',').filter(Boolean), me = q.get('mine') ? acct?.person_id : q.get('me');   // the person's own family, as they set it up
  const near = me && people.some((p) => p.id === me) ? K.near(K.graph(people, links), me, cleanView(q.get('mine') ? acct.view : { far: Number(q.get('far')), add: list('add'), hide: list('hide') })) : null;
  if ((me || q.get('mine')) && !near) throw new Stop('gone_person', 404);
  const title = who ? `${who.name}’s family dates` : near ? 'My family’s dates' : 'Family dates: ' + book.title;
  return new Response(D.ics(title, D.dates(people, links, near || (who && D.branch(links, of))).filter((e: any) => q.get('mem') || e.kind !== 'memory'), Math.floor(Date.now() / D.DAY)), { headers: {
    ...CORS, 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=3600', 'Content-Disposition': `${q.get('file') ? 'attachment' : 'inline'}; filename="family-dates.ics"` } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const q = new URL(req.url).searchParams;
  if (req.method === 'GET' && q.has('cal')) try { return await calendar(q); } catch (e) {
    if (!(e instanceof Stop)) console.error(e);
    return reply({ error: e instanceof Stop ? e.code : 'server' }, e instanceof Stop ? e.status : 500);
  }
  if (req.method !== 'POST') return reply({ error: 'bad_request' }, 405);
  try { return reply(await handle(req)); } catch (e) {
    if (e instanceof Stop) return reply({ error: e.code }, e.status);
    console.error(e);
    return reply({ error: 'server' }, 500);
  }
});
