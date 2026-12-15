// ============ GOOGLE (web version): sign-in, Drive app storage, a "Waypoint" calendar and task list ============
// Browser-only OAuth with Google Identity Services (token model): no server and no client secret.
// GOOGLE_CLIENT_ID is Waypoint's own OAuth client ID (type "Web application", origin https://mckack.github.io), so users
// only sign in. A copy hosted elsewhere can paste its own in Settings (store g:client). Client IDs are public by design;
// never put a secret here.
// - Drive: one file, waypoint.json, in the app's hidden appDataFolder (scope drive.appdata: Waypoint can't see other files).
// - Calendar: a calendar named "Waypoint" that the app creates (scope calendar.app.created: no access to other calendars).
// - Tasks: a task list named "Waypoint" (the tasks scope covers all lists; the app only ever reads and writes this one).
// Access tokens last an hour and the browser can't refresh them silently, so after that a tap on "Sync now" reconnects.
const GOOGLE_CLIENT_ID = '49986446541-qrjjcsmh3bgfdqhdodpih4heevtv9oo8.apps.googleusercontent.com';
const G_SCOPES = { drive: 'https://www.googleapis.com/auth/drive.appdata', cal: 'https://www.googleapis.com/auth/calendar.app.created', tasks: 'https://www.googleapis.com/auth/tasks' };
const GIS = 'https://accounts.google.com/gsi/client';
const G = { state: store.get('g:on', false) ? 'paused' : 'off', msg: '', at: store.get('g:at', 0), busy: false, again: false, token: null, granted: {} };
const gClient = () => String(store.get('g:client', '') || GOOGLE_CLIENT_ID).trim();
const gOn = () => store.get('g:on', false);
let gQuiet = false, gT = 0;

// ---- changes made on this device schedule a sync
{ const set = store.set, SYNCED = new Set(['trip', 'items', 'people', 'library']); store.set = (k, v) => { set(k, v); if (SYNCED.has(k) && !gQuiet) gSchedule(); }; }
function gSchedule(ms = 4000) { if (!gOn()) return; clearTimeout(gT); gT = setTimeout(() => gSync(false), ms); }
// Deletions are remembered so other devices (and Google) delete them too, instead of copying them back.
function tombAdd(key, x) { const t = store.get('tomb', {}); t[key] = { t: Date.now(), ...(x && x.gev ? { gev: x.gev } : {}), ...(x && x.gtask ? { gtask: x.gtask } : {}) }; store.set('tomb', t); gSchedule(); }

// Loading a file brings back anything in it that was deleted earlier.
function untomb(b) {
  if (!b || !b.trip) return; const t = store.get('tomb', {}); let n = 0;
  for (const k of ['trip:' + b.trip.id, ...(b.items || []).map(x => x.id), ...(b.people || []).map(p => 'p:' + p.id)]) if (t[k]) { delete t[k]; n++; }
  if (n) store.set('tomb', t);
}

