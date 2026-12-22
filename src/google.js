// ============ GOOGLE: Drive app storage, a "Waypoko" calendar and task list ============
// Sign-in is Android's own (GoogleAuth plugin, nGoogleToken in native.js): Google blocks web sign-in in WebViews.
// - Drive: one file, waypoint.json, in the app's hidden appDataFolder (scope drive.appdata: Waypoko can't see other files).
// - Calendar: a calendar named "Waypoko" that the app creates (scope calendar.app.created). With calendar.events and
//   calendar.calendarlist.readonly it also links entries to events already in the user's other calendars (gmerge.js).
// - Tasks: a task list named "Waypoko" ; to-dos already in another list are linked there instead (gmerge.js).
const G_SCOPES = { drive: 'https://www.googleapis.com/auth/drive.appdata', cal: 'https://www.googleapis.com/auth/calendar.app.created', tasks: 'https://www.googleapis.com/auth/tasks',
  events: 'https://www.googleapis.com/auth/calendar.events', callist: 'https://www.googleapis.com/auth/calendar.calendarlist.readonly' };
const G_WIDE = ['events', 'callist'];
const G = { state: store.get('g:on', false) ? 'paused' : 'off', msg: '', note: '', at: store.get('g:at', 0), busy: false, again: false, token: null, granted: {}, until: 0, wait: 0, partOff: {} };
const gOn = () => store.get('g:on', false);
let gQuiet = false, gT = 0;

// ---- changes made on this device schedule a sync
{ const set = store.set, SYNCED = new Set(['trip', 'items', 'people', 'library']); store.set = (k, v) => { set(k, v); if (SYNCED.has(k) && !gQuiet) gSchedule(); }; }
// Changes are batched: a sync starts 20 s after the last change (sooner when the app goes to the background), and never
// before a Google "busy" back-off has run out. Background syncs are spaced at least a minute apart.
function gSchedule(ms = 20000) {
  if (!gOn()) return; clearTimeout(gT);
  const at = Math.max(Date.now() + ms, G.until, (G.lastRun || 0) + (ms < 2000 ? 0 : 6e4));
  gT = setTimeout(() => gSync(false), at - Date.now()); G.pending = true;
}
// Deletions are remembered so other devices (and Google) delete them too, instead of copying them back.
function tombAdd(key, x) { const t = store.get('tomb', {}); t[key] = { t: Date.now(), ...(x && x.gev ? { gev: x.gev } : {}), ...(x && x.gtask && !x.gtl ? { gtask: x.gtask } : {}) }; store.set('tomb', t); gSchedule(); }

// Loading a file brings back anything in it that was deleted earlier.
function untomb(b) {
  if (!b || !b.trip) return; const t = store.get('tomb', {}); let n = 0;
  for (const k of ['trip:' + b.trip.id, ...(b.items || []).map(x => x.id), ...(b.people || []).map(p => 'p:' + p.id)]) if (t[k]) { delete t[k]; n++; }
  if (n) store.set('tomb', t);
}

