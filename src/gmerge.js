// ============ GOOGLE: use what's already there ============
// Before Waypoko adds an event or a task, it looks for the same thing in the user's other calendars and task lists (put there by
// hand, by Gmail or by another app). A match is linked and updated; Waypoko's own copy is removed or never made.
// Links on an entry: gxc/gxe = calendar and event id, gxh = hash of our times at the last sync, gxs = the event's times then,
// gxd = hash of the note text and place we added. gtl = the task list, when a to-do lives in another list than Waypoko's.
// Rules: titles stay as they are, other people's and apps' events are never deleted, Gmail's own events (Google allows no edits)
// are linked but not changed, and booking codes only go to the main calendar (others may be shared).
const gMergeOn = () => store.get('g:mergeOn', true);
const gWide = () => gMergeOn() && !!(G.granted.events && G.granted.callist);
const GX = ['gxc', 'gxe', 'gxh', 'gxs', 'gxd'];
const gUnlink = x => { for (const k of GX) delete x[k]; x.gevu = new Date().toISOString(); };
const GM_STOP = new Set(['from', 'trip', 'with', 'stay', 'hotel', 'flight', 'tour', 'ticket', 'tickets', 'entry', 'invite', 'japan', 'tokyo', 'day', 'the', 'and', 'for', 'visit', 'check', 'booking']);
const gmNorm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/(\p{L})[-’'](?=\p{L})/gu, '$1').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const gmWords = s => new Set(gmNorm(s).split(' ').filter(w => (w.length > 2 || /[^\x00-\x7f]/.test(w)) && !GM_STOP.has(w)));
const gmText = s => String(s || '').replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n').replace(/<[^>]+>/g, '');
const gmTimes = ev => JSON.stringify([ev.start && (ev.start.date || Date.parse(ev.start.dateTime)), ev.end && (ev.end.date || Date.parse(ev.end.dateTime))]);
// Can the event be changed? Not Gmail's own, not invitations from someone else, not in a calendar we can only read
const gmEdit = ev => ev.eventType !== 'fromGmail' && !ev.locked && (!ev.organizer || !!ev.organizer.self || !!ev.guestsCanModify);
const gmMs = at => at.date ? null : Date.parse(wallToIso(at.dateTime.slice(0, 16), at.timeZone || 'UTC'));
// The event's clock time as someone would read it: in its own zone, and in its calendar's zone
const gmWalls = (ev, tz) => [...new Set([ev.start.timeZone, tz].filter(Boolean))].map(z => isoToWall(ev.start.dateTime, z));
// Right clock time in the wrong time zone ("12:00" in Tokyo saved as 12:00 in Oslo)
const gmWrongZone = (e, ev, tz) => !e.start.date && !!ev.start.dateTime && gmMs(e.start) !== Date.parse(ev.start.dateTime) && gmWalls(ev, tz).includes(e.start.dateTime.slice(0, 16));
// How well event ev fits entry x (e = what Waypoko would write for it); 0 = not the same thing
function gmScore(x, e, ev, tz) {
  if (!ev.start || ev.status === 'cancelled' || ev.recurringEventId || !['default', 'fromGmail', undefined].includes(ev.eventType)) return 0;
  if ((ev.attendees || []).some(a => a.self && a.responseStatus === 'declined')) return 0;
  const eDay = (e.start.date || e.start.dateTime).slice(0, 10), eTz = e.start.timeZone || itemTz(x), all = !!ev.start.date;
  const days = all ? [ev.start.date] : [...gmWalls(ev, tz), isoToWall(ev.start.dateTime, eTz)].map(w => w.slice(0, 10));
  const ms = gmMs(e.start), near = ms != null && !all, off = near ? Math.abs(ms - Date.parse(ev.start.dateTime)) / 36e5 : 0;
  if (!gmEdit(ev) && near && off > .25) return 0; // can't be corrected: keep our own, right one
  const key = flKey(ev.summary), isFl = /^[A-Z]|[A-Z]\d/.test(key) && /\d$/.test(key), text = [ev.summary, gmText(ev.description), ev.location].join(' ');
  const code = (x.codes || []).some(c => { const k = String(c.c || '').replace(/\s/g, ''); return k.length >= 6 && text.replace(/\s/g, '').includes(k); });
  const mine = gmWords(x.name), theirs = gmWords(ev.summary); let s = 0;
  const shared = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n; };
  if (x.cat === 'flight') { if (key && key === flKey(x.no) && days.includes(eDay)) s = 4; }
  else if (isFl) return 0;
  else if (x.cat === 'stay') {
    if (!days.some(d => Math.abs(ddiff(d, eDay)) <= 1)) return 0;
    const n = shared(mine, gmWords(text)); if (mine.size && (code || (n >= Math.min(2, mine.size) && n / mine.size >= .6))) s = 2 + n / mine.size;
  } else {
    if (!days.includes(eDay)) return 0;
    if (all && ddiff(ev.start.date, ev.end.date) > 1) return 0;
    if (near && off > 3 && !gmWrongZone(e, ev, tz)) return 0;
    const n = shared(mine, theirs), min = Math.min(mine.size, theirs.size), a = gmNorm(x.name), b = gmNorm(ev.summary);
    const inside = a === b || (a.split(' ').length > 1 && b.split(' ').length > 1 && ((' ' + b + ' ').includes(' ' + a + ' ') || (' ' + a + ' ').includes(' ' + b + ' ')));
    if (inside || code || (n >= 2 && n / min >= .7)) s = 2 + (inside ? 1 : n / (min || 1));
  }
  return s && s + (gmEdit(ev) ? 1 : 0) + (near && !off ? .5 : 0) + (ev.extendedProperties && ev.extendedProperties.private && ev.extendedProperties.private.wp === x.id ? 5 : 0);
}
// Our note (and codes, in the main calendar) as one block under what the event already says; replaced as a whole next time
function gmDescription(x, ev, primary) {
  const old = String(ev.description || ''), plain = /<br|<\/?p>/i.test(old) ? gmText(old) : old;
  const before = plain.replace(/\n*From Waypoko:\n(?:[^\n]+\n?)*/, '\n').trim(), have = gmNorm(before);
  const codes = primary ? (x.codes || []).filter(c => c.c && !before.replace(/\s/g, '').includes(String(c.c).replace(/\s/g, ''))).map(c => (c.l ? c.l + ': ' : '') + c.c) : [];
  const add = [...String(x.note || '').split('\n').map(l => l.trim()).filter(l => l && !have.includes(gmNorm(l))), ...codes];
  return add.length ? [before, 'From Waypoko:\n' + add.join('\n')].filter(Boolean).join('\n\n') : before === plain.trim() ? old : before;
}
// What to change on a linked event. first = just linked: only mend and fill in; later: pass on what changed in Waypoko
function gmPatch(x, e, ev, cal, first) {
  const p = {}, times = JSON.stringify([e.start, e.end]), newer = +x.updated > Date.parse(ev.updated || 0);
  const move = first ? gmWrongZone(e, ev, cal.timeZone) || (x.cat === 'flight' && newer && !e.start.date && gmMs(e.start) !== Date.parse(ev.start.dateTime || 0)) : gHash(times) !== x.gxh;
  if (move) {
    p.start = { date: null, dateTime: null, ...e.start }; p.end = { date: null, dateTime: null, ...e.end };
    if (x.cat === 'plan' && ev.start.dateTime && e.start.dateTime) { const tz = e.start.timeZone, len = Date.parse(ev.end.dateTime) - Date.parse(ev.start.dateTime); p.end.dateTime = isoToWall(new Date(gmMs(e.start) + len).toISOString(), tz) + ':00'; } // keep how long it lasts
  }
  const extra = gHash(JSON.stringify([x.note || '', cal.primary ? x.codes || [] : 0, e.location]));
  if (first || extra !== x.gxd) {
    const d = gmDescription(x, ev, cal.primary); if (d !== String(ev.description || '')) p.description = d;
    const a = gmWords(e.location), b = gmWords(ev.location); if (x.cat !== 'flight' && e.location && e.location !== ev.location && (!ev.location || (a.size > b.size && [...b].every(w => a.has(w))))) p.location = e.location;
  }
  if (first || Object.keys(p).length) p.extendedProperties = { private: { wp: x.id } };
  return { p: Object.keys(p).length ? p : null, h: gHash(times), d: extra };
}
const gmDrop = (ownBase, id) => gApi(ownBase + '/' + encodeURIComponent(id), { method: 'DELETE' }).catch(e => { if (![404, 410].includes(e.status)) throw e; });
// One pass over the other calendars: refresh links, find new ones, remove our own copies of what is linked
async function gOthers(out, ownId, interactive) {
  const own = 'calendar/v3/calendars/' + encodeURIComponent(ownId) + '/events', path = (c, e) => 'calendar/v3/calendars/' + encodeURIComponent(c) + '/events' + (e ? '/' + encodeURIComponent(e) : '');
  const all = Object.values(out).flatMap(b => b.items.map(x => ({ x, b })));
  if (!gMergeOn()) { for (const { x } of all) if (x.gxe) gUnlink(x); store.set('conf', []); return; } // switched off: back to our own copies
  if (!gWide()) return;
  const rows = all.map(h => ({ ...h, e: gEvent(h.x) }));
  for (const { x, e } of rows) if (x.gxe && !e) gUnlink(x);
  const todo = rows.filter(r => r.e), fresh = todo.some(({ x, e }) => x.gxe ? x.gev || gHash(JSON.stringify([e.start, e.end])) !== x.gxh : !x.gev);
  if (!interactive && !fresh && Date.now() - (G.wideAt || 0) < 15 * 6e4) return;
  const cl = await gApi('calendar/v3/users/me/calendarList?maxResults=250'), cals = (cl && cl.items || []).filter(c => c.id !== ownId && !c.deleted && ['owner', 'writer'].includes(c.accessRole));
  const recent = Date.now() - 60 * 864e5, used = new Set(), conf = [];
  for (const b of Object.values(out)) {
    const mine = todo.filter(r => r.b === b); if (!mine.length) continue;
    const ds = mine.flatMap(({ e }) => [e.start, e.end].map(t => Date.parse((t.date || t.dateTime).slice(0, 10)))), lo = Math.min(...ds), hi = Math.max(...ds);
    if (hi < recent) continue; // a trip long past
    const evs = [];
    for (const c of cals) {
      let page = '';
      do {
        const q = new URLSearchParams({ singleEvents: 'true', maxResults: '250', timeMin: new Date(lo - 2 * 864e5).toISOString(), timeMax: new Date(hi + 2 * 864e5).toISOString() }); if (page) q.set('pageToken', page);
        const j = await gApi(path(c.id) + '?' + q); for (const ev of j && j.items || []) evs.push({ ev, c }); page = j && j.nextPageToken || '';
      } while (page);
    }
    const at = new Map(evs.map(r => [r.c.id + '|' + r.ev.id, r]));
    // links made earlier
    for (const { x, e } of mine) {
      if (!x.gxe) continue; const k = x.gxc + '|' + x.gxe; let r = at.get(k);
      if (!r) { const c = cals.find(c => c.id === x.gxc), ev = c && await gApi(path(c.id, x.gxe)).catch(er => { if ([404, 410].includes(er.status)) return null; throw er; }); r = ev && ev.status !== 'cancelled' ? { ev, c } : null; }
      if (!r || used.has(k)) { gUnlink(x); continue; } // gone from Google: look again below, else our own copy comes back
      used.add(k);
      const s = gmTimes(r.ev);
      if (x.gxs && x.gxh && s !== x.gxs && gHash(JSON.stringify([e.start, e.end])) !== x.gxh && x.cat === 'plan' && cfOff(x, e, r.ev)) continue; // moved in both places: cfScan asks which is right
      if (s !== x.gxs && gHash(JSON.stringify([e.start, e.end])) === x.gxh && x.cat === 'plan') { // moved in Google, not here: take the new time
        if (r.ev.start.date) { x.date = r.ev.start.date; delete x.time; } else { const t = Date.parse(r.ev.start.dateTime), tz = itemTz(x); x.date = ymd(t, tz); x.time = hm(t, tz); }
        x.updated = Date.now(); x.gxs = s; const e2 = gEvent(x); if (e2) x.gxh = gHash(JSON.stringify([e2.start, e2.end])); x.gevu = new Date().toISOString(); continue;
      }
      await gmWrite(x, e, r, false, path);
    }
    // new links, best fit first; each event goes to one entry
    const pairs = [];
    for (const { x, e } of mine) if (!x.gxe) for (const r of evs) { const s = gmScore(x, e, r.ev, r.c.timeZone); if (s) pairs.push({ x, e, r, s, k: r.c.id + '|' + r.ev.id }); }
    pairs.sort((p, q) => q.s - p.s);
    for (const { x, e, r, k } of pairs) { if (x.gxe || used.has(k)) continue; used.add(k); await gmWrite(x, e, r, true, path); }
    conf.push(...cfScan(mine, evs, used));
    for (const { x } of mine) if (x.gxe && x.gev) { await gmDrop(own, x.gev); x.gev = ''; delete x.gcalh; x.gevu = new Date().toISOString(); }
  }
  G.wideAt = Date.now(); store.set('conf', conf);
}
async function gmWrite(x, e, r, first, path) {
  const { ev, c } = r;
  const w = gmPatch(x, e, ev, c, first); let now = ev;
  if (w.p && gmEdit(ev)) try { now = await gApi(path(c.id, ev.id) + '?sendUpdates=none', { method: 'PATCH', body: JSON.stringify(w.p) }); }
    catch (er) { if (![400, 403].includes(er.status) || er.busy) throw er; if (first) return; } // Google won't allow it: leave that event alone
  r.ev = now; // cfScan compares with the event as it is now
  if (first || w.p) x.gevu = new Date().toISOString();
  Object.assign(x, { gxc: c.id, gxe: ev.id, gxh: w.h, gxd: w.d, gxs: gmTimes(now) });
}