// ---- sign-in
function gPreload() { if (!NATIVE && gClient() && !(window.google && google.accounts && google.accounts.oauth2)) loadScript(GIS).catch(() => {}); }
async function gToken(interactive) {
  const t = store.get('g:tok', null);
  if (t && t.exp > Date.now() + 6e4) { G.token = t.token; G.granted = t.granted || {}; return t.token; }
  G.token = null;
  if (NATIVE) return nGoogleToken(interactive);
  if (!interactive) return null;
  const id = gClient(); if (!id) throw Object.assign(new Error('No client ID'), { code: 'noclient' });
  await loadScript(GIS);
  return new Promise((res, rej) => {
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: id, scope: Object.values(G_SCOPES).join(' '), include_granted_scopes: true,
      callback: r => {
        if (!r || r.error) return rej(Object.assign(new Error(r && r.error || 'denied'), { code: r && r.error || 'denied' }));
        const granted = Object.fromEntries(Object.entries(G_SCOPES).map(([k, s]) => [k, google.accounts.oauth2.hasGrantedAnyScope(r, s)]));
        const tok = { token: r.access_token, exp: Date.now() + (+r.expires_in || 3600) * 1000, granted };
        store.set('g:tok', tok); G.token = tok.token; G.granted = granted; res(tok.token);
      },
      error_callback: e => rej(Object.assign(new Error(e && e.type || 'popup'), { code: e && e.type || 'popup' }))
    });
    tc.requestAccessToken({ prompt: gOn() ? '' : 'consent' });
  });
}
async function gConnect() {
  if (!gClient()) return openSheet('Connect Google', gSetupHTML());
  try { await gToken(true); } catch (e) { return gFail(e); }
  if (!G.granted.drive) { G.state = 'error'; G.msg = 'Waypoint needs “See, create and delete its own configuration data in your Google Drive” to save your trips. Connect again and tick it.'; if (blank()) toast(G.msg, 6000); return gRefresh(); }
  store.set('g:on', true); closeSheet(); toast('Connected to Google'); gSync(false);
}
function gDisconnect() {
  const t = store.get('g:tok', null);
  if (t && window.google && google.accounts && google.accounts.oauth2) try { google.accounts.oauth2.revoke(t.token, () => {}); } catch {}
  else if (t) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(t.token), { method: 'POST' }).catch(() => {});
  store.set('g:tok', null); store.set('g:on', false); G.token = null; G.state = 'off'; G.msg = ''; clearTimeout(gT); closeSheet(); gRefresh(); toast('Disconnected from Google. Your trips stay on this device and in Drive.');
}
function gFail(e) {
  const c = e && e.code, st = e && e.status;
  // The welcome screen and other views don't show G.msg, so say it in a toast there (with Android's own reason in the app)
  const say = () => { if (blank() || !['settings', 'plan', 'map'].includes(view)) toast(G.msg || 'Google sign-in didn’t work.', 6000); };
  setTimeout(say, 0);
  if (c === 'noclient') { G.state = 'setup'; G.msg = ''; }
  else if (c === 'auth' || c === 'popup_closed' || c === 'popup_failed_to_open' || c === 'access_denied' || c === 'denied') { G.state = 'paused'; G.msg = c === 'popup_failed_to_open' ? 'The Google window was blocked. Allow pop-ups for this site, then try again.' : c === 'auth' ? 'Google sign-in has expired. Tap Sync now to reconnect.' : c === 'denied' && NATIVE && e.message && !/cancel/i.test(e.message) ? 'Google sign-in didn’t work: ' + e.message : 'Google sign-in wasn’t finished.'; }
  else if (navigator.onLine === false) { G.state = 'paused'; G.msg = 'You’re offline. Changes will sync when you’re back online.'; }
  else { G.state = 'error'; G.msg = `Google didn’t accept the sync${st ? ` (error ${st})` : ''}. Your data is safe on this device; try again later.`; }
  gRefresh();
}
function gRefresh() { if (view === 'settings' || view === 'plan' || view === 'map') safeRender(); }