// ---- sign-in
async function gToken(interactive) {
  const t = store.get('g:tok', null);
  const ask = interactive && t && gMergeOn() && !store.get('g:wideNo') && G_WIDE.some(k => !(t.granted || {})[k]); // newer permission, not asked for yet
  if (t && t.exp > Date.now() + 6e4 && !ask) { G.token = t.token; G.granted = t.granted || {}; return t.token; }
  G.token = null;
  if (NATIVE) return nGoogleToken(interactive);
  if (!interactive) return null;
  throw Object.assign(new Error('Google sign-in works in the Android app'), { code: 'denied' });
}
async function gConnect() {
  try { await gToken(true); } catch (e) { return gFail(e, true); }
  if (!G.granted.drive) { G.state = 'error'; G.msg = 'Waypoko needs “See, create and delete its own configuration data in your Google Drive” to save your trips. Connect again and tick it.'; if (blank()) toast(G.msg, 6000); return gRefresh(); }
  store.set('g:on', true); closeSheet(); toast('Connected to Google'); gSync(false);
}
function gDisconnect() {
  const t = store.get('g:tok', null);
  if (t) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(t.token), { method: 'POST' }).catch(() => {});
  store.set('g:tok', null); store.set('g:on', false); G.token = null; G.state = 'off'; G.msg = ''; clearTimeout(gT); closeSheet(); gRefresh(); toast('Disconnected from Google. Your trips stay on this device and in Drive.');
}
function gFail(e, interactive) {
  const c = e && e.code, st = e && e.status;
  // Only a sync the user started (or the welcome screen) says so in a toast; background syncs just show their state in Settings
  const say = () => { if (interactive || blank()) toast(G.msg || 'Google sign-in didn’t work.', 6000); };
  setTimeout(say, 0);
  if (e && e.busy) { // Google's rate limits: wait 2, 4, 8 … up to 30 minutes, then try again on its own
    G.wait = Math.min(30, (G.wait || 1) * 2); G.until = Date.now() + G.wait * 6e4; G.state = 'paused';
    G.msg = `Google asked Waypoko to slow down. It tries again in ${G.wait} minutes; your changes are safe on this device.`; gSchedule(0); return gRefresh();
  }
  if (c === 'noclient') { G.state = 'setup'; G.msg = ''; }
  else if (c === 'auth' || c === 'popup_closed' || c === 'popup_failed_to_open' || c === 'access_denied' || c === 'denied') { G.state = 'paused'; G.msg = c === 'popup_failed_to_open' ? 'The Google window was blocked. Allow pop-ups for this site, then try again.' : c === 'auth' ? 'Google sign-in has expired. Tap Sync now to reconnect.' : c === 'denied' && NATIVE && e.message && !/cancel/i.test(e.message) ? 'Google sign-in didn’t work: ' + e.message : 'Google sign-in wasn’t finished.'; }
  else if (navigator.onLine === false) { G.state = 'paused'; G.msg = 'You’re offline. Changes will sync when you’re back online.'; }
  else { G.state = 'error'; G.msg = `Google didn’t accept the sync${st ? ` (error ${st}${e.reason ? ', ' + e.reason : ''}${e.part ? ', ' + e.part : ''})` : ''}. Your data is safe on this device; try again later.`; }
  gRefresh();
}
function gRefresh() { if (view === 'settings' || view === 'plan' || view === 'map') safeRender(); }

// ---- REST helper
async function gApi(path, opt = {}) {
  if (!G.token) throw Object.assign(new Error('auth'), { code: 'auth' });
  const r = await fetch(/^https:/.test(path) ? path : 'https://www.googleapis.com/' + path, { ...opt, headers: { ...(opt.body ? { 'Content-Type': 'application/json' } : {}), ...(opt.headers || {}), Authorization: 'Bearer ' + G.token } });
  if (r.status === 401) { store.set('g:tok', null); G.token = null; throw Object.assign(new Error('auth'), { code: 'auth' }); }
  if (r.status === 204) return null;
  if (!r.ok) {
    const body = await r.text().catch(() => ''); let reason = ''; try { const j = JSON.parse(body).error; reason = (j.errors && j.errors[0] && j.errors[0].reason) || j.status || ''; } catch {}
    const busy = r.status === 429 || (r.status === 403 && /rate|quota|usageLimit/i.test(reason)) || r.status >= 500;
    // Short waits for a busy Google, then give up for this run (gFail backs off for minutes)
    if (busy && (opt.tries || 0) < 3) { const ra = +r.headers.get('Retry-After') || 0; await new Promise(z => setTimeout(z, Math.min(20, ra || 2 ** (opt.tries || 0) * 1.5 + Math.random()) * 1000)); return gApi(path, { ...opt, tries: (opt.tries || 0) + 1 }); }
    const e = new Error('google ' + r.status); e.status = r.status; e.reason = reason; e.busy = busy; throw e;
  }
  if (opt.method && opt.method !== 'GET') await new Promise(z => setTimeout(z, 120)); // spread out writes (Calendar dislikes bursts)
  const txt = await r.text(); if (!txt) return null;
  try { return JSON.parse(txt); } catch { return txt; }
}
const gHash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };

