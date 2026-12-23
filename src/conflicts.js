// ============ ENTRIES THAT DISAGREE ============
// Shown above the entry itself (Itinerary, Today, its details): the same thing with two dates or times, the same thing twice, two
// things at once, or a different date in Google Calendar (found by gOthers in gmerge.js, kept in store `conf`). The user picks
// which one is right (cfSheet). "Both are right" is remembered on the entry (`okc`: ids it has been compared with).
const CF_GEN = new Set(['museum', 'national', 'art', 'castle', 'park', 'garden', 'gardens', 'temple', 'shrine', 'station', 'market', 'airport', 'lunch', 'dinner', 'breakfast', 'brunch', 'cafe', 'restaurant', 'bar', 'train', 'bus', 'shinkansen', 'reservation', 'reserved', 'admission', 'pass', 'pickup', 'check', 'checkin', 'checkout', 'arrive', 'arrival', 'departure', 'free', 'walk', 'shopping', 'meeting', 'meet', 'place', 'center', 'centre', 'modern', 'street', 'city', 'new', 'old', 'second', 'first', 'one', 'two', 'modern']);
let cfCity = null;
// The words that tell one thing from another: no fillers, kinds of place or city names
function cfWords(name) {
  const key = trip.id + trip.place; if (!cfCity || cfCity.key !== key) cfCity = { key, w: new Set([trip.place, trip.homeCity, ...Object.values(AIRPORTS).map(a => a[0]), 'kyoto', 'osaka', 'kobe', 'nara'].flatMap(s => gmNorm(s).split(' '))) };
  return new Set(gmNorm(name).split(' ').filter(w => (w.length > 2 || /\d/.test(w) || /[^\x00-\x7f]/.test(w)) && !GM_STOP.has(w) && !CF_GEN.has(w) && !cfCity.w.has(w)));
}
function cfSame(a, b, wa = cfWords(a), wb = cfWords(b)) {
  if (!wa.size || !wb.size) return false; if (gmNorm(a) === gmNorm(b)) return true;
  const num = s => [...s].filter(w => /^\d+$/.test(w)).join(); if (num(wa) !== num(wb)) return false; // "Day 1" and "Day 2"
  let n = 0, long = false; for (const w of wa) if (wb.has(w)) { n++; if (w.length > 4 || /[^\x00-\x7f]/.test(w)) long = true; }
  return long && n / Math.min(wa.size, wb.size) >= .65;
}
const cfTimes = x => x.cat === 'plan' ? (x.date || '') + ' ' + (x.time || '') : x.cat === 'stay' ? x.in + ' ' + x.out : x.dep || '';
const cfOk = (x, id) => (x.okc || []).includes(id);
let cfMemo = null;
// entry id → [{k: 'date'|'time'|'same'|'clash', a, b}] or [{k: 'google', a, g}]
function cfAll() {
  const today = ymd(Date.now(), trip.tz), conf = store.peek('conf', null) || [], key = trip.id + today + items.length + '|' + items.reduce((s, x) => s + (+x.updated || 0) % 1e9, 0) + '|' + conf.map(c => c.key).join();
  if (cfMemo && cfMemo.key === key && cfMemo.items === items) return cfMemo.map;
  const map = new Map(), put = (id, c) => { if (!map.has(id)) map.set(id, []); map.get(id).push(c); };
  const pair = (k, a, b) => { const c = { k, a, b, id: a.id + '~' + b.id }; put(a.id, c); put(b.id, c); };
  const ps = items.filter(x => x.cat === 'plan' && x.date && x.status !== 'cancelled').map(x => ({ x, w: cfWords(x.name) }));
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = ps[i].x, b = ps[j].x; if ((a.date < today && b.date < today) || cfOk(a, b.id) || cfOk(b, a.id)) continue;
    const d = Math.abs(ddiff(a.date, b.date)); if (d > 14) continue;
    if (cfSame(a.name, b.name, ps[i].w, ps[j].w)) pair(d ? 'date' : a.time && b.time && a.time !== b.time ? 'time' : 'same', a, b);
    else if (!d && a.time && a.time === b.time) pair('clash', a, b);
  }
  const ss = items.filter(x => x.cat === 'stay' && Number.isFinite(Date.parse(x.in)) && Number.isFinite(Date.parse(x.out)));
  for (let i = 0; i < ss.length; i++) for (let j = i + 1; j < ss.length; j++) {
    const a = ss[i], b = ss[j]; if (cfOk(a, b.id) || cfOk(b, a.id)) continue;
    const n = ddiff([a.in, b.in].map(t => t.slice(0, 10)).sort()[1], [a.out, b.out].map(t => t.slice(0, 10)).sort()[0]); // nights in both
    if (n < 1 || [a.out, b.out].every(t => t.slice(0, 10) < today)) continue;
    pair(cfSame(a.name, b.name) ? (cfTimes(a) === cfTimes(b) ? 'same' : 'date') : 'clash', a, b);
  }
  for (const g of conf) { const a = items.find(x => x.id === g.id); if (a && g.was === cfTimes(a) && !cfOk(a, g.key) && [a.date || (a.in || a.dep || '').slice(0, 10), g.day].some(d => d >= today)) put(a.id, { k: 'google', a, g, id: a.id + '~' + g.key }); }
  cfMemo = { key, items, map }; return map;
}
const cfNm = x => x.no || x.name || CATS[x.cat].one;
const cfDay = d => fmt(Date.parse(d + 'T12:00:00Z'), 'UTC', { weekday: 'short', day: 'numeric', month: 'short' });
const cfWhen = x => x.cat === 'plan' ? cfDay(x.date) + (x.time ? ', ' + x.time : '') : x.cat === 'stay' ? cfDay(x.in.slice(0, 10)) + ' to ' + cfDay(x.out.slice(0, 10)) : `${dayLabel(Date.parse(x.dep), AP(x.from, x.fromTz).tz)}, ${hm(Date.parse(x.dep), AP(x.from, x.fromTz).tz)}`;
function cfText(c, id) {
  if (c.k === 'google') return `Google Calendar says <b>${esc(c.g.when)}</b>, this says <b>${esc(cfWhen(c.a))}</b>.`;
  const o = c.a.id === id ? c.b : c.a, x = c.a.id === id ? c.a : c.b;
  if (c.k === 'clash') return x.cat === 'stay' ? `Overlaps with <b>${esc(cfNm(o))}</b> (${esc(cfWhen(o))}).` : `Same time as <b>${esc(cfNm(o))}</b>.`;
  if (c.k === 'same') return `Looks like the same thing as <b>${esc(cfNm(o))}</b>.`;
  return `Also in the trip on <b>${esc(cfWhen(o))}</b>${gmNorm(cfNm(o)) === gmNorm(cfNm(x)) ? '' : ` as “${esc(cfNm(o))}”`}.`;
}
function cfHTML(id) {
  const cs = id && cfAll().get(id); if (!cs) return '';
  return cs.slice(0, 2).map(c => `<div class="warnbox cf">${ico('alert', 's')}<span>${cfText(c, id)}</span><button class="btn plain" data-cf="${esc(c.id)}">Choose</button></div>`).join('');
}
const cfFind = id => { for (const l of cfAll().values()) for (const c of l) if (c.id === id) return c; return null; };
function cfSheet(id) {
  const c = cfFind(id); if (!c) return toast('Already sorted out');
  const opt = (k, x, when, sub) => `<button class="li cfo" data-cfpick="${k}" data-cfid="${esc(id)}"><span class="tone">${ico(x.icon, 's')}</span><span><b>${esc(when)}</b><span>${esc(sub)}</span></span>${ico('check', 's')}</button>`;
  const bits = x => [cfNm(x), x.place || x.addr, x.codes && x.codes.length && `${x.codes.length} ${x.codes.length === 1 ? 'code' : 'codes'}`, x.qr && 'QR code', x.photos && x.photos.length && `${x.photos.length} ${x.photos.length === 1 ? 'photo' : 'photos'}`].filter(Boolean).join(' · ');
  const both = l => `<button class="li cfo" data-cfpick="both" data-cfid="${esc(id)}"><span class="tone ok">${ico('check', 's')}</span><span><b>${l}</b><span>Don’t warn about this again</span></span></button>`;
  if (c.k === 'google') return openSheet('Which one is right?', `<div class="list">${opt('a', { icon: CATS[c.a.cat].icon }, cfWhen(c.a), 'In Waypoko · ' + bits(c.a))}${opt('b', { icon: 'cal' }, c.g.when, `In Google Calendar${c.g.cn ? ` (${c.g.cn})` : ''} · ${c.g.sum}`)}${both('Both are right')}</div>
    <p class="fine">${c.g.ed && !c.g.other ? 'The other one is changed to match, in Waypoko or in Google Calendar.' : 'Picking the Google date changes this entry. Waypoko can’t change that calendar event, so if it’s the wrong one, correct it in Google Calendar.'}</p>`);
  const ca = { icon: CATS[c.a.cat].icon };
  if (c.k === 'clash') return openSheet('Two things at once', `<div class="list">${both('Keep both')}</div><h3 style="margin-top:18px">Or change one</h3><div class="list">${[c.a, c.b].map(x => `<button class="li" data-open="${esc(x.id)}"><span class="tone">${ico(CATS[x.cat].icon, 's')}</span><span><b>${esc(cfNm(x))}</b><span>${esc(cfWhen(x))}</span></span>${ico('chev', 's')}</button>`).join('')}</div>`);
  openSheet(c.k === 'same' ? 'Is this the same thing?' : 'Which one is right?', `<div class="list">${opt('a', ca, cfWhen(c.a), bits(c.a))}${opt('b', ca, cfWhen(c.b), bits(c.b))}${both(c.k === 'same' ? 'No, keep both' : 'Both are right')}</div>
    <p class="fine">The one you pick stays. Codes, notes and photos from the other are added to it, and the other is removed.</p>`);
}
async function cfPick(id, k) {
  const c = cfFind(id); closeSheet(); if (!c) return;
  const note = async (x, o) => saveItem({ ...x, okc: [...(x.okc || []), o].slice(-30) }, true);
  if (c.k === 'google') {
    const g = c.g, link = g.ed && !g.other ? { gxc: g.cal, gxe: g.ev, gxs: g.times, gxd: '' } : {};
    if (k === 'both') { const x = { ...c.a }; if (x.gxe === g.ev) gUnlink(x); await note(x, g.key); toast('OK, both stay'); }
    else if (k === 'a') { // ours is right: link the event, and the next sync corrects it (gxh empty = our times are news to it)
      if (link.gxe) { await saveItem({ ...c.a, ...link, gxh: '' }, true); toast('Google Calendar is corrected at the next sync'); }
      else { await note(c.a, g.key); toast('Kept. Correct the event in Google Calendar too'); }
    } else { const x = { ...c.a, ...g.set, ...link }; if (g.unset) delete x[g.unset]; if (link.gxe) { const e = gEvent(x); x.gxh = e ? gHash(JSON.stringify([e.start, e.end])) : ''; } await saveItem(x, true); toast(`Changed to ${g.when}`); }
    store.set('conf', (store.get('conf', null) || []).filter(o => o.key !== g.key || o.id !== g.id)); return render(true);
  }
  if (k === 'both') { await note(c.a, c.b.id); return toast('OK, both stay'); }
  const keep = k === 'a' ? c.a : c.b, drop = k === 'a' ? c.b : c.a;
  if (keep.qr && drop.qr && keep.qr !== drop.qr) { // two different tickets: both are needed, on the right date
    const t = keep.cat === 'plan' ? { date: keep.date, time: keep.time || '' } : { in: keep.in, out: keep.out };
    await saveItem({ ...drop, ...t, okc: [...(drop.okc || []), keep.id] }, true); return toast('Both have a QR code, so both stay, on the same date');
  }
  const f = fillPlan(keep, drop), x = { ...keep, ...f.set }; if (keep.cat === 'plan' && !keep.time && keep.date !== drop.date) delete x.time; // a time that belongs to the wrong date
  if (!x.qr && drop.qr) x.qr = drop.qr; if (drop.photos && drop.photos.length) x.photos = [...(x.photos || []), ...drop.photos.filter(p => !(x.photos || []).some(q => q.id === p.id))];
  if (drop.fav) x.fav = true;
  await saveItem(x, true); await deleteItem(drop.id); toast(`Kept ${cfWhen(x)}`);
}
// ---- from gOthers: what Google Calendar says about these entries. rows = {x, e}, evs = {ev, c}, used = events linked to an entry
const cfOff = (x, e, ev) => !e.start.date && ev.start.dateTime ? Math.abs(gmMs(e.start) - Date.parse(ev.start.dateTime)) >= 30 * 6e4 : (ev.start.date || ymd(Date.parse(ev.start.dateTime), itemTz(x))) !== x.date;
function cfScan(rows, evs, used) {
  const out = [], today = ymd(Date.now(), trip.tz);
  const rec = (x, { ev, c }, other) => {
    const tz = x.cat === 'flight' ? AP(x.from, x.fromTz).tz : itemTz(x), all = !!ev.start.date, ms = all ? null : Date.parse(ev.start.dateTime), day = all ? ev.start.date : ymd(ms, tz), r = { id: x.id, was: cfTimes(x), key: `${ev.id}@${ev.start.date || ms}`, cal: c.id, cn: c.summary || '', ev: ev.id, sum: String(ev.summary || '').slice(0, 90), day, times: gmTimes(ev), ed: gmEdit(ev), other: !!other };
    if (cfOk(x, r.key) || day < today && (x.date || x.in || x.dep).slice(0, 10) < today) return;
    if (x.cat === 'plan') { r.set = all ? { date: day } : { date: day, time: hm(ms, tz) }; if (all && x.time && x.date !== day) r.unset = 'time'; r.when = cfDay(day) + (all ? '' : ', ' + hm(ms, tz)); }
    else if (x.cat === 'stay') { const last = all ? addDays(ev.end.date, -1) : ymd(Date.parse(ev.end.dateTime), tz); if (last <= day) return; const at = (d, was) => wallToIso(d + 'T' + isoToWall(was, tz).slice(11, 16), tz); r.set = { in: at(day, x.in), out: at(last, x.out) }; r.when = cfDay(day) + ' to ' + cfDay(last); }
    else { if (all) return; const A = AP(x.to, x.toTz).tz; r.set = { dep: wallToIso(isoToWall(ev.start.dateTime, tz), tz), arr: wallToIso(isoToWall(ev.end.dateTime, A), A) }; r.when = `${dayLabel(ms, tz)}, ${hm(ms, tz)}`; }
    out.push(r);
  };
  for (const { x, e } of rows) {
    const mine = x.gxe && evs.find(r => r.ev.id === x.gxe && r.c.id === x.gxc);
    // linked, but it starts at another time (someone's note of "doors open", or one of them is wrong)
    if (mine && x.cat === 'plan' && cfOff(x, e, mine.ev)) { rec(x, mine); continue; }
    if (x.cat === 'flight') { if (!mine) for (const r of evs) if (!used.has(r.c.id + '|' + r.ev.id) && r.ev.start && flKey(r.ev.summary) === flKey(x.no) && x.no) { rec(x, r); break; } continue; }
    const w = cfWords(x.name);
    for (const r of evs) {
      const ev = r.ev; if (used.has(r.c.id + '|' + ev.id) || !ev.start || ev.recurringEventId || ev.status === 'cancelled' || !['default', 'fromGmail', undefined].includes(ev.eventType)) continue;
      const long = ev.start.date && ddiff(ev.start.date, ev.end.date) > 1; if ((x.cat === 'stay') !== !!long) continue;
      if (!cfSame(x.name, ev.summary, w)) continue;
      const day = ev.start.date || ymd(Date.parse(ev.start.dateTime), itemTz(x)), at = x.cat === 'plan' ? x.date : x.in.slice(0, 10);
      if (x.cat === 'plan' ? day === at : Math.abs(ddiff(day, at)) <= 1) continue; // the right day: another copy, not a disagreement
      if (Math.abs(ddiff(day, at)) > 14) continue;
      // the same thing on that day is already an entry of its own: two visits, both known
      if (rows.some(o => o.x !== x && o.x.cat === x.cat && (o.x.date || (o.x.in || '').slice(0, 10)) === day && cfSame(o.x.name, ev.summary))) continue;
      rec(x, r, !!x.gxe); break;
    }
  }
  return out;
}