// ---- REST helper
async function gApi(path, opt = {}) {
  if (!G.token) throw Object.assign(new Error('auth'), { code: 'auth' });
  const r = await fetch(/^https:/.test(path) ? path : 'https://www.googleapis.com/' + path, { ...opt, headers: { ...(opt.body ? { 'Content-Type': 'application/json' } : {}), ...(opt.headers || {}), Authorization: 'Bearer ' + G.token } });
  if (r.status === 401) { store.set('g:tok', null); G.token = null; throw Object.assign(new Error('auth'), { code: 'auth' }); }
  if (r.status === 204) return null;
  if (!r.ok) { const e = new Error('google ' + r.status); e.status = r.status; throw e; }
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
const G_LINK = ['gev', 'gevu', 'gcalh', 'gtask', 'gtu', 'gtaskh', 'noCal'];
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

// ---- Calendar: one "Waypoint" calendar; events carry the entry id, so only Waypoint's own events are touched
function gEvent(x) {
  if (x.noCal || !['flight', 'stay', 'plan'].includes(x.cat) || (x.cat === 'plan' && !x.date)) return null;
  let c; try { c = toCal(x); } catch { return null; }
  const ok = s => /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s || '');
  if (!c || !ok(c.startTime) || !ok(c.endTime)) return null;
  const at = (s, tz) => c.allDay ? { date: s.slice(0, 10) } : { dateTime: s, timeZone: tz };
  return { summary: c.summary, location: c.location || '', description: String(c.description || '').replace('Added from Waypoint', 'From Waypoint'), start: at(c.startTime, c.timeZone), end: at(c.endTime, c.timeZone), extendedProperties: { private: { wp: x.id } } };
}
async function gCalendar(out, rem, tomb) {
  let id = store.get('g:cal', '') || (rem.google && rem.google.cal) || '';
  if (id) try { await gApi('calendar/v3/calendars/' + encodeURIComponent(id)); } catch (e) { if (e.status === 404 || e.status === 403) id = ''; else throw e; }
  if (!id) { const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'UTC'; } })(); id = (await gApi('calendar/v3/calendars', { method: 'POST', body: JSON.stringify({ summary: 'Waypoint', description: 'Flights, stays and plans from Waypoint', timeZone: tz }) })).id; store.set('g:calsync', ''); }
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
      const it = { id: uid(), cat: 'plan', name: ev.summary || 'Event', gev: ev.id, gevu: ev.updated, updated: Date.now() }; // made in the Waypoint calendar: becomes a plan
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
  // entries deleted in Waypoint
  for (const v of Object.values(tomb)) if (v.gev && !v.gdone) { await gApi(base + '/' + encodeURIComponent(v.gev), { method: 'DELETE' }).catch(e => { if (![404, 410].includes(e.status)) throw e; }); v.gdone = true; }
  // new and changed entries
  for (const { x } of all) {
    const ev = gEvent(x);
    if (!ev) { if (x.gev && !x.noCal) { await gApi(base + '/' + encodeURIComponent(x.gev), { method: 'DELETE' }).catch(() => {}); x.gev = ''; } continue; }
    const hsh = gHash(JSON.stringify(ev)); if (x.gev && x.gcalh === hsh) continue;
    let r;
    try { r = x.gev ? await gApi(base + '/' + encodeURIComponent(x.gev), { method: 'PATCH', body: JSON.stringify(ev) }) : await gApi(base, { method: 'POST', body: JSON.stringify(ev) }); }
    catch (e) { if (x.gev && [404, 410].includes(e.status)) r = await gApi(base, { method: 'POST', body: JSON.stringify(ev) }); else throw e; }
    x.gev = r.id; x.gevu = r.updated; x.gcalh = hsh;
  }
  store.set('g:calsync', st);
}