// ---- Drive app data
async function driveFind() {
  const j = await gApi('drive/v3/files?' + new URLSearchParams({ spaces: 'appDataFolder', q: "name = 'waypoint.json' and trashed = false", fields: 'files(id,modifiedTime)', orderBy: 'modifiedTime desc', pageSize: '10' }));
  return j && j.files && j.files[0] || null;
}
async function driveWrite(id, data) {
  const body = JSON.stringify(data);
  if (id) return gApi(`upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=media&fields=id`, { method: 'PATCH', body });
  const b = 'wp' + uid(), meta = JSON.stringify({ name: 'waypoint.json', parents: ['appDataFolder'], mimeType: 'application/json' });
  return gApi('upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--` });
}

// ---- merging this device with the copy in Drive: newest change wins, per entry and per traveller
const G_LINK = ['gev', 'gevu', 'gcalh', 'gtask', 'gtu', 'gtaskh', 'gtl', 'noCal', 'gxc', 'gxe', 'gxh', 'gxs', 'gxd'];
function mergeOne(a, b) {
  const [w, l] = (+b.updated || 0) > (+a.updated || 0) ? [b, a] : [a, b], o = { ...w };
  const link = String(l.gevu || '') > String(w.gevu || '') || String(l.gtu || '') > String(w.gtu || '') || (!w.gev && !w.gtask && (l.gev || l.gtask)) ? l : w;
  for (const k of G_LINK) { if (link[k] !== undefined) o[k] = link[k]; else delete o[k]; }
  const lp = (a.photos || []).filter(p => p.local); if (lp.length) o.photos = [...(o.photos || []).filter(p => !p.local), ...lp];
  return o;
}
function mergeList(a = [], b = []) { const m = new Map(a.map(x => [x.id, x])); for (const y of b) m.set(y.id, m.has(y.id) ? mergeOne(m.get(y.id), y) : y); return [...m.values()]; }
const localBundles = () => {
  const out = {}; for (const [k, b] of Object.entries(lib())) if (b && b.trip) out[b.trip.id || k] = b;
  if (items.length || store.get('trip', null)) out[trip.id] = { trip, people, items };
  return out;
};
function mergeIn(rem) {
  const tomb = { ...(rem.tomb || {}) };
  for (const [k, v] of Object.entries(store.get('tomb', {}))) if (!tomb[k] || tomb[k].t < v.t) tomb[k] = { ...tomb[k], ...v };
  const loc = localBundles(), rb = {};
  if (rem.trip && rem.trip.id) rb[rem.trip.id] = { trip: rem.trip, people: rem.people || [], items: rem.items || [] };
  for (const b of Object.values(rem.library || {})) if (b && b.trip && b.trip.id) rb[b.trip.id] = b;
  const out = {};
  for (const id of new Set([...Object.keys(loc), ...Object.keys(rb)])) {
    const a = loc[id], b = rb[id], tt = tomb['trip:' + id];
    if (tt && tt.t >= Math.max(+(a && a.trip.updated) || 0, +(b && b.trip.updated) || 0)) continue; // trip removed on some device
    out[id] = !a || !b ? clone(a || b) : { trip: (+b.trip.updated || 0) > (+a.trip.updated || 0) ? b.trip : a.trip, people: mergeList(a.people, b.people), items: mergeList(a.items, b.items) };
  }
  for (const b of Object.values(out)) {
    b.items = (b.items || []).filter(x => !(tomb[x.id] && tomb[x.id].t >= (+x.updated || 0)));
    b.people = (b.people || []).filter(p => !(tomb['p:' + p.id] && tomb['p:' + p.id].t >= (+p.updated || 0)));
  }
  return { out, tomb };
}
function applyBundles(out, openId) {
  gQuiet = true;
  try {
    const id = out[openId] ? openId : out[trip.id] ? trip.id : Object.keys(out)[0];
    if (id) { const b = out[id]; trip = { ...DEFAULT_TRIP, ...b.trip }; people = b.people || []; items = b.items || []; store.set('trip', trip); store.set('people', people); store.set('items', items); }
    const l = {}; for (const [k, b] of Object.entries(out)) if (k !== id) l[k] = b; setLib(l);
  } finally { gQuiet = false; }
  applyHue();
}

// ---- Calendar: one "Waypoko" calendar; events carry the entry id, so only Waypoko's own events are touched
function gEvent(x) {
  if (x.noCal || !['flight', 'stay', 'plan'].includes(x.cat) || (x.cat === 'plan' && !x.date)) return null;
  let c; try { c = toCal(x); } catch { return null; }
  const ok = s => /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s || '');
  if (!c || !ok(c.startTime) || !ok(c.endTime)) return null;
  // Google refuses (400) an end that isn't after the start and unknown time zones: mend both rather than fail
  let tz = c.timeZone; try { Intl.DateTimeFormat('en', { timeZone: tz }); } catch { tz = ''; } if (!tz) tz = 'UTC';
  if (c.endTime.slice(0, c.allDay ? 10 : 16) <= c.startTime.slice(0, c.allDay ? 10 : 16)) c.endTime = c.allDay ? addDays(c.startTime.slice(0, 10), 1) + 'T00:00:00' : isoToWall(new Date(Date.parse(wallToIso(c.startTime.slice(0, 16), tz)) + 36e5).toISOString(), tz) + ':00';
  const at = (s) => c.allDay ? { date: s.slice(0, 10) } : { dateTime: s, timeZone: tz };
  return { summary: c.summary, location: c.location || '', description: String(c.description || '').replace(/Added from Waypo(int|ko)/, 'From Waypoko'), start: at(c.startTime), end: at(c.endTime), extendedProperties: { private: { wp: x.id } } };
}
async function gCalendar(out, rem, tomb, interactive) {
  let id = store.get('g:cal', '') || (rem.google && rem.google.cal) || '';
  if (id) try {
    const c = await gApi('calendar/v3/calendars/' + encodeURIComponent(id));
    if (c && c.summary === 'Waypoint') await gApi('calendar/v3/calendars/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ summary: 'Waypoko', description: 'Flights, stays and plans from Waypoko' }) }).catch(() => {}); // the app's old name
  } catch (e) { if (e.status === 404 || e.status === 403) id = ''; else throw e; }
  if (!id) { const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'UTC'; } })(); id = (await gApi('calendar/v3/calendars', { method: 'POST', body: JSON.stringify({ summary: 'Waypoko', description: 'Flights, stays and plans from Waypoko', timeZone: tz }) })).id; store.set('g:calsync', ''); }
  store.set('g:cal', id);
  const base = 'calendar/v3/calendars/' + encodeURIComponent(id) + '/events';
  // what changed in Google since the last sync
  let st = store.get('g:calsync', ''), page = '', evs = [];
  for (;;) {
    const q = new URLSearchParams({ maxResults: '250', showDeleted: 'true' }); if (st) q.set('syncToken', st); if (page) q.set('pageToken', page);
    let j; try { j = await gApi(base + '?' + q); } catch (e) { if (e.status === 410 && st) { st = ''; page = ''; evs = []; continue; } throw e; }
    evs.push(...(j.items || [])); page = j.nextPageToken || ''; if (!page) { st = j.nextSyncToken || ''; break; }
  }
  const all = Object.values(out).flatMap(b => b.items.map(x => ({ x, b }))), byWp = new Map(all.map(h => [h.x.id, h])), byEv = new Map(all.filter(h => h.x.gev).map(h => [h.x.gev, h]));
  const open = out[trip.id] || Object.values(out)[0];
  for (const ev of evs) {
    const wp = ev.extendedProperties && ev.extendedProperties.private && ev.extendedProperties.private.wp, h = (wp && byWp.get(wp)) || byEv.get(ev.id);
    if (ev.status === 'cancelled') { if (h && h.x.gev === ev.id) { Object.assign(h.x, { gev: '', noCal: true, updated: Date.now() }); } continue; } // deleted in Google: stop syncing that entry
    if (!h) {
      if (wp && tomb[wp]) { await gApi(base + '/' + encodeURIComponent(ev.id), { method: 'DELETE' }).catch(() => {}); continue; }
      if (wp || !open || !ev.start) continue;
      const it = { id: uid(), cat: 'plan', name: ev.summary || 'Event', gev: ev.id, gevu: ev.updated, updated: Date.now() }; // made in the Waypoko calendar: becomes a plan
      if (ev.location) it.place = ev.location; if (ev.description) it.note = ev.description;
      if (ev.start.date) it.date = ev.start.date; else { const t = Date.parse(ev.start.dateTime); it.date = ymd(t, open.trip.tz || trip.tz); it.time = hm(t, open.trip.tz || trip.tz); }
      it.gcalh = gHash(JSON.stringify(gEvent(it))); open.items.push(it); continue;
    }
    const x = h.x; if (ev.updated === x.gevu) continue;
    if (x.cat === 'plan') { // edited in Google: take the new name, place and time
      x.name = ev.summary || x.name; if (ev.location != null) x.place = ev.location;
      if (ev.start && ev.start.date) { x.date = ev.start.date; delete x.time; } else if (ev.start && ev.start.dateTime) { const t = Date.parse(ev.start.dateTime), tz = h.b.trip.tz || trip.tz; x.date = ymd(t, tz); x.time = hm(t, tz); }
      x.updated = Date.now();
    }
    x.gev = ev.id; x.gevu = ev.updated; const e2 = gEvent(x); x.gcalh = e2 ? gHash(JSON.stringify(e2)) : x.gcalh;
  }
  // entries deleted in Waypoko
  for (const v of Object.values(tomb)) if (v.gev && !v.gdone) { await gApi(base + '/' + encodeURIComponent(v.gev), { method: 'DELETE' }).catch(e => { if (![404, 410].includes(e.status)) throw e; }); v.gdone = true; }
  await gOthers(out, id, interactive); // what is already in the other calendars
  // new and changed entries
  for (const { x } of all) {
    if (x.gxe) continue; const ev = gEvent(x);
    if (!ev) { if (x.gev && !x.noCal) { await gApi(base + '/' + encodeURIComponent(x.gev), { method: 'DELETE' }).catch(() => {}); x.gev = ''; } continue; }
    const hsh = gHash(JSON.stringify(ev)); if ((x.gev && x.gcalh === hsh) || x.gcalh === 'bad:' + hsh) continue;
    let r;
    try {
      try { r = x.gev ? await gApi(base + '/' + encodeURIComponent(x.gev), { method: 'PATCH', body: JSON.stringify(ev) }) : await gApi(base, { method: 'POST', body: JSON.stringify(ev) }); }
      catch (e) { if (x.gev && [404, 410].includes(e.status)) r = await gApi(base, { method: 'POST', body: JSON.stringify(ev) }); else throw e; }
    } catch (e) { if (e.status === 400) { x.gcalh = 'bad:' + hsh; gSkip(x, e); continue; } throw e; } // one entry Google won't take: skip it until it changes
    x.gev = r.id; x.gevu = r.updated; x.gcalh = hsh;
  }
  store.set('g:calsync', st);
}