// ---- to-dos: the same, over the other task lists. A match has the same title and no conflicting due date.
const gtTitle = s => gmNorm(String(s || '').replace(/^\s*to-?do:\s*/i, ''));
async function gOtherTasks(out, ls, ownId, interactive) {
  const xs = Object.values(out).flatMap(b => b.items).filter(x => x.cat === 'task' && x.name);
  const unlink = x => { for (const k of ['gtl', 'gtask', 'gtaskh']) delete x[k]; x.gtu = new Date().toISOString(); };
  if (!gMergeOn()) { for (const x of xs) if (x.gtl) unlink(x); return; }
  if (!xs.length || (!interactive && !xs.some(x => !x.gtask || (x.gtl && x.gtaskh !== gtHash(x))) && Date.now() - (G.tasksAt || 0) < 15 * 6e4)) return;
  const got = new Map(), base = l => 'tasks/v1/lists/' + encodeURIComponent(l) + '/tasks';
  for (const l of ls) if (l.id !== ownId) {
    let page = ''; do { const q = new URLSearchParams({ maxResults: '100', showCompleted: 'true', showHidden: 'true' }); if (page) q.set('pageToken', page); const j = await gApi(base(l.id) + '?' + q); for (const t of j && j.items || []) if (!t.deleted) got.set(l.id + '|' + t.id, { t, l }); page = j && j.nextPageToken || ''; } while (page);
  }
  const used = new Set(), due = t => t.due ? t.due.slice(0, 10) : '';
  for (const x of xs) if (x.gtl) {
    const k = x.gtl + '|' + x.gtask, r = got.get(k); if (!r || used.has(k)) { unlink(x); continue; } used.add(k);
    if (x.gtaskh !== gtHash(x)) { const t = await gApi(base(x.gtl) + '/' + encodeURIComponent(x.gtask), { method: 'PATCH', body: JSON.stringify(gtBody(x)) }); x.gtu = t.updated; x.gtaskh = gtHash(x); }
    else if (r.t.updated !== x.gtu) { x.due = due(r.t); x.done = r.t.status === 'completed'; x.gtu = r.t.updated; x.gtaskh = gtHash(x); x.updated = Date.now(); }
  }
  for (const x of xs) if (!x.gtl) {
    const hit = [...got].find(([k, { t }]) => !used.has(k) && t.title && gtTitle(t.title) === gtTitle(x.name) && (!x.due || !t.due || x.due === due(t)) && (x.done || t.status !== 'completed'));
    if (!hit) continue; const [k, { t, l }] = hit, mine = x.gtask; used.add(k);
    if (!x.due && t.due) { x.due = due(t); x.updated = Date.now(); }
    const r = await gApi(base(l.id) + '/' + encodeURIComponent(t.id), { method: 'PATCH', body: JSON.stringify({ ...gtBody(x), ...(!t.notes && x.note ? { notes: String(x.note).slice(0, 8000) } : {}) }) });
    Object.assign(x, { gtl: l.id, gtask: t.id, gtu: r.updated, gtaskh: gtHash(x) });
    if (mine) await gApi(base(ownId) + '/' + encodeURIComponent(mine), { method: 'DELETE' }).catch(e => { if (![404, 410].includes(e.status)) throw e; });
  }
  G.tasksAt = Date.now();
}
const gtBody = x => { const b = taskBody(x); delete b.title; delete b.notes; return b; }, gtHash = x => gHash(JSON.stringify(gtBody(x)));
