'use strict';
// 📅 Birthdays, anniversaries and yahrzeits. No page and no network: the page, the server and test/dates.test.js all use this file.
// person.bday = 'MM-DD' · person.yahrzeit = '<Hebrew month> <day>', like 'Nisan 14' · link.day = 'MM-DD' (anniversary).
globalThis.FamilyDates = (() => {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  // Hebrew months in the order of the year, with the most days each can have
  const HEB = [['Tishrei', 30], ['Cheshvan', 30], ['Kislev', 30], ['Tevet', 29], ['Shevat', 30], ['Adar', 29], ['Adar I', 30], ['Adar II', 29], ['Nisan', 30], ['Iyar', 29], ['Sivan', 30], ['Tammuz', 29], ['Av', 30], ['Elul', 29]];
  const DAY = 86400000, two = (n) => String(n).padStart(2, '0');
  const okDay = (s) => { const m = /^(\d\d)-(\d\d)$/.exec(s || ''); return !!m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= DAYS[m[1] - 1]; };
  const readHeb = (s) => { const m = /^(.+) (\d{1,2})$/.exec(s || ''), h = m && HEB.find((x) => x[0] === m[1]); return h && +m[2] >= 1 && +m[2] <= h[1] ? { month: h[0], day: +m[2] } : null; };
  const okHeb = (s) => !!readHeb(s);

  // ---- the Hebrew calendar. Days are counted from 1 January 1970.
  const leap = (y) => (7 * y + 1) % 19 < 7;
  const elapsed = (y) => { const m = Math.floor((235 * y - 234) / 19), d = 29 * m + Math.floor((12084 + 13753 * m) / 25920); return (3 * (d + 1)) % 7 < 3 ? d + 1 : d; };
  const newYear = (y) => { const a = elapsed(y - 1), b = elapsed(y), c = elapsed(y + 1); return b + (c - b === 356 ? 2 : b - a === 382 ? 1 : 0) - 1373427 - 719163; };
  function months(y) {   // [name, days] of that year
    const n = newYear(y + 1) - newYear(y), l = [['Tishrei', 30], ['Cheshvan', n % 10 === 5 ? 30 : 29], ['Kislev', n % 10 === 3 ? 29 : 30], ['Tevet', 29], ['Shevat', 30]];
    l.push(...(leap(y) ? [['Adar I', 30], ['Adar II', 29]] : [['Adar', 29]]), ['Nisan', 30], ['Iyar', 29], ['Sivan', 30], ['Tammuz', 29], ['Av', 30], ['Elul', 29]);
    return l;
  }
  function fromHeb(y, month, day) {   // a day past the end of a short month gives the first of the next one
    let at = newYear(y); for (const [n, len] of months(y)) { if (n === month) return at + day - 1; at += len; } return null;
  }
  function toHeb(n) {
    let y = Math.floor((n + 719163 + 1373427) / 365.2468) + 2; while (newYear(y) > n) y--;
    let d = n - newYear(y); for (const [name, len] of months(y)) { if (d < len) return { year: y, month: name, day: d + 1 }; d -= len; }
  }
  // When a yahrzeit is kept in Hebrew year y. Adar: in a leap year in Adar I. The 30th of a month that has 29 days this year: the 29th. Customs differ.
  function yahrzeitIn(y, h) {
    let { month, day } = h;
    if (leap(y)) { if (month === 'Adar') month = 'Adar I'; }
    else if (month === 'Adar I' && day === 30) { month = 'Shevat'; } else if (month.startsWith('Adar')) month = 'Adar';
    return fromHeb(y, month, Math.min(day, months(y).find((m) => m[0] === month)[1]));
  }
  const varies = (h) => h.month.startsWith('Adar') || h.day === 30 && (h.month === 'Cheshvan' || h.month === 'Kislev');

  const dayNo = (y, m, d) => Date.UTC(y, m - 1, d) / DAY, iso = (n) => new Date(n * DAY).toISOString().slice(0, 10);
  const inYear = (y, md) => { const [m, d] = md.split('-').map(Number); return m === 2 && d === 29 && new Date(Date.UTC(y, 1, 29)).getUTCMonth() !== 1 ? dayNo(y, 2, 28) : dayNo(y, m, d); };
  const sayDay = (md) => okDay(md) ? MONTHS[md.slice(0, 2) - 1] + ' ' + +md.slice(3) : '';
  const sayHeb = (s) => { const h = readHeb(s); return h ? h.day + ' ' + h.month : ''; };

  // A person, their partners, and everyone below them with their partners
  function branch(links, id) {
    const out = new Set([id]), mates = (x) => links.filter((l) => l.kind === 'partner' && (l.a === x || l.b === x)).map((l) => l.a === x ? l.b : l.a), line = [id];
    while (line.length) { const x = line.pop(); mates(x).forEach((m) => out.add(m)); for (const l of links) if (l.kind === 'parent' && l.a === x && !line.includes(l.b) && !out.has('+' + l.b)) { out.add(l.b); out.add('+' + l.b); line.push(l.b); } }
    return new Set([...out].filter((x) => x[0] !== '+'));
  }
  // kind: birthday, anniversary, yahrzeit, or memory (a birthday or anniversary of people who have all passed away)
  // Everything with a date: { key, kind, ids, title, note, md | heb }
  function dates(people, links, only) {
    const by = new Map(people.map((p) => [p.id, p])), out = [], has = (id) => !only || only.has(id);
    for (const p of people) {
      if (!has(p.id)) continue;
      if (okDay(p.bday)) out.push({ key: p.id + '-birthday', kind: p.passed ? 'memory' : 'birthday', ids: [p.id], title: p.name + '’s birthday', note: p.passed ? 'In loving memory' : '', md: p.bday });
      const h = readHeb(p.yahrzeit); if (h) out.push({ key: p.id + '-yahrzeit', kind: 'yahrzeit', ids: [p.id], title: p.name + '’s yahrzeit', note: h.day + ' ' + h.month + '. Begins at sunset the evening before.' + (varies(h) ? ' Customs differ for this date, so check with your rabbi.' : ''), heb: h });
    }
    for (const l of links) if (l.kind === 'partner' && l.type !== 'former' && okDay(l.day) && by.has(l.a) && by.has(l.b) && has(l.a) && has(l.b)) out.push({ key: l.id + '-anniversary', kind: by.get(l.a).passed && by.get(l.b).passed ? 'memory' : 'anniversary', ids: [l.a, l.b], title: by.get(l.a).name + ' and ' + by.get(l.b).name + '’s anniversary', note: '', md: l.day });
    return out;
  }
  // Each date between two days (counted from 1970), in order
  function between(list, from, to) {
    const out = [], y0 = new Date(from * DAY).getUTCFullYear(), y1 = new Date(to * DAY).getUTCFullYear();
    for (const e of list) {
      if (e.md) { for (let y = y0; y <= y1; y++) { const n = inYear(y, e.md); if (n >= from && n <= to) out.push({ ...e, n }); } }
      else for (let y = toHeb(from).year; y <= toHeb(to).year; y++) { const n = yahrzeitIn(y, e.heb); if (n >= from && n <= to) out.push({ ...e, n, y }); }
    }
    return out.sort((a, b) => a.n - b.n || a.title.localeCompare(b.title));
  }
  // The one alert somebody gets today (a day number), or null. p: { birthday, anniversary, yahrzeit, memory, when: [0, 1, 7] days ahead, who: [{ id, family }] }
  // A yahrzeit counts from the evening it begins, so there is time to light a candle.
  function alert(people, links, p, today, near) {   // near: only these people, when nobody is picked in p.who
    const who = p.who.filter((w) => people.some((x) => x.id === w.id)), only = p.who.length ? new Set(who.flatMap((w) => w.family ? [...branch(links, w.id)] : [w.id])) : near || null, lines = [];
    const mine = dates(people, links).filter((e) => p[e.kind] && (!only || e.ids.some((id) => only.has(id))));
    for (const e of between(mine, today, today + 8)) {
      const eve = e.kind === 'yahrzeit', far = e.n - (eve ? 1 : 0) - today; if (!p.when.includes(far)) continue;
      const day = new Date((today + far) * DAY).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
      lines.push([far, e.title + (eve ? ' begins ' + ['tonight at sunset', 'tomorrow at sunset'][far] : ' is ' + ['today', 'tomorrow'][far]).replace('undefined', 'in a week, on ' + day + (eve ? ' evening' : '')), eve ? sayHeb(e.heb.month + ' ' + e.heb.day) : e.kind === 'memory' ? 'In loving memory' : '']);
    }
    if (!lines.length) return null;
    lines.sort((a, b) => a[0] - b[0]);
    if (lines.length === 1) return { title: lines[0][1], body: lines[0][2] || 'Tap to see the calendar.' };
    return { title: lines.length + ' family dates coming up', body: lines.slice(0, 5).map((l) => l[1]).join('\n') + (lines.length > 5 ? '\nand ' + (lines.length - 5) + ' more' : '') };
  }
  // The file every calendar app reads (RFC 5545)
  function ics(title, list, today) {
    const esc = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n'), day = (n) => iso(n).replace(/-/g, ''), enc = new TextEncoder(), out = [];
    const put = (s) => { let line = '', len = 0; for (const c of s) { const b = enc.encode(c).length; if (len + b > 74) { out.push(line); line = ' '; len = 1; } line += c; len += b; } out.push(line); };
    const add = (uid, n, e, rule) => { ['BEGIN:VEVENT', 'UID:' + uid + '@memory-book', 'DTSTAMP:' + day(today) + 'T000000Z', 'DTSTART;VALUE=DATE:' + day(n), 'DTEND;VALUE=DATE:' + day(n + 1), ...(rule ? ['RRULE:' + rule] : []), 'SUMMARY:' + esc(e.title), ...(e.note ? ['DESCRIPTION:' + esc(e.note)] : []), 'TRANSP:TRANSPARENT', 'END:VEVENT'].forEach(put); };
    ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Memory book//Family calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + esc(title), 'REFRESH-INTERVAL;VALUE=DURATION:PT12H', 'X-PUBLISHED-TTL:PT12H'].forEach(put);
    const y = new Date(today * DAY).getUTCFullYear();
    for (const e of list) {
      if (e.md) add(e.key, inYear(y, e.md), e, e.md === '02-29' ? 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1' : 'FREQ=YEARLY');
      else for (const x of between([e], today - 31, today + 3660)) add(e.key + '-' + x.y, x.n, e);   // Hebrew dates move, so ten years are written out
    }
    put('END:VCALENDAR'); return out.join('\r\n') + '\r\n';
  }
  return { MONTHS, DAYS, HEB, DAY, two, okDay, okHeb, readHeb, toHeb, fromHeb, yahrzeitIn, months, leap, dayNo, iso, sayDay, sayHeb, branch, dates, between, alert, ics };
})();
if (typeof module !== 'undefined') module.exports = globalThis.FamilyDates;