// ---- Tasks: one "Waypoko" task list for to-dos
const taskBody = x => ({ title: String(x.name || 'To-do').slice(0, 1000), notes: String(x.note || '').slice(0, 8000), status: x.done ? 'completed' : 'needsAction', due: /^\d{4}-\d\d-\d\d$/.test(x.due || '') ? x.due + 'T00:00:00.000Z' : null, ...(x.done ? {} : { completed: null }) });
// Entries Google refused (400) are left out of the calendar or task list until they change; Settings names them
function gSkip(x, e) { (G.skipped = G.skipped || []).push((x.name || x.no || 'An entry') + (e.reason ? ` (${e.reason})` : '')); }
async function gTasks(out, rem, tomb, interactive) {
  let id = store.get('g:list', '') || (rem.google && rem.google.list) || '';
  const lists = await gApi('tasks/v1/users/@me/lists?maxResults=100'), ls = lists && lists.items || [];
  if (!id || !ls.some(l => l.id === id)) { const f = ls.find(l => l.title === 'Waypoko' || l.title === 'Waypoint'); id = f ? f.id : (await gApi('tasks/v1/users/@me/lists', { method: 'POST', body: JSON.stringify({ title: 'Waypoko' }) })).id; }
  const cur = ls.find(l => l.id === id); if (cur && cur.title === 'Waypoint') await gApi('tasks/v1/users/@me/lists/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ title: 'Waypoko' }) }).catch(() => {});
  store.set('g:list', id);
  const base = 'tasks/v1/lists/' + encodeURIComponent(id) + '/tasks';
  let page = '', got = [];
  for (;;) { const q = new URLSearchParams({ maxResults: '100', showCompleted: 'true', showHidden: 'true', showDeleted: 'true' }); if (page) q.set('pageToken', page); const j = await gApi(base + '?' + q); got.push(...(j && j.items || [])); if (!(page = j && j.nextPageToken)) break; }
  const byId = new Map(got.map(t => [t.id, t])), mapped = new Set(), gone = new Set(Object.values(tomb).map(v => v.gtask).filter(Boolean));
  for (const b of Object.values(out)) {
    b.items = b.items.filter(x => {
      if (x.cat !== 'task' || !x.gtask || x.gtl) return true;
      const t = byId.get(x.gtask); mapped.add(x.gtask);
      if (!t || t.deleted) { tomb[x.id] = { t: Date.now() }; return false; } // deleted in Google Tasks
      if (t.updated !== x.gtu) { x.name = t.title || x.name; x.note = t.notes || ''; x.due = t.due ? t.due.slice(0, 10) : ''; x.done = t.status === 'completed'; x.gtu = t.updated; x.gtaskh = gHash(JSON.stringify(taskBody(x))); x.updated = Date.now(); }
      return true;
    });
  }
  const open = out[trip.id] || Object.values(out)[0];
  for (const t of got) if (!t.deleted && t.title && !mapped.has(t.id) && !gone.has(t.id) && open) { // made in Google Tasks
    const x = { id: uid(), cat: 'task', name: t.title, note: t.notes || '', due: t.due ? t.due.slice(0, 10) : '', done: t.status === 'completed', gtask: t.id, gtu: t.updated, updated: Date.now() };
    x.gtaskh = gHash(JSON.stringify(taskBody(x))); open.items.push(x);
  }
  await gOtherTasks(out, ls, id, interactive);
  for (const v of Object.values(tomb)) if (v.gtask && !v.tdone) { await gApi(base + '/' + encodeURIComponent(v.gtask), { method: 'DELETE' }).catch(e => { if (![404, 410].includes(e.status)) throw e; }); v.tdone = true; }
  for (const b of Object.values(out)) for (const x of b.items) {
    if (x.cat !== 'task' || x.gtl) continue;
    const body = taskBody(x), hsh = gHash(JSON.stringify(body)); if ((x.gtask && x.gtaskh === hsh) || x.gtaskh === 'bad:' + hsh) continue;
    let r;
    try { r = x.gtask ? await gApi(base + '/' + encodeURIComponent(x.gtask), { method: 'PATCH', body: JSON.stringify({ ...body, id: x.gtask }) }) : await gApi(base, { method: 'POST', body: JSON.stringify(body) }); }
    catch (e) { if (e.status === 400) { x.gtaskh = 'bad:' + hsh; gSkip(x, e); continue; } throw e; }
    x.gtask = r.id; x.gtu = r.updated; x.gtaskh = hsh;
  }
}

// ---- one sync run: Drive → merge → Calendar → Tasks → this device → Drive
async function gSync(interactive) {
  if (G.busy) { G.again = true; return; }
  if (!interactive && Date.now() < G.until) return gSchedule(0);
  clearTimeout(gT); G.pending = false; G.lastRun = Date.now();
  try { if (!(await gToken(interactive))) { G.state = 'paused'; if (!G.msg) G.msg = 'Google sign-in has expired. Tap Sync now to reconnect.'; return gRefresh(); } }
  catch (e) { return gFail(e, interactive); }
  G.busy = true; G.state = 'syncing'; G.msg = ''; G.note = ''; G.skipped = []; gRefresh();
  try {
    const f = await driveFind(), rem = f ? (await gApi(`drive/v3/files/${encodeURIComponent(f.id)}?alt=media`)) || {} : {};
    if (rem && typeof rem !== 'object') throw new Error('bad file');
    const wasBlank = blank(), { out, tomb } = mergeIn(rem);
    // Calendar and Tasks are extras: if Google is busy there, the Drive backup still goes through, and that part waits
    const part = async (k, label, fn) => {
      if (!interactive && Date.now() < (G.partOff[k] || 0)) return;
      try { await fn(); G.partOff[k] = 0; }
      catch (e) { if (e.code === 'auth') throw e; G.partOff[k] = Date.now() + (e.busy ? 15 : 60) * 6e4; G.note = `${label} didn’t sync this time${e.status ? ` (error ${e.status}${e.reason ? ', ' + e.reason : ''})` : ''}; Waypoko tries again later.`; }
    };
    if (G.granted.cal && store.get('g:calOn', true)) await part('cal', 'The calendar', () => gCalendar(out, rem, tomb, interactive));
    if (G.granted.tasks && store.get('g:tasksOn', true)) await part('tasks', 'The task list', () => gTasks(out, rem, tomb, interactive));
    applyBundles(out, wasBlank && rem.trip ? rem.trip.id : trip.id);
    for (const [k, v] of Object.entries(isObj(rem.prefs) ? rem.prefs : {})) if (prefKey(k) && store.get(k, null) == null) store.set(k, v);
    const cut = Date.now() - 90 * 864e5; for (const [k, v] of Object.entries(tomb)) if (v.t < cut) delete tomb[k];
    store.set('tomb', tomb);
    if (G.skipped.length) G.note = (G.note ? G.note + ' ' : '') + `Google wouldn’t take ${G.skipped.length === 1 ? 'one entry' : G.skipped.length + ' entries'}, so ${G.skipped.length === 1 ? 'it stays' : 'they stay'} out of the calendar or task list until edited: ${G.skipped.slice(0, 3).join(', ')}.`;
    const doc = { ...backupData(), tomb, google: { cal: store.get('g:cal', ''), list: store.get('g:list', '') } };
    if (!f || JSON.stringify(doc) !== JSON.stringify(rem)) await driveWrite(f && f.id, doc); // nothing new: no write
    G.at = Date.now(); store.set('g:at', G.at); G.state = 'on'; G.wait = 0; G.until = 0;
    if (wasBlank && !blank()) { location.hash = 'map'; toast('Your trips are back from Google Drive'); }
    else if (wasBlank) toast('Signed in. No trips in Google Drive yet: plan or import one.', 5000);
  } catch (e) { gFail(e, interactive); }
  finally { G.busy = false; render(true); if (G.again) { G.again = false; gSchedule(); } }
}

// ---- UI
const gWhen = t => !t ? 'never' : Date.now() - t < 9e4 ? 'just now' : Date.now() - t < 864e5 ? 'at ' + hm(t, (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return trip.tz; } })()) : 'on ' + new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
function googleHTML() {
  if (inClaude) return '';
  const on = gOn(), s = G.state;
  const status = !on ? 'Back up all trips to your Google Drive and sync with your Google calendar and tasks.'
    : s === 'syncing' ? 'Syncing…' : s === 'on' ? `Synced ${gWhen(G.at)}.${G.pending ? ' Recent changes sync shortly.' : ''}${G.note ? ' ' + G.note : ''}` : G.msg || `Last synced ${gWhen(G.at)}.`;
  const opt = (k, label, scope) => `<label class="row" style="gap:10px;font-weight:600"><input type="checkbox" data-gopt="${k}"${store.get('g:' + k + 'On', true) && (!scope || G.granted[scope] !== false) ? ' checked' : ''}${scope && G.granted[scope] === false ? ' disabled' : ''}>${label}${scope && G.granted[scope] === false ? ' <span class="small muted">(not allowed when you connected)</span>' : ''}</label>`;
  return `<h2>Google ${info('Trips are saved in a hidden app folder in your Drive that only Waypoko can open. Photos and assistant keys stay on this device. <a href="privacy.html">Privacy policy</a> · <a href="terms.html">Terms of use</a>')}</h2><article class="card"><div class="row"><div class="tone">${ico('cloud')}</div><div><b>${on ? 'Google sync' : 'Save to Google'}</b><div class="small muted">${esc(status)}</div></div></div>
    ${on ? `<div class="stack" style="margin-top:12px;gap:8px">${opt('cal', 'Flights, stays and plans in the Waypoko calendar', 'cal')}${opt('tasks', 'To-dos in the Waypoko task list', 'tasks')}
      <div class="row" style="gap:6px">${opt('merge', 'Use events and tasks I already have')}${info('Before adding something, Waypoko looks for the same flight, stay, plan or to-do in your other calendars and task lists. If it’s there, that one is filled in and corrected, and Waypoko’s own copy is removed. Titles stay as they are and nothing of yours is deleted. Booking codes are only added in your main calendar, since others may be shared.')}</div>${gMergeOn() && G.token && !gWide() ? '<div class="small muted">Needs access to your calendars. <button class="btn plain" data-gwide style="min-height:36px">Allow</button></div>' : ''}</div>` : ''}
    <div class="btns">${on ? `<button class="btn fill" data-gsync${s === 'syncing' ? ' disabled' : ''}>${ico('sync', 's')}Sync now</button><button class="btn" data-gdisc>Disconnect</button>` : `<button class="btn fill" data-gconnect>${ico('cloud', 's')}Connect Google</button>`}</div>
    </article>`;
}
function gSyncLine() {
  const on = gOn(), s = G.state;
  const txt = !on ? 'Saved on this device' : s === 'syncing' ? 'Syncing with Google…' : s === 'on' ? `Synced with Google ${gWhen(G.at)}` : G.msg || 'Google sync paused';
  return `<div class="sync"><span class="chip ${on && s === 'on' ? 'ok' : s === 'error' ? 'warn' : ''}">${ico(on && s === 'on' ? 'check' : 'cloud', 'xs')}${on ? 'Google' : 'This device'}</span><span class="small muted">${esc(txt)}</span>${on && s !== 'syncing' ? `<button class="btn plain" data-gsync>${ico('sync', 's')}Sync</button>` : ''}</div>`;
}

// ---- start: sync on open, when the app comes back to the front, and every 5 minutes while it's open
if (!inClaude && gOn()) setTimeout(() => gSync(false), 1200);
document.addEventListener('visibilitychange', () => {
  if (!gOn()) return;
  if (document.visibilityState === 'hidden' && G.pending && Date.now() >= G.until) gSync(false); // leaving the app: send what's waiting
  else if (document.visibilityState === 'visible' && Date.now() - G.at > 3e5) gSchedule(1000);
});
setInterval(() => { if (document.visibilityState === 'visible' && gOn() && store.get('g:tok', null)) gSync(false); }, 5 * 6e4);