// ---- Tasks: one "Waypoint" task list for to-dos
const taskBody = x => ({ title: x.name || 'To-do', notes: x.note || '', status: x.done ? 'completed' : 'needsAction', due: x.due ? x.due + 'T00:00:00.000Z' : null, ...(x.done ? {} : { completed: null }) });
async function gTasks(out, rem, tomb) {
  let id = store.get('g:list', '') || (rem.google && rem.google.list) || '';
  const lists = await gApi('tasks/v1/users/@me/lists?maxResults=100'), ls = lists && lists.items || [];
  if (!id || !ls.some(l => l.id === id)) { const f = ls.find(l => l.title === 'Waypoint'); id = f ? f.id : (await gApi('tasks/v1/users/@me/lists', { method: 'POST', body: JSON.stringify({ title: 'Waypoint' }) })).id; }
  store.set('g:list', id);
  const base = 'tasks/v1/lists/' + encodeURIComponent(id) + '/tasks';
  let page = '', got = [];
  for (;;) { const q = new URLSearchParams({ maxResults: '100', showCompleted: 'true', showHidden: 'true', showDeleted: 'true' }); if (page) q.set('pageToken', page); const j = await gApi(base + '?' + q); got.push(...(j && j.items || [])); if (!(page = j && j.nextPageToken)) break; }
  const byId = new Map(got.map(t => [t.id, t])), mapped = new Set(), gone = new Set(Object.values(tomb).map(v => v.gtask).filter(Boolean));
  for (const b of Object.values(out)) {
    b.items = b.items.filter(x => {
      if (x.cat !== 'task' || !x.gtask) return true;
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
  for (const v of Object.values(tomb)) if (v.gtask && !v.tdone) { await gApi(base + '/' + encodeURIComponent(v.gtask), { method: 'DELETE' }).catch(e => { if (![404, 410].includes(e.status)) throw e; }); v.tdone = true; }
  for (const b of Object.values(out)) for (const x of b.items) {
    if (x.cat !== 'task') continue;
    const body = taskBody(x), hsh = gHash(JSON.stringify(body)); if (x.gtask && x.gtaskh === hsh) continue;
    const r = x.gtask ? await gApi(base + '/' + encodeURIComponent(x.gtask), { method: 'PATCH', body: JSON.stringify({ ...body, id: x.gtask }) }) : await gApi(base, { method: 'POST', body: JSON.stringify(body) });
    x.gtask = r.id; x.gtu = r.updated; x.gtaskh = hsh;
  }
}

// ---- one sync run: Drive → merge → Calendar → Tasks → this device → Drive
async function gSync(interactive) {
  if (G.busy) { G.again = true; return; }
  try { if (!(await gToken(interactive))) { G.state = 'paused'; if (!G.msg) G.msg = 'Google sign-in has expired. Tap Sync now to reconnect.'; return gRefresh(); } }
  catch (e) { return gFail(e); }
  G.busy = true; G.state = 'syncing'; G.msg = ''; gRefresh();
  try {
    const f = await driveFind(), rem = f ? (await gApi(`drive/v3/files/${encodeURIComponent(f.id)}?alt=media`)) || {} : {};
    if (rem && typeof rem !== 'object') throw new Error('bad file');
    const wasBlank = blank(), { out, tomb } = mergeIn(rem);
    if (G.granted.cal && store.get('g:calOn', true)) await gCalendar(out, rem, tomb);
    if (G.granted.tasks && store.get('g:tasksOn', true)) await gTasks(out, rem, tomb);
    applyBundles(out, wasBlank && rem.trip ? rem.trip.id : trip.id);
    for (const [k, v] of Object.entries(isObj(rem.prefs) ? rem.prefs : {})) if (prefKey(k) && store.get(k, null) == null) store.set(k, v);
    const cut = Date.now() - 90 * 864e5; for (const [k, v] of Object.entries(tomb)) if (v.t < cut) delete tomb[k];
    store.set('tomb', tomb);
    await driveWrite(f && f.id, { ...backupData(), tomb, google: { cal: store.get('g:cal', ''), list: store.get('g:list', '') } });
    G.at = Date.now(); store.set('g:at', G.at); G.state = 'on';
    if (wasBlank && !blank()) { location.hash = 'map'; toast('Your trips are back from Google Drive'); }
    else if (wasBlank) toast('Signed in. No trips in Google Drive yet: plan or import one.', 5000);
  } catch (e) { gFail(e); }
  finally { G.busy = false; render(true); if (G.again) { G.again = false; gSchedule(500); } }
}

// ---- UI
const gWhen = t => !t ? 'never' : Date.now() - t < 9e4 ? 'just now' : Date.now() - t < 864e5 ? 'at ' + hm(t, (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return trip.tz; } })()) : 'on ' + new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
function gSetupHTML() {
  return `<div class="stack"><p style="margin:0">${GOOGLE_CLIENT_ID ? 'Only needed if you host your own copy of Waypoint. To use your own Google project:' : 'Waypoint talks to Google straight from your browser. Google needs a free “client ID” for this site first. It takes about 5 minutes, once:'}</p>
  <ol class="small" style="margin:0;padding-left:20px;display:grid;gap:6px">
    <li>Open <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud</a> and create a project called Waypoint.</li>
    <li>Turn on the <a href="https://console.cloud.google.com/apis/library/drive.googleapis.com" target="_blank" rel="noopener">Drive</a>, <a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noopener">Calendar</a> and <a href="https://console.cloud.google.com/apis/library/tasks.googleapis.com" target="_blank" rel="noopener">Tasks</a> APIs.</li>
    <li>Under <a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noopener">Google Auth Platform</a>, set it up as External, then add yourself under Audience → Test users.</li>
    <li>Under Clients, create a client of type “Web application”. Add <code>${esc(location.origin)}</code> as an authorised JavaScript origin.</li>
    <li>Copy the client ID and paste it here.</li></ol>
  <form class="fm" id="gclientform"><label>Client ID<input name="client" value="${esc(store.get('g:client', ''))}" placeholder="${GOOGLE_CLIENT_ID ? 'Leave empty to use Waypoint’s own' : '1234-abcd.apps.googleusercontent.com'}" autocomplete="off" spellcheck="false"></label>
  <div class="btns"><button class="btn fill" type="submit">${ico('check', 's')}Save and connect</button></div></form>
  <p class="fine" style="margin:0">Google will say the app isn’t verified. That’s expected for your own project: choose Continue.</p></div>`;
}
function googleHTML() {
  if (inClaude) return '';
  const on = gOn(), s = G.state;
  const status = !on ? 'Back up all trips to your Google Drive and sync with a “Waypoint” calendar and task list. Nothing else in your Google account is touched.'
    : s === 'syncing' ? 'Syncing…' : s === 'on' ? `Synced ${gWhen(G.at)}.` : G.msg || `Last synced ${gWhen(G.at)}.`;
  const opt = (k, label, scope) => `<label class="row" style="gap:10px;font-weight:600"><input type="checkbox" data-gopt="${k}"${store.get('g:' + k + 'On', true) && (!scope || G.granted[scope] !== false) ? ' checked' : ''}${scope && G.granted[scope] === false ? ' disabled' : ''}>${label}${scope && G.granted[scope] === false ? ' <span class="small muted">(not allowed when you connected)</span>' : ''}</label>`;
  return `<h2>Google ${info('Trips are saved in a hidden app folder in your Drive that only Waypoint can open. Photos and assistant keys stay on this device. <a href="privacy.html">Privacy policy</a> · <a href="terms.html">Terms of use</a>')}</h2><article class="card"><div class="row"><div class="tone">${ico('cloud')}</div><div><b>${on ? 'Google sync' : 'Save to Google'}</b><div class="small muted">${esc(status)}</div></div></div>
    ${on ? `<div class="stack" style="margin-top:12px;gap:8px">${opt('cal', 'Flights, stays and plans in the Waypoint calendar', 'cal')}${opt('tasks', 'To-dos in the Waypoint task list', 'tasks')}</div>` : ''}
    <div class="btns">${on ? `<button class="btn fill" data-gsync${s === 'syncing' ? ' disabled' : ''}>${ico('sync', 's')}Sync now</button><button class="btn" data-gdisc>Disconnect</button>` : `<button class="btn fill" data-gconnect>${ico('cloud', 's')}Connect Google</button>`}${store.get('g:client', '') || !GOOGLE_CLIENT_ID ? `<button class="btn plain" data-gsetup>Client ID</button>` : ''}</div>
    <form class="fm" id="gmapform" style="margin-top:14px"><label>Google map key <span class="small muted" style="font-weight:500">(optional)</span><input name="key" value="${esc(store.get('g:mapkey', ''))}" placeholder="AIza…" autocomplete="off" spellcheck="false"></label>
    <div class="btns" style="margin-top:0"><button class="btn" type="submit">${ico('map', 's')}Save map key</button>${info('With a map key, the map’s layers button adds Google’s own map. It needs billing on your Google Cloud project, but personal use stays within Google’s free monthly amount.', 'About the map key')}</div></form></article>`;
}
function gSyncLine() {
  const on = gOn(), s = G.state;
  const txt = !on ? 'Saved on this device' : s === 'syncing' ? 'Syncing with Google…' : s === 'on' ? `Synced with Google ${gWhen(G.at)}` : G.msg || 'Google sync paused';
  return `<div class="sync"><span class="chip ${on && s === 'on' ? 'ok' : s === 'error' ? 'warn' : ''}">${ico(on && s === 'on' ? 'check' : 'cloud', 'xs')}${on ? 'Google' : 'This device'}</span><span class="small muted">${esc(txt)}</span>${on && s !== 'syncing' ? `<button class="btn plain" data-gsync>${ico('sync', 's')}Sync</button>` : ''}</div>`;
}

// ---- start: sync on open, when the app comes back to the front, and every 5 minutes while it's open
if (!inClaude && gOn()) { gPreload(); setTimeout(() => gSync(false), 1200); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && gOn() && Date.now() - G.at > 6e4) gSchedule(800); });
setInterval(() => { if (document.visibilityState === 'visible' && gOn() && store.get('g:tok', null)) gSync(false); }, 5 * 6e4);
