// ============ HELPERS ============
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ico = (n, c = '') => `<svg class="ic ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const mascot = (c = '') => `<svg class="mascot ${c}" aria-hidden="true"><use href="#i-agent"/></svg>`;
// `peek` is `get` without parsing again while the stored text is the same: for reading only, never change what it returns
const storeMemo = new Map();
const store = {
  peek(k, d) { try { const v = localStorage.getItem('wp:' + k); if (v == null) return d; let m = storeMemo.get(k); if (!m || m[0] !== v) storeMemo.set(k, m = [v, JSON.parse(v)]); return m[1]; } catch { return d; } },
  get(k, d) { try { const v = localStorage.getItem('wp:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('wp:' + k, JSON.stringify(v)); } catch {} }
};
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// Making a date formatter is slow (using one isn't), and a page needs thousands of dates: keep one per zone and format
const dtfs = new Map();
const dtf = (loc, tz, o) => { let m = dtfs.get(o); if (!m) dtfs.set(o, m = new Map()); const k = loc + tz; let f = m.get(k); if (!f) m.set(k, f = new Intl.DateTimeFormat(loc, { timeZone: tz, ...o })); return f; };
const fmtOpts = new Map(), fmtOpt = o => { const k = JSON.stringify(o); let v = fmtOpts.get(k); if (!v) fmtOpts.set(k, v = o); return v; }; // same options, same object
const fmt = (ms, tz, o) => dtf('en-GB', tz, fmtOpt(o)).format(ms);
const O_HM = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, O_YMD = { year: 'numeric', month: '2-digit', day: '2-digit' }, O_OFF = { hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' };
const hm = (ms, tz) => dtf('en-GB', tz, O_HM).format(ms);
const dayLabel = (ms, tz) => fmt(ms, tz, { weekday: 'short', day: 'numeric', month: 'short' });
const ymd = (ms, tz) => dtf('en-CA', tz, O_YMD).format(ms);
const labelYmd = s => fmt(new Date(s + 'T12:00:00Z'), 'UTC', { weekday: 'short', day: 'numeric', month: 'short' });
const ddiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const addDays = (s, n) => new Date(Date.parse(s + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const dur = ms => { const m = Math.round(ms / 6e4), h = Math.floor(m / 60); return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`; };
const tzOff = (tz, ms) => { const p = {}; dtf('en-US', tz, O_OFF).formatToParts(ms).forEach(x => p[x.type] = +x.value); return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 6e4) * 6e4) / 36e5; };
const isoMemo = new Map();
function wallToIso(w, tz) {
  const k = w + '|' + tz; let v = isoMemo.get(k); if (v == null) { if (isoMemo.size > 3000) isoMemo.clear(); isoMemo.set(k, v = wallToIsoRaw(w, tz)); } return v;
}
function wallToIsoRaw(w, tz) {
  if (!w) return ''; w = w.slice(0, 16); const g = Date.parse(w + ':00Z'); if (!Number.isFinite(g)) return '';
  let off = tzOff(tz, g); off = tzOff(tz, g - off * 36e5);
  const a = Math.abs(off); return `${w}${off >= 0 ? '+' : '-'}${String(Math.floor(a)).padStart(2, '0')}:${String(Math.round(a % 1 * 60)).padStart(2, '0')}`;
}
const isoToWall = (iso, tz) => { const ms = Date.parse(iso); return Number.isFinite(ms) ? ymd(ms, tz) + 'T' + hm(ms, tz) : ''; };
function until(ms) {
  const m = Math.round((ms - Date.now()) / 6e4); if (m <= 0) return 'now';
  const d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mi = m % 60;
  return d ? `in ${d} d${h ? ` ${h} h` : ''}` : h ? `in ${h} h ${mi} min` : `in ${mi} min`;
}
function inDays(day, tz) { const n = ddiff(ymd(Date.now(), tz), day); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 ? `in ${n} days` : n === -1 ? 'yesterday' : `${-n} days ago`; }
const STOP = new Set(['from', 'trip', 'with', 'stay', 'hotel', 'flight', 'tour', 'ticket', 'tickets', 'entry', 'invite', 'japan', 'tokyo']);
const words = s => new Set(String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length >= 4 && !STOP.has(w)));
const overlap = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n; };
const FLNO = /\b([A-Z0-9]{2})\s?0*(\d{2,4})\b/;
const flKey = s => { const m = FLNO.exec(String(s).toUpperCase()); return m ? m[1] + m[2] : ''; };
const inClaude = !!window.claude;
const safeUrl = u => typeof u === 'string' && (u.startsWith('https://') || u.startsWith('/_blob/')) ? u : '';
let snackT;
function toast(msg, ms = 2600) { const s = $('#snack'), pop = on => { try { s[on ? 'showPopover' : 'hidePopover'](); } catch {} };
  // It comes from the Travel Agent's corner; over an open sheet or photo it sits at the bottom. Shown again so it's above the newest dialog
  clearTimeout(snackT); s.classList.remove('on'); pop(false); s.textContent = msg; s.classList.toggle('mid', !!document.querySelector('dialog[open]')); pop(true); void s.offsetWidth; s.classList.add('on');
  snackT = setTimeout(() => { s.classList.remove('on'); snackT = setTimeout(() => pop(false), 250); }, ms); }
// One promise per script, so callers that ask while it's still downloading wait for it; a failed load can be retried.
const scripts = {};
function loadScript(src) {
  return scripts[src] = scripts[src] || new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { delete scripts[src]; s.remove(); rej(new Error('load ' + src)); }; document.head.append(s); });
}

// ============ STATE ============
let trip = { ...DEFAULT_TRIP, ...store.get('trip', {}) };
let items = store.get('items', null) || clone(DEFAULT_ITEMS);
let people = store.get('people', null) || clone(DEFAULT_PEOPLE);
let checks = store.get('checks', {});
let cal = { state: 'off', events: [], at: 0, msg: '' };
let cloud = { state: 'off', empty: false };
let curMode = store.get('cur', 'local');
let view = 'map', planIdx = 0;
let planTab = store.get('planTab', 'timeline'), planFilter = store.get('filter', 'up');
let guideTab = store.get('guideTab', 'arrival'), localTab = store.get('localTab', 'speak');
let speakCat = store.get('speakCat', 'ess'), speakQ = '', tokSel = {};
let db = null, mcp = null, mapObj = null, pz = null, pzFull = null, pending = null;
const AP = (code, tzOver) => { const a = AIRPORTS[String(code || '').toUpperCase()]; return { city: a ? a[0] : (code || '?'), tz: tzOver || (a ? a[1] : trip.tz) }; };
const itemTz = it => it.tz || trip.tz;
const names = () => people.map(p => p.short || (p.name || '').split(' ')[0]).filter(Boolean);
function applyHue() { document.documentElement.style.setProperty('--h', trip.hue ?? 268); document.documentElement.style.setProperty('--t', trip.accent ?? 38); }
applyHue();

// ============ MONEY ============
const rate = () => { const f = fxLive(); if (f) return f.rate; const v = parseFloat(String(trip.rate).replace(',', '.')); return v > 0 ? v : 1; };
const fmtL = n => trip.curSym + Math.round(n).toLocaleString('en');
const fmtH = n => { const v = n * rate(); return (v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString('nb-NO')) + ' ' + trip.homeSym; };
function price(lo, hi, extra = '', exact = false) {
  if (lo == null || lo === '' || !Number.isFinite(+lo)) return '';
  const t = (exact ? '' : '~') + fmtL(+lo) + (hi ? '–' + fmtL(+hi) : '');
  if (trip.cur === trip.home) return esc(t) + (extra ? ' <span class="small muted">' + esc(extra) + '</span>' : '');
  return `<span class="price" role="button" tabindex="0" data-price data-lo="${+lo}"${hi ? ` data-hi="${+hi}"` : ''} aria-label="${esc(t)}, tap to convert">${esc(t)}</span>${extra ? ' <span class="small muted">' + esc(extra) + '</span>' : ''}`;
}

// ============ MODEL ============
function norm(it) {
  const o = { ...it };
  if (it.cat === 'flight') { o.F = AP(it.from, it.fromTz); o.T = AP(it.to, it.toTz); o.d = Date.parse(it.dep); o.a = Date.parse(it.arr); o.key = flKey(it.no); o.cx = it.status === 'cancelled'; }
  if (it.cat === 'stay') { o.i = Date.parse(it.in); o.o = Date.parse(it.out); o.w = words(it.name); }
  if (it.cat === 'plan') { o.w = words(it.name); o.ms = it.date && it.time ? Date.parse(wallToIso(it.date + 'T' + it.time, itemTz(it))) : null; }
  return o;
}
// One drawing of the page asks for the model many times (weather, widgets, each day of the itinerary): inside `render` it's
// worked out once (`modelHold`). Nothing changes entries while drawing.
let modelHeld = null, modelOn = 0;
function modelHold(f) { if (!modelOn++) modelHeld = null; try { return f(); } finally { if (!--modelOn) modelHeld = null; } }
const model = () => modelOn ? modelHeld || (modelHeld = makeModel()) : makeModel();
function makeModel() {
  const now = Date.now(), all = items.map(norm);
  const flights = all.filter(x => x.cat === 'flight' && Number.isFinite(x.d) && Number.isFinite(x.a));
  const stays = all.filter(x => x.cat === 'stay' && Number.isFinite(x.i) && Number.isFinite(x.o));
  const plans = all.filter(x => x.cat === 'plan');
  const extra = [], conflicts = [];
  for (const e of cal.events) {
    if (all.some(x => x.cal === e.id)) { all.filter(x => x.cal === e.id).forEach(x => x.inCal = true); continue; }
    const k = flKey(e.title), fk = k && flights.filter(f => f.key === k && !f.cx);
    if (fk && fk.length) {
      if (!e.allDay) { const f = fk.reduce((b, f) => Math.abs(f.d - e.start) < Math.abs(b.d - e.start) ? f : b); f.inCal = true; if (Math.abs(f.d - e.start) > 5 * 6e4) conflicts.push({ f, e }); }
      continue;
    }
    const ew = words(e.title);
    const sm = stays.find(s => overlap(s.w, ew) >= 2); if (sm) { sm.inCal = true; continue; }
    const pm = plans.find(p => overlap(p.w, ew) >= 2);
    if (pm) { pm.inCal = true; if (!pm.ms && !e.allDay && pm.date === ymd(e.start, trip.tz)) pm.ms = e.start; continue; }
    extra.push(e);
  }
  const it = [];
  flights.forEach(f => it.push({ k: 'fl', f, id: f.id, day: ymd(f.d, f.F.tz), ms: f.d, end: f.a }));
  stays.forEach(s => { it.push({ k: 'in', s, id: s.id, day: ymd(s.i, itemTz(s)), ms: s.i, end: s.i }); it.push({ k: 'out', s, id: s.id, day: ymd(s.o, itemTz(s)), ms: s.o, end: s.o }); });
  plans.forEach(p => { if (p.ms) it.push({ k: 'act', p, id: p.id, day: ymd(p.ms, itemTz(p)), ms: p.ms, end: p.ms + 2 * 36e5 }); else if (p.date) it.push({ k: 'act', p, id: p.id, day: p.date, ms: -Infinity, allDay: true }); });
  extra.forEach(e => e.allDay ? it.push({ k: 'cal', e, day: e.start, ms: -Infinity, allDay: true }) : it.push({ k: 'cal', e, day: ymd(e.start, trip.tz), ms: e.start, end: e.end }));
  const live = flights.filter(f => !f.cx).sort((x, y) => x.d - y.d), cover = stays.map(s => [s.i, s.o]).sort((a, b) => a[0] - b[0]);
  for (let j = 0; j < live.length - 1; j++) {
    const a = live[j].a, b = live[j + 1].d; if (b - a < 8 * 36e5 || b < now) continue;
    let cur = a; const out = [];
    for (const [s, e] of cover) { if (e <= cur || s >= b) continue; if (s - cur >= 8 * 36e5) out.push([cur, s]); cur = Math.max(cur, e); }
    if (b - cur >= 8 * 36e5) out.push([cur, b]);
    out.forEach(([x, y]) => it.push({ k: 'gap', x, y, city: live[j].T.city, day: ymd(x, trip.tz), ms: x, end: y }));
  }
  it.sort((p, q) => p.day < q.day ? -1 : p.day > q.day ? 1 : p.ms - q.ms);
  return { now, all, flights, stays, plans, items: it, conflicts, start: live[0]?.d ?? now, end: live[live.length - 1]?.a ?? now,
    undated: plans.filter(p => !p.ms && !p.date), tasks: all.filter(x => x.cat === 'task'), places: all.filter(x => x.cat === 'place'), notes: all.filter(x => x.cat === 'note') };
}
const isPast = (it, now, today) => it.allDay ? it.day < today : (it.end ?? it.ms) < now;

// ============ CARDS ============
const codeChips = cs => cs && cs.length ? `<div class="codes">${cs.filter(x => x && x.c).map(x => `<button class="code tap" data-copy="${esc(x.c)}" aria-label="Copy ${esc(x.l || 'code')}">${ico('copy', 's')}${esc(x.c)}${x.l ? `<small>${esc(x.l)}</small>` : ''}</button>`).join('')}</div>` : '';
const badges = x => `${x.qr ? `<span class="chip pri">${ico('qr', 'xs')}QR</span>` : ''}${x.photos && x.photos.length ? `<span class="chip">${ico('image', 'xs')}${x.photos.length}</span>` : ''}${x.inCal || x.cal ? '<span class="chip">In calendar</span>' : ''}`;
function flightCard(f, now) {
  const past = f.a < now, air = !f.cx && f.d <= now && now < f.a;
  const plusN = ddiff(ymd(f.d, f.F.tz), ymd(f.a, f.T.tz));
  const chip = f.cx ? '<span class="chip err">Cancelled</span>' : air ? '<span class="chip t">In the air</span>' : past ? '<span class="chip ok">Done</span>' : f.tag ? `<span class="chip pri">${esc(f.tag)}</span>` : `<span class="chip">${esc(until(f.d))}</span>`;
  return `<article class="card fl tap${f.cx ? ' cx' : ''}${past && !f.cx ? ' past' : ''}" data-open="${esc(f.id)}" tabindex="0">
    <div class="hd"><span class="no">${ico('plane', 's')}${esc(f.no)}</span><span class="row wrap" style="gap:6px">${badges(f)}${chip}</span></div>
    <div class="rt"><div><div class="iata">${esc(f.from)}</div><div class="tm">${hm(f.d, f.F.tz)}</div><div class="small muted">${esc(f.F.city)}${f.fromT ? ' · ' + esc(f.fromT) : ''}</div></div>
      <div class="mid">${dur(f.a - f.d)}<i></i></div>
      <div class="end"><div class="iata">${esc(f.to)}</div><div class="tm">${hm(f.a, f.T.tz)}${plusN > 0 ? `<sup>+${plusN}</sup>` : ''}</div><div class="small muted">${esc(f.T.city)}${f.toT ? ' · ' + esc(f.toT) : ''}</div></div></div>
    <div class="small muted">${esc(f.by || '')}</div>${f.note ? `<div class="small" style="margin-top:4px">${esc(f.note)}</div>` : ''}${codeChips(f.codes)}</article>`;
}
function stayLine(s, kind) {
  const ms = kind === 'in' ? s.i : s.o;
  const when = s.datesOnly ? (kind === 'in' ? 'Check-in' : 'Check-out') : `${kind === 'in' ? 'Check-in from' : 'Check-out by'} ${hm(ms, itemTz(s))}`;
  return `<article class="card ev tap" data-open="${esc(s.id)}" tabindex="0"><div class="tone">${ico('bed')}</div><div><span class="small muted">${when}</span><b>${esc(s.name)}</b><div class="row wrap" style="gap:6px;margin-top:4px">${badges(s)}</div>${kind === 'in' && s.note ? `<div class="small muted" style="margin-top:4px">${esc(s.note)}</div>` : ''}</div></article>`;
}
function actLine(p, allDay) {
  return `<article class="card ev tap" data-open="${esc(p.id)}" tabindex="0"><div class="tone t">${ico('ticket')}</div><div><span class="small muted">${allDay ? (p.date ? 'Time not set' : 'No date yet') : hm(p.ms, itemTz(p))}${p.place ? ' · ' + esc(p.place) : ''}</span><b>${esc(p.name)}</b>${p.note ? `<div class="small muted">${esc(p.note)}</div>` : ''}${p.price ? `<div style="margin-top:4px">${price(p.price, 0, '', true)}</div>` : ''}<div class="row wrap" style="gap:6px;margin-top:6px">${badges(p)}</div>${codeChips(p.codes)}</div></article>`;
}
function calLine(e, allDay) {
  return `<article class="card ev"><div class="tone">${ico('cal')}</div><div><span class="small muted">${allDay ? 'All day' : hm(e.start, trip.tz)} · from your calendar</span><b>${esc(e.title)}</b>${e.loc ? `<div class="small muted">${esc(e.loc)}</div>` : ''}
    <div class="btns" style="margin-top:6px">${mcp ? `<button class="btn" data-import="${esc(e.id)}">${ico('plus', 's')}Save to Waypoko</button>` : ''}${e.loc ? `<button class="btn plain" data-driverloc="${esc(e.loc)}" data-drivername="${esc(e.title)}">${ico('car', 's')}Show driver</button><a class="btn plain" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.loc)}" target="_blank" rel="noopener">${ico('pin', 's')}Directions</a>` : ''}</div></div></article>`;
}
function itemHTML(x, now) {
  if (x.k === 'fl') return flightCard(x.f, now);
  if (x.k === 'in' || x.k === 'out') return stayLine(x.s, x.k);
  if (x.k === 'act') return actLine(x.p, x.allDay);
  if (x.k === 'cal') return calLine(x.e, x.allDay);
  if (x.k === 'gap') return `<div class="gap">${ico('bed')}<span>No place to stay saved near ${esc(x.city)} from ${esc(dayLabel(x.x, trip.tz))} to ${esc(dayLabel(x.y, trip.tz))}. <button class="btn plain" data-new="stay" style="min-height:36px">Add a stay</button></span></div>`;
  return '';
}
function taskRow(t) {
  const who = t.who ? (people.find(p => p.id === t.who)?.short || '') : '';
  return `<article class="card task${t.done ? ' done' : ''}"><button class="ck" data-done="${esc(t.id)}" aria-pressed="${!!t.done}" aria-label="Done">${t.done ? ico('check', 's') : ''}</button>
    <div class="tap" data-open="${esc(t.id)}" tabindex="0"><b>${esc(t.name)}</b><span class="small muted">${[t.due ? 'Due ' + labelYmd(t.due) + ' · ' + inDays(t.due, trip.tz) : '', who].filter(Boolean).map(esc).join(' · ')}</span></div>${t.cal ? '<span class="chip">In calendar</span>' : ''}</article>`;
}
function syncLine() {
  if (!mcp) return gSyncLine();
  const s = cal.state;
  const txt = s === 'live' ? `Synced with Google Calendar · ${cal.at && Date.now() - cal.at < 9e4 ? 'just now' : hm(cal.at || Date.now(), trip.tz)}` : s === 'loading' ? 'Checking Google Calendar…' : s === 'ask' ? 'Allow calendar access to keep this live.' : s === 'error' ? cal.msg : 'Saved itinerary · calendar sync unavailable here';
  const btn = ['ask', 'error', 'live'].includes(s) ? `<button class="btn plain" data-sync>${ico('sync', 's')}${s === 'live' ? 'Refresh' : s === 'ask' ? 'Connect' : 'Try again'}</button>` : '';
  return `<div class="sync"><span class="chip ${s === 'live' ? 'ok' : s === 'error' ? 'warn' : ''}">${ico(s === 'live' ? 'check' : 'cal', 'xs')}${s === 'live' ? 'Live' : 'Offline copy'}</span><span class="small muted">${esc(txt)}</span>${btn}</div>`;
}
const empty = (txt, cat) => `<div class="empty">${esc(txt)}${cat ? `<div class="btns" style="justify-content:center"><button class="btn" data-new="${cat}">${ico('plus', 's')}Add ${esc(CATS[cat].one)}</button></div>` : ''}</div>`;

// ============ VIEWS ============
const V = {};
function travelerWarnings(M) {
  const out = [], endDay = ymd(M.end, trip.homeTz);
  people.forEach(p => {
    if (!p.passportExp) return; const nm = p.short || p.name;
    if (p.passportExp < endDay) out.push(`<div class="warnbox err">${ico('alert', 's')}<span><b>${esc(nm)}’s passport</b> expires ${esc(labelYmd(p.passportExp))}, before the trip ends.</span></div>`);
    else if (ddiff(endDay, p.passportExp) < 183) out.push(`<div class="warnbox">${ico('alert', 's')}<span><b>${esc(nm)}’s passport</b> expires ${esc(labelYmd(p.passportExp))}, within 6 months of returning. Some countries require more validity.</span></div>`);
  });
  return out.join('');
}
// Title of an itinerary row (flight, check-in/out, activity, plan), as the overview and the Up next widget show it
const itemTitle = x => x.k === 'fl' ? `${x.f.no} · ${x.f.from} → ${x.f.to}` : x.k === 'in' ? `Check in · ${x.s.name}` : x.k === 'out' ? `Check out · ${x.s.name}` : x.k === 'act' ? x.p.name : x.e.title;
const isUpcoming = (x, now, today) => x.k !== 'gap' && !(x.k === 'fl' && x.f.cx) && (x.allDay ? x.day >= today : x.ms > now);
const hasFood = () => people.some(p => (p.diet && p.diet.length) || (p.allergy && p.allergy.length) || p.allergyOther);
function overviewHTML(M) {
  const { now } = M, tz = trip.tz, today = ymd(now, tz);
  const sY = ymd(M.start, trip.homeTz), eY = ymd(M.end, trip.homeTz), total = ddiff(sY, eY) + 1, n = ddiff(sY, today) + 1;
  const head = !M.flights.length ? labelYmd(today) : now < M.start ? `Starts ${inDays(sY, trip.homeTz)}` : now > M.end ? 'Trip complete' : `Day ${n} of ${total}`;
  const p = Math.min(1, Math.max(0, (now - M.start) / ((M.end - M.start) || 1)));
  const diff = tzOff(trip.homeTz, now) - tzOff(tz, now);
  const stay = M.stays.find(s => s.i <= now && now < s.o) || M.stays.find(s => s.i > now), td = tdDays(M); setTimeout(tlegFill, 50);
  const isNow = stay && stay.i <= now;
  const stayHTML = stay ? `<h2>${isNow ? 'Where you’re staying now' : 'Next stay'}</h2><article class="card"><div class="row"><div class="tone">${ico('bed')}</div><div class="tap" data-open="${esc(stay.id)}" tabindex="0" style="flex:1"><b style="font-size:17px">${esc(stay.name)}</b><div class="small muted">${isNow ? (stay.datesOnly ? 'Until ' : 'Check-out ') + esc(dayLabel(stay.o, itemTz(stay))) + (stay.datesOnly ? '' : ', ' + hm(stay.o, itemTz(stay))) : 'Check-in ' + esc(dayLabel(stay.i, itemTz(stay)))}</div></div></div>
    ${stay.addr ? `<p class="small" style="margin:12px 2px 0">${esc(stay.addr)}${stay.near ? `<br><span class="muted">${esc(stay.near)}</span>` : ''}${stay.tel ? `<br>${esc(stay.tel)}` : ''}</p>` : ''}
    ${codeChips(stay.codes)}
    <div class="btns">${stay.addr ? `<a class="btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stay.name + ', ' + stay.addr)}" target="_blank" rel="noopener">${ico('pin', 's')}Directions</a>` : ''}${hasAddr(stay) ? `<button class="btn" data-driver="${esc(stay.id)}">${ico('car', 's')}Show driver</button>` : ''}${stay.tel ? `<a class="btn" href="tel:${esc(stay.tel.replace(/\s/g, ''))}">${ico('phone', 's')}Call</a>` : ''}${hasLL(stay) ? `<button class="btn" data-mapgo="${esc(stay.id)}">${ico('map', 's')}On the map</button>` : ''}</div></article>` : '';
  const open = M.tasks.filter(t => !t.done).sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1).slice(0, 4);
  const tix = M.plans.filter(x => (x.codes && x.codes.length || x.qr) && (!x.date || x.date >= today));
  const fv = items.filter(isSaved);
  const favHTML = fv.length ? `<h2>Places of interest</h2><div class="favs">${fv.map(x => `<button class="favchip tap" ${hasLL(x) ? `data-mapgo` : 'data-open'}="${esc(x.id)}">${ico('star', 'xs')}${esc(x.name)}</button>`).join('')}</div>` : '';
  const startHTML = items.length ? '' : `<h2>Get started</h2><article class="card"><p style="margin:0 2px">Plan a trip from scratch, or load a trip file or backup you saved before.</p><div class="btns"><button class="btn fill" data-plantrip>${ico('plus', 's')}Plan a new trip</button>${fileBtn('Import a trip')}<button class="btn" data-shjoin>${ico('users', 's')}Join a shared trip</button></div><p class="fine" style="margin-bottom:0">Or <button class="linkbtn" data-add>add a flight, stay or ticket</button> to this one.</p></article>`;
  const unl = unmapped();
  const lostHTML = unl.length ? `<h2>Not on the map yet</h2><div class="list">${unl.map(x => `<button class="li" data-pfind="${esc(x.id)}"><span class="tone">${ico(CATS[x.cat].icon, 's')}</span><span><b>${esc(x.name || 'Untitled')}</b><span>${autoNow.has(x.id) ? 'Looking up the address…' : 'Tap to find it on the map'}</span></span>${ico('search', 's')}</button>`).join('')}</div>` : '';
  const home = trip.homeCity ? `${trip.homeCity} ${hm(now, trip.homeTz)}${diff ? ` ${diff > 0 ? '+' : '−'}${Math.abs(diff)} h` : ''}` : '';
  const span = M.flights.length ? `${fmt(M.start, trip.homeTz, { day: 'numeric', month: 'short' })} – ${fmt(M.end, trip.homeTz, { day: 'numeric', month: 'short' })}` : '';
  return `<div class="tstat"><div class="row between" style="gap:10px"><b>${esc(head)}</b>${span ? `<span class="small muted">${esc(span)}</span>` : ''}</div><div class="small muted tline">${esc([names().join(' & '), home].filter(Boolean).join(' · '))}</div>${M.flights.length ? `<div class="prog"><i style="width:${Math.round(p * 100)}%"></i></div>` : ''}</div>
    ${startHTML}${taxiCard()}${tdWeather(M)}${tdNext(M)}
    <div class="qrow"><button class="qb" data-add>${ico('camera', 's')}Add or scan</button>${hasFood() ? `<button class="qb" data-foodcard>${ico('food', 's')}Food card</button>` : ''}<button class="qb" data-go="local" data-ltab="help">${ico('sos', 's')}Help & SOS</button><button class="qb" data-go="local" data-ltab="speak">${ico('chat', 's')}Speak</button><button class="qb" data-taxi>${ico('car', 's')}Taxi number</button></div>
    ${travelerWarnings(M)}${td.html}${tdAhead(M, td.days)}${stayHTML}
    ${open.length ? `<h2>To-do</h2><div class="stack">${open.map(taskRow).join('')}</div>` : ''}
    ${tix.length ? `<h2>Tickets & codes</h2><div class="stack">${tix.map(x => actLine(x, !x.ms)).join('')}</div>` : ''}
    ${favHTML}${lostHTML}`;
}
V.plan = M => {
  const { now } = M, today = ymd(now, trip.tz);
  const tabs = [['timeline', 'Timeline'], ['places', 'Places'], ['todos', 'To-dos'], ['notes', 'Notes']];
  const head = `<h1>Itinerary</h1><p class="sub">${esc(trip.ref || '')}${trip.ref ? ' · ' : ''}${esc(names().join(' & '))}</p><div class="chips" role="group" aria-label="Section">${tabs.map(([k, l]) => `<button data-ptab="${k}" aria-pressed="${planTab === k}">${l}</button>`).join('')}</div>`;
  if (planTab === 'places') return head + (M.places.length ? `<div class="stack" style="margin-top:10px">${M.places.map(x => `<article class="card ev tap" data-open="${esc(x.id)}" tabindex="0"><div class="tone t">${ico('star')}</div><div><b>${esc(x.name)}</b><span class="small muted">${esc([x.area, x.when].filter(Boolean).join(' · '))}</span>${x.why ? `<div class="small" style="margin-top:4px">${esc(x.why)}</div>` : ''}${x.price ? `<div style="margin-top:6px">${price(x.price)}</div>` : ''}</div></article>`).join('')}</div><div class="btns"><button class="btn" data-new="place">${ico('plus', 's')}Add place</button></div>` : empty('Save places you want to see, with why and when to go.', 'place'));
  if (planTab === 'todos') { const t = [...M.tasks].sort((a, b) => (a.done - b.done) || ((a.due || '9') < (b.due || '9') ? -1 : 1)); return head + (t.length ? `<div class="stack" style="margin-top:10px">${t.map(taskRow).join('')}</div><div class="btns"><button class="btn" data-new="task">${ico('plus', 's')}Add to-do</button></div>` : empty('Things to book, buy or remember. Shared between your devices.', 'task')); }
  if (planTab === 'notes') return head + (M.notes.length ? `<div class="stack" style="margin-top:10px">${M.notes.map(x => `<article class="card ev tap" data-open="${esc(x.id)}" tabindex="0"><div class="tone">${ico('doc')}</div><div><b>${esc(x.name)}</b>${x.text ? `<div class="small muted">${esc(x.text.slice(0, 140))}</div>` : ''}<div class="row wrap" style="gap:6px;margin-top:6px">${badges(x)}</div></div></article>`).join('')}</div><div class="btns"><button class="btn" data-new="note">${ico('plus', 's')}Add note</button></div>` : empty('Keep photos of documents, receipts and anything else here.', 'note'));
  const list = M.items.filter(x => planFilter === 'all' || !isPast(x, now, today));
  const groups = []; list.forEach(x => { const g = groups[groups.length - 1]; g && g.day === x.day ? g.items.push(x) : groups.push({ day: x.day, items: [x] }); });
  setTimeout(tlegFill, 50);
  const warn = M.conflicts.map(({ f, e }) => `<div class="warnbox">${ico('alert', 's')}<span>A calendar event for <b>${esc(f.no)}</b> says ${esc(dayLabel(e.start, f.F.tz))} ${hm(e.start, f.F.tz)} ${esc(f.F.city)} time. Your booking says ${hm(f.d, f.F.tz)}.</span></div>`).join('');
  return head + `<div style="margin-top:10px">${syncLine()}</div>${warn}
    <div class="seg" role="group" aria-label="Show" style="margin-top:12px"><button data-filter="up" aria-pressed="${planFilter === 'up'}">Upcoming</button><button data-filter="all" aria-pressed="${planFilter === 'all'}">Whole trip</button></div>
    ${groups.map(g => { const tl = new Map(tlegPairs(g).map(l => [l.after, l])); return `<div class="dayh"><b>${esc(labelYmd(g.day))}</b>${g.day === today ? '<span class="chip pri">Today</span>' : ''}</div><div class="stack">${g.items.map(x => { const l = tl.get(x.id + x.k); const it = tdItem(x), raw = x.k === 'act' && !isPast(x, now, today) && items.find(i => i.id === x.id); return (l ? tlegHTML(l) : '') + (x.k === 'out' ? '' : cfHTML(it && it.id)) + (raw ? wxWarn(raw) : '') + itemHTML(x, now); }).join('')}</div>`; }).join('') || '<p class="sub" style="margin-top:20px">Nothing left on the plan.</p>'}
    ${M.undated.length ? `<div class="dayh"><b>Tickets without a date</b></div><div class="stack">${M.undated.map(x => actLine(x, true)).join('')}</div>` : ''}`;
};
const hotelStay = () => { const M = model(); return M.stays.find(s => s.o > M.now && /^Asia\/Tokyo$/.test(itemTz(s))) || null; };
const hotelDest = () => { const s = hotelStay(); return s ? [s.name, s.addr].filter(Boolean).join(', ') : trip.place; };
V.narita = () => {
  const g = GUIDE, done = new Set(checks[g.id] || []), pct = Math.round(done.size / g.steps.length * 100), p = g.plans[planIdx];
  return `<h1>${esc(g.title)} ${info(esc(g.sub))}</h1>
    <div class="btns" style="margin:0 0 14px"><button class="btn" data-mapnrt>${ico('map', 's')}Narita T1 on the map</button><a class="btn" href="https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent('Narita Airport Terminal 1')}&destination=${encodeURIComponent(hotelDest())}&travelmode=transit" target="_blank" rel="noopener">${ico('train', 's')}Airport → ${hotelStay() ? 'hotel' : esc(trip.place || 'city')}</a></div>
    <div class="card"><div class="row between"><b>${done.size} of ${g.steps.length} done</b>${done.size ? '<button class="btn plain" data-resetsteps>Reset</button>' : ''}</div><div class="prog"><i style="width:${pct}%"></i></div></div>
    <ol class="steps" style="margin-top:12px">${g.steps.map((s, i) => `<li><button class="step tap${done.has(i) ? ' done' : ''}" data-step="${i}" aria-pressed="${done.has(i)}"><span class="n">${done.has(i) ? ico('check', 's') : i + 1}</span><span><span class="w">${esc(s.w)}</span><b>${esc(s.t)}</b><p>${esc(s.p)}</p>${s.tip ? `<em>${esc(s.tip)}</em>` : ''}</span></button></li>`).join('')}</ol>
    <h2>Floor plans ${info('Schematic, not to scale. Numbered areas match the steps above.')}</h2>
    <div class="card"><div class="seg" role="group" aria-label="Floor">${g.plans.map((x, i) => `<button data-plan="${i}" aria-pressed="${i === planIdx}">${esc(x.label)}</button>`).join('')}</div>
      <div class="plan" id="plan">${p.svg}</div><div class="zbar"><button class="ib" data-z="in" aria-label="Zoom in">${ico('plus', 's')}</button><button class="ib" data-z="out" aria-label="Zoom out">${ico('minus', 's')}</button><button class="ib" data-z="reset" aria-label="Reset view">${ico('reset', 's')}</button><button class="btn" data-z="full">${ico('expand', 's')}Full screen</button></div>
      <div class="btns">${g.links.map(l => `<a class="btn" href="${esc(l.u)}" target="_blank" rel="noopener">${esc(l.l)}${ico('ext', 's')}</a>`).join('')}</div></div>
    <h2>Onward into Tokyo ${info('Prices and times are approximate. Tap a price to convert it.')}</h2><div class="stack">${g.onward.map(o => `<article class="card fare"><div class="hd"><b>${esc(o.t)}</b><span>${price(o.lo, o.hi, o.x)}</span></div><div class="small muted">${esc(o.d)}</div></article>`).join('')}</div>`;
};
function speakCard(s) {
  return `<article class="card ph" data-ph="${s.i}"><div class="hd"><b>${esc(s.m)}</b><button class="ib" data-say="${s.i}" aria-label="Listen">${ico('vol', 's')}</button></div>
    <div class="toks" lang="ja">${s.toks.map((k, j) => `<button class="tok${k.slot ? ' ph0' : ''}" data-tok="${s.i}.${j}"><span class="j">${esc(k.jp)}</span><span class="r">${esc(k.ro)}</span></button>`).join('')}</div>
    ${s.n ? `<div class="small muted">${esc(s.n)}</div>` : ''}
    ${s.alts.length ? `<div class="alts"><span class="lbl">How you’ll hear it said fast</span>${s.alts.map((a, j) => `<button class="alt" data-sayalt="${s.i}.${j}"><span class="j" lang="ja">${esc(a.jp)}</span><span class="r">${esc(a.ro)}</span>${ico('vol', 's')}<span class="small muted">${esc(a.note)}</span></button>`).join('')}</div>` : ''}</article>`;
}
function speakList() {
  const q = speakQ.trim().toLowerCase();
  const list = SPEAK.filter(s => (q ? true : speakCat === 'all' || s.c === speakCat) && (!q || (s.m + ' ' + s.n + ' ' + s.alts.map(a => a.jp + ' ' + a.ro).join(' ') + ' ' + s.toks.map(t => t.jp + ' ' + t.ro + ' ' + t.lit + ' ' + t.kana).join(' ')).toLowerCase().includes(q)));
  return list.length ? list.map(speakCard).join('') : '<div class="empty">No matches. Try an English word like “left”, “pharmacy” or “red”.</div>';
}
// With on-device understanding: phrases close in meaning, under the word matches ("takk", "where can I pee")
let speakSenseT = 0;
function speakSense() {
  clearTimeout(speakSenseT); const q = speakQ.trim(); if (SENSE.st !== 'ready' || q.length < 3) return;
  speakSenseT = setTimeout(async () => {
    const r = await senseSpeak(q, 6).catch(() => null), box = $('#speaklist'); if (!r || !box || speakQ.trim() !== q) return;
    const lit = q.toLowerCase(), have = new Set(SPEAK.filter(s => (s.m + ' ' + s.n + ' ' + s.toks.map(t => t.jp + ' ' + t.ro + ' ' + t.lit + ' ' + t.kana).join(' ')).toLowerCase().includes(lit)).map(s => s.i));
    const more = r.filter(x => !have.has(x.s0.i)).slice(0, 5); if (!more.length) return;
    box.innerHTML = (have.size ? speakList() : '') + `<h3 style="margin:16px 0 8px">Close in meaning ${info('Found by the on-device model by what the words mean, so other languages work too. The % is how close it thinks they are.')}</h3>` + more.map(x => `<div class="small muted" style="margin:10px 0 4px">${x.pct}% match</div>` + speakCard(x.s0)).join('');
  }, 300);
}
function foodCards() {
  const ps = people.filter(p => (p.diet && p.diet.length) || (p.allergy && p.allergy.length) || p.allergyOther);
  if (!ps.length) return empty('Add food preferences and allergies to each traveller in Settings, and they appear here in Japanese to show restaurant staff.');
  return ps.map(p => {
    const lines = (p.diet || []).filter(k => DIET[k]).map(k => ({ jp: DIET[k][1], en: DIET[k][0] }));
    const al = (p.allergy || []).map(k => ALLERGY[k]).filter(Boolean);
    if (al.length || p.allergyOther) lines.push({ jp: `${al.map(a => a[1]).join('・')}${p.allergyOther ? (al.length ? '・' : '') + p.allergyOther : ''}のアレルギーがあります。少量でも体調が悪くなります。`, en: `Allergic to ${[...al.map(a => a[0]), p.allergyOther].filter(Boolean).join(', ')}. Even small amounts make me ill.` });
    return `<article class="card"><span class="chip pri">${esc(p.short || p.name)}</span>${sayLine('すみません、食事について。', '', 'ja')}${lines.map(l => `${sayLine(l.jp, 'font-size:22px', 'ja')}<div class="small muted">${esc(l.en)}</div>`).join('')}${sayLine('この料理に入っていますか？ありがとうございます。', 'font-size:20px', 'ja')}<div class="small muted">Is it in this dish? Thank you.</div></article>`;
  }).join('');
}
function emergencyCards() {
  const ps = people.filter(p => p.insurer || p.insPhone || p.emergName || p.medical || p.embassy || p.phone);
  if (!ps.length) return empty('Add insurance, emergency contacts and medical notes to each traveller in Settings to have them here.');
  return ps.map(p => `<article class="card person"><b style="font-size:17px">${esc(p.name || p.short)}</b><dl>
    ${[['Phone', p.phone, 1], ['Insurance', [p.insurer, p.policy].filter(Boolean).join(' · ')], ['Insurance emergency', p.insPhone, 1], ['Emergency contact', [p.emergName, p.emergPhone].filter(Boolean).join(' · ')], ['Embassy', p.embassy, 1], ['Medical', p.medical], ['Nationality', p.nationality]].filter(r => r[1]).map(([k, v, tel]) => `<dt>${k}</dt><dd>${tel ? `<a class="lnk" style="min-height:0" href="tel:${esc(String(v).replace(/[^\d+]/g, ''))}">${esc(v)}</a>` : esc(v)}</dd>`).join('')}</dl></article>`).join('');
}
V.local = () => {
  const tabs = [['speak', 'Speak'], ...(isJa() ? [['learn', 'Learn']] : []), ['help', 'Help & SOS'], ['customs', 'Customs'], ...(isJa() ? [['sizes', 'Sizes']] : []), ['fares', 'Transit']];
  let body = '', sub = '';
  if (localTab === 'speak') {
    sub = 'Tap any word for its meaning and sound. The speaker plays the whole phrase.';
    body = `<label class="search">${ico('search', 's')}<input id="speakq" type="search" placeholder="Search: left, pharmacy, red, thank…" value="${esc(speakQ)}" autocomplete="off"></label>
      <div class="chips" role="group" aria-label="Category"><button data-scat="all" aria-pressed="${speakCat === 'all'}">All</button>${SPEAK_CATS.map(([k, l]) => `<button data-scat="${k}" aria-pressed="${speakCat === k}">${l}</button>`).join('')}</div>
      <div class="stack" id="speaklist" style="margin-top:8px">${speakList()}</div>`;
  }
  if (localTab === 'help') {
    sub = 'Emergency numbers, your food card and each traveller’s details.';
    const now = Date.now(), withAddr = items.filter(x => hasAddr(x) && ['stay', 'plan', 'place'].includes(x.cat)).map(norm).filter(x => x.cat !== 'stay' || x.o > now).sort((a, b) => (a.cat === 'stay' ? 0 : 1) - (b.cat === 'stay' ? 0 : 1) || (a.i || 0) - (b.i || 0));
    body = `<h2 style="margin-top:6px">Emergency numbers ${info('If a call link doesn’t open, dial the number shown.')}</h2><div class="sos">${SOS.map(s => `<a href="tel:${esc(s.tel)}"><b>${esc(s.n)}</b><span>${esc(s.l)}</span></a>`).join('')}</div>
      <h2>Food card</h2><div class="stack">${foodCards()}</div>
      <h2>Travellers</h2><div class="stack">${emergencyCards()}</div>
      ${withAddr.length ? `<h2>Show a driver</h2><div class="list">${withAddr.map(x => `<button class="li" data-driver="${esc(x.id)}"><span class="tone">${ico(x.cat === 'stay' ? 'bed' : x.cat === 'place' ? 'pin' : 'ticket', 's')}</span><span><b>${esc(x.name)}</b><span>${esc(x.cat === 'stay' && Number.isFinite(x.i) ? (x.i <= now ? 'Staying now' : dayLabel(x.i, itemTz(x))) + ' · ' : '')}${esc(x.addrLocal ? 'Japanese address saved' : addrOf(x))}</span></span>${ico('car', 's')}</button>`).join('')}</div>` : ''}`;
  }
  if (localTab === 'money') localTab = 'speak';
  if (localTab === 'learn' && isJa()) { sub = 'Flashcards for the characters you’ll see on signs. Cards you miss come back sooner. In the chart, colour shows how well you know each one: tap one to practise it.'; body = learnHTML(); }
  if (localTab === 'customs') { sub = 'Small things that make a difference.'; body = `<div class="stack">${CUSTOMS.map(x => `<article class="card"><span class="chip ${x.lvl === 'rule' ? 'warn' : x.lvl === 'tip' ? '' : 'pri'}" style="margin-bottom:6px">${x.lvl === 'rule' ? 'Rule' : x.lvl === 'tip' ? 'Good to know' : 'Manners'}</span><b style="display:block">${esc(x.t)}</b><div class="small muted" style="margin-top:4px">${esc(x.d)}</div></article>`).join('')}</div>`; }
  if (localTab === 'sizes' && isJa()) { sub = `Japanese and ${trip.home === 'NOK' ? 'Norwegian' : 'European'} sizes side by side. Approximate: brands vary, so try on when you can.`; body = `<div class="stack">${SIZES.map(z => `<article class="card"><b style="display:block">${esc(z.t)}</b><div class="small muted" style="margin:4px 0 ${z.rows.length ? 10 : 0}px">${esc(z.d)}</div>${z.rows.length ? `<table class="sz"><thead><tr>${z.h.map(h => `<th>${esc(trip.home === 'NOK' ? h : h.replace('Norway', 'EU'))}</th>`).join('')}</tr></thead><tbody>${z.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : ''}</article>`).join('')}</div><p class="fine">Ask for a bigger size: もっと大きいサイズはありますか？ (motto ōkii saizu wa arimasu ka?)</p>`; }
  if (localTab === 'fares') { sub = 'Typical prices for the trips on your plan. Approximate adult fares: check before you travel. Tap a price to convert it.'; body = `<div class="stack">${FARES.map(o => `<article class="card fare"><div class="hd"><b>${esc(o.t)}</b><span>${price(o.lo, o.hi, o.x)}</span></div><div class="small muted">${esc(o.d)}${o.alt ? ' ' + price(o.alt[0], o.alt[1]) : ''}</div></article>`).join('')}</div>`; }
  return `<h1>${esc(trip.name)} essentials ${sub ? info(esc(sub)) : ''}</h1><div class="chips" role="group" aria-label="Topic">${tabs.map(([k, l]) => `<button data-ltab="${k}" aria-pressed="${k === localTab}">${l}</button>`).join('')}</div><div style="margin-top:12px">${body}</div>`;
};
V.money = () => {
  let sub = '', body = '';
    sub = `Convert ${trip.cur} to ${trip.home}. 1 ${trip.cur} = ${fmtRate(rate())} ${trip.home}: ${fxLine()}. You can set your card’s own rate in Settings.`;
    body = `<article class="card conv"><label class="small muted" for="amt">Amount in ${esc(trip.cur)}</label><input id="amt" inputmode="decimal" autocomplete="off" value="${esc(store.get('amt', '1000'))}"><div><span class="small muted">≈ ${esc(trip.home)}</span><div class="out" id="amtout">${esc(conv(store.get('amt', '1000')))}</div></div><div class="taxl" id="amttax">${taxLines(store.get('amt', '1000'))}</div><div class="small muted">1 ${esc(trip.curSym)} = ${rate()} ${esc(trip.home)}</div></article><div class="qt" id="qt" style="margin-top:12px">${qtable()}</div>`;
  return `<h1>Money ${info(esc(sub))}</h1><div data-nojw>${body}</div>${expensesHTML()}`;
};
// ---- expenses: amounts in the trip currency or the home currency; totals in both
const EXP_KIND = Object.fromEntries(CATS.expense.fields.find(f => f[0] === 'kind')[3]);
const fmtN = n => (n < 10 ? n.toFixed(2) : Math.round(n).toLocaleString('en'));
const expTxt = x => x.amount == null ? '' : x.cur === trip.home && trip.home !== trip.cur ? `${fmtN(+x.amount)} ${trip.homeSym || trip.home}` : (x.cur && x.cur !== trip.cur ? `${fmtN(+x.amount)} ${x.cur}` : fmtL(+x.amount));
const expLocal = x => !Number.isFinite(+x.amount) ? null : !x.cur || x.cur === trip.cur ? +x.amount : x.cur === trip.home ? +x.amount / rate() : null;
function expensesHTML() {
  const ex = items.filter(x => x.cat === 'expense').sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const loc = ex.map(expLocal).filter(v => v != null), tot = loc.reduce((a, b) => a + b, 0), other = ex.filter(x => expLocal(x) == null && x.amount != null);
  const by = {}; ex.forEach(x => { const v = expLocal(x); if (v != null) by[x.kind || 'other'] = (by[x.kind || 'other'] || 0) + v; });
  const amt = x => x.cur === trip.home && trip.home !== trip.cur || x.cur && x.cur !== trip.cur ? esc(expTxt(x)) : price(x.amount, 0, '', true);
  return `<h2>Expenses ${info('Add a receipt photo and Waypoko reads the total with your assistant’s free OpenRouter models, or type the amount. Totals use today’s rate.')}</h2>
  <div class="card stack">
    ${ex.length ? `<div class="row between" style="align-items:baseline"><div><div class="small muted">Total</div><div style="font-size:26px;font-weight:700">${price(Math.round(tot), 0, '', true)}</div></div>${trip.cur !== trip.home ? `<div style="text-align:right"><div class="small muted">In ${esc(trip.home)}</div><div style="font-size:19px;font-weight:650">${esc(fmtH(tot))}</div></div>` : ''}</div>
    ${Object.keys(by).length > 1 ? `<div class="row wrap" style="gap:6px">${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span class="chip">${esc(EXP_KIND[k] || 'Other')} ${esc(fmtL(Math.round(v)))}</span>`).join('')}</div>` : ''}
    ${other.length ? `<p class="fine" style="margin:0">Not in the total: ${other.map(x => esc(expTxt(x))).join(', ')}</p>` : ''}
    <div class="list">${ex.map(x => `<button class="li" data-open="${esc(x.id)}"><span class="tone">${ico('receipt', 's')}</span><span><b>${esc(x.name || 'Expense')}</b><span>${esc([x.date ? labelYmd(x.date) : '', EXP_KIND[x.kind] || ''].filter(Boolean).join(' · '))}${x.photos && x.photos.length ? ' · photo' : ''}</span></span><b class="small" style="white-space:nowrap">${amt(x)}</b></button>`).join('')}</div>` : '<p class="small muted" style="margin:0">No expenses yet.</p>'}
    <div class="btns"><label class="btn fill">${ico('camera', 's')}Receipt photo<input type="file" accept="image/*" data-receipt hidden></label><button class="btn" data-new="expense">${ico('plus', 's')}Type it in</button></div>
  </div>`;
}
async function receiptPhoto(file) {
  openSheet('Getting it ready', '<div class="row"><div class="spin"></div><span>One moment…</span></div>');
  let blob; try { blob = await downscale(file); } catch { return openSheet('Couldn’t open that file', '<p>Waypoko reads photos and PDFs. Try another one.</p>'); }
  pending = { blob, file, url: URL.createObjectURL(blob), target: '' }; scanReceipt();
}
async function scanReceipt() {
  const p = pending; if (!p) return;
  openSheet('Reading the receipt', `<img class="preview" src="${p.url}" alt=""><div class="row" style="margin-top:14px"><div class="spin"></div><span>Looking for the total…</span></div>`);
  const today = ymd(Date.now(), trip.tz);
  const text = await docText(p.file, p.blob);
  const v = await readDoc(`You read one receipt or bill from a trip (local currency ${trip.cur}, home currency ${trip.home}; today is ${today}).
Return only JSON: {"shop":string|null,"what":string|null,"total":number|null,"currency":"ISO 4217 code"|null,"date":"YYYY-MM-DD"|null,"kind":"food|transport|stay|fun|shop|other"}
"total" is the final amount paid, tax included (合計, お会計, お支払, TOTAL), as a plain number without separators. "what" is a short English description, 1 to 3 words. Use null for anything you can't see; never guess.`, p.blob, text).catch(() => ({ err: 'Couldn’t read the photo this time.' }));
  if (pending !== p) return;
  const ph = await uploadPhoto(p.blob, p.file); pending = null;
  const e = v && !v.err ? v : {}, total = +String(e.total ?? '').replace(/[^\d.]/g, '');
  const cur = typeof e.currency === 'string' && /^[A-Z]{3}$/.test(e.currency.toUpperCase()) ? e.currency.toUpperCase() : trip.cur;
  openEditor('expense', null, { name: [e.what, e.shop].filter(Boolean).join(', ').slice(0, 60) || '', amount: Number.isFinite(total) && total > 0 ? total : '', cur, date: /^\d{4}-\d\d-\d\d$/.test(e.date || '') ? e.date : today, kind: EXP_KIND[e.kind] ? e.kind : 'other', photos: ph ? [ph] : undefined });
  const f = $('#edform');
  if (f) f.insertAdjacentHTML('afterbegin', `<img class="preview" src="${p.url}" alt="Receipt" style="max-height:160px">${v && v.err ? `<div class="warnbox">${ico('alert', 's')}<span>${esc(v.err)} Type the amount yourself.</span></div>` : '<p class="small muted" style="margin:0">Check the amount, then save.</p>'}`);
}
// Learn (flashcards)
const isJa = () => String(trip.lang || '').startsWith('ja');
// Two decks: kana and kanji. Carry over progress from the old per-script decks once.
if (!store.get('fc:kana', null)) { const m = {}; for (const k of ['hira', 'hira2', 'kata', 'kata2']) Object.assign(m, store.get('fc:' + k, {})); if (Object.keys(m).length) store.set('fc:kana', m); }
let deck = store.get('deck', 'kana') === 'kanji' ? 'kanji' : 'kana', fcMode = store.get('fcMode', 'cards'), fcCur = null, fcFlip = false, fcLast = null, fcOpts = [], fcAns = null;
const fcAnswer = c => deck === 'kanji' ? c.m.split(',')[0].trim() : c.r;
function fcSetOpts() {
  const cards = DECKS[deck].cards, right = fcAnswer(cards[fcCur]), seen = new Set([right]), wrong = [];
  for (const i of cards.map((_, i) => i).sort(() => Math.random() - .5)) { const a = fcAnswer(cards[i]); if (!seen.has(a)) { seen.add(a); wrong.push(i); } if (wrong.length === 2) break; }
  fcOpts = [fcCur, ...wrong].sort(() => Math.random() - .5); fcAns = null;
}
// Soft synthesized feedback: a bright two-note ding that climbs with the combo (up to an octave), a fanfare at milestones,
// or a low mellow fall
let actx;
function fcTone(ok, combo = 0, fanfare = false) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume();
    const up = 2 ** (Math.min(combo, 24) / 24), t0 = actx.currentTime;
    const notes = fanfare ? [[523.3, 0], [659.3, .08], [784, .16], [1046.5, .24], [1318.5, .34]].map(([f, d]) => [f * up, d]) : ok ? [[880 * up, 0], [1318.5 * up, .09]] : [[293.7, 0], [220, .16]];
    for (const [f, d] of notes) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = ok ? 'sine' : 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + d); g.gain.linearRampToValueAtTime(ok ? .16 : .12, t0 + d + .015); g.gain.exponentialRampToValueAtTime(.0001, t0 + d + (ok ? .55 : .5));
      o.connect(g).connect(actx.destination); o.start(t0 + d); o.stop(t0 + d + .6);
    }
  } catch {}
}
const fcState = () => store.get('fc:' + deck, {});
// ---- game layer: combo (x2 … x100), points, levels and a daily streak. Kept on this device (fc:game).
let fcCombo = 0, fcFx = null, fcAuto = 0;
const FC_MILES = [5, 10, 25, 50, 75, 100];
const fcGame = () => store.get('fc:game', { xp: 0, best: 0, day: '', days: 0 });
const fcLevel = xp => Math.floor((Math.sqrt(1 + 8 * xp / 100) - 1) / 2) + 1; // level n starts at 100·n(n−1)/2 points
const fcLevelXp = n => 100 * n * (n - 1) / 2;
const fcTier = c => c >= 100 ? 6 : c >= 50 ? 5 : c >= 25 ? 4 : c >= 10 ? 3 : c >= 5 ? 2 : c >= 2 ? 1 : 0;
function fcScore(ok) {
  const g = fcGame(), today = ymd(Date.now(), trip.tz);
  if (g.day !== today) { const y = ymd(Date.now() - 864e5, trip.tz); g.days = g.day === y ? g.days + 1 : 1; g.day = today; }
  if (!ok) { fcFx = { ok: false, lost: fcCombo }; fcCombo = 0; try { navigator.vibrate && navigator.vibrate([35, 50, 35]); } catch {} store.set('fc:game', g); return; }
  fcCombo++; const c = Math.min(fcCombo, 100), lv = fcLevel(g.xp);
  const gain = 10 + 5 * Math.floor(c / 5); g.xp += gain; g.best = Math.max(g.best || 0, fcCombo);
  const mile = FC_MILES.includes(fcCombo) ? fcCombo : 0, up = fcLevel(g.xp) > lv ? fcLevel(g.xp) : 0;
  fcFx = { ok: true, gain, mile, up, best: fcCombo === g.best && fcCombo >= 5 };
  try { navigator.vibrate && navigator.vibrate(mile || up ? [20, 40, 20, 40, 60] : [8 + Math.min(30, c / 3)]); } catch {}
  store.set('fc:game', g);
  fcTone(true, c, !!(mile || up));
}
// Sparks and confetti: more of them, and farther, as the combo grows
function fcBurst(n, far, cls = 'sp') {
  let h = ''; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = far * (.55 + Math.random() * .6); h += `<i class="${cls}" style="--dx:${Math.round(Math.cos(a) * r)}px;--dy:${Math.round(Math.sin(a) * r)}px;--h:${Math.round(Math.random() * 360)};--d:${(Math.random() * .12).toFixed(2)}s"></i>`; }
  return h;
}
function fcGameHTML() {
  const g = fcGame(), lv = fcLevel(g.xp), a = fcLevelXp(lv), b = fcLevelXp(lv + 1), live = g.day === ymd(Date.now(), trip.tz) || g.day === ymd(Date.now() - 864e5, trip.tz);
  return `<div class="fcbar"><span class="lvl">Lv ${lv}</span><div class="xp" title="${g.xp - a} of ${b - a} points to level ${lv + 1}"><i style="width:${Math.round((g.xp - a) / (b - a) * 100)}%"></i></div><span class="small muted">${live && g.days > 1 ? `${g.days}-day streak · ` : ''}best x${g.best || 0}</span></div>`;
}
function fcNext() {
  const st = fcState(), cards = DECKS[deck].cards;
  const scored = cards.map((c, i) => ({ i, s: (st[c.k] || 0) * 10 + Math.random() * 6 })).filter(x => x.i !== fcLast).sort((a, b) => a.s - b.s);
  fcCur = scored[0].i; fcFlip = false; fcSetOpts();
}
function learnHTML() {
  const D = DECKS[deck], st = fcState(), learned = D.cards.filter(c => (st[c.k] || 0) >= 3).length;
  if (fcCur == null || fcCur >= D.cards.length) fcNext();
  if (!fcOpts.includes(fcCur)) fcSetOpts();
  const c = D.cards[fcCur], kanji = deck === 'kanji';
  const chips = `<div class="lhead"><div class="seg fit" role="group" aria-label="Deck">${Object.entries(DECKS).map(([k, d]) => `<button data-deck="${k}" aria-pressed="${k === deck}">${esc(d.l)}</button>`).join('')}</div>
    <button class="ib" data-fcmode="${fcMode === 'chart' ? 'cards' : 'chart'}" aria-label="${fcMode === 'chart' ? 'Show flashcards' : 'Show chart'}" title="${fcMode === 'chart' ? 'Flashcards' : 'Chart'}">${ico(fcMode === 'chart' ? 'cards' : 'grid')}</button></div>`;
  const prog = `<div class="row between small"><span>${esc(D.sub)}</span><span class="muted">${learned} of ${D.cards.length} learned</span></div><div class="prog"><i style="width:${Math.round(learned / D.cards.length * 100)}%"></i></div>`;
  if (fcMode === 'chart') return chips + prog + `<div class="fcgrid" lang="ja" style="margin-top:12px">${D.cards.map((x, i) => `<button data-fcpick="${i}" data-b="${Math.max(0, Math.min(4, st[x.k] || 0))}" aria-label="${esc(x.k)} ${esc(x.r)}"><span>${esc(x.k)}</span><small>${esc(kanji ? x.m.split(',')[0] : x.r)}</small></button>`).join('')}</div>`;
  const done = fcAns != null, ok = done && fcAns === fcCur, fx = fcFx; fcFx = null;
  const c100 = Math.min(fcCombo, 100), tier = fcTier(fcCombo), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const combo = fcCombo >= 2 ? `<span class="combo t${tier}${fx && fx.ok ? ' hit' : ''}" style="--c:${c100}" aria-label="Combo ${fcCombo}"><small>x</small>${c100}${fcCombo >= 100 ? '<small> max</small>' : ''}</span>` : '';
  const fxh = !fx || still ? '' : fx.ok ? `<span class="gain">+${fx.gain}</span>${fcBurst(4 + Math.round(c100 / 5), 60 + c100 * 1.4)}${fx.mile || fx.up ? `${fcBurst(28, 190, 'cf')}<span class="mile">${fx.up ? `Level ${fx.up}!` : `x${fx.mile} combo!`}</span>` : fx.best ? '<span class="mile sm">New best!</span>' : ''}`
    : fx.lost >= 3 ? `<span class="mile lost">x${Math.min(fx.lost, 100)} combo lost</span>` : '';
  // Same size before and after answering: the answer lines are always there (hidden until answered), all three choices stay, and Next keeps its place
  return chips + fcGameHTML() + prog + `<div class="fc${done ? (ok ? ' ok' : ' bad') : ''}${fx && !still ? (fx.ok ? ' bump' : ' shake') : ''} t${tier}" style="margin-top:12px;--c:${c100}">${combo}${fxh}
    <span class="K" lang="ja">${esc(c.k)}</span>
    <div class="ans">${done ? `${kanji ? `<span class="small muted" lang="ja">${esc(c.kanaAll)}</span><span class="rm">${esc(c.r)}</span><span class="mn">${esc(c.m)}</span>` : `<span class="rm">${esc(c.r)}</span>`}${c.n ? `<span class="hint">${esc(c.n)}</span>` : ''}` : `<span class="hint q">${kanji ? 'What does it mean?' : 'How is it read?'}</span>`}</div>
    <button class="ib fcsay" data-fcsay aria-label="Listen"${done ? '' : ' hidden'}>${ico('vol', 's')}</button>
    <button class="ib fill fcnext" data-fcnext aria-label="Next card"${done ? '' : ' hidden'}>${ico('chev')}</button>
  </div>
  <div class="fcopts" role="group" aria-label="Choices">${fcOpts.map(i => `<button class="fco${done ? (i === fcCur ? ' ok' : i === fcAns ? ' bad' : ' off') : ''}" data-fcans="${i}"${done ? ' disabled' : ''}>${esc(fcAnswer(D.cards[i]))}</button>`).join('')}</div>`;
}

const num = v => parseFloat(String(v).replace(/[\s,]/g, '').replace(/[^\d.]/g, ''));
const TAXFREE = 'Since 1 November 2026 tax-free shops charge the full price and refund the tax after customs confirms you take the goods out of Japan. Register how you want the refund (card, bank, app or cash at the airport) when you buy: each shop says how. At the airport, scan your passport at a tax-free kiosk (or online with Visit Japan Web at Narita) before you check in bags, within 90 days of buying, with every item on the receipt: if one is used or missing, that whole receipt gets nothing back. Food, drinks and cosmetics count as used if opened. From ¥5,000 before tax per shop per day. Takeaway food is taxed 8%, so the refund there is a bit less. Refund companies may keep a fee.';
// Japan: shop prices include 10% consumption tax, so the tax (what tax-free shopping gives back) is 1/11 of the price
function taxLines(v) {
  const y = num(v); if (trip.cur !== 'JPY' || !Number.isFinite(y) || y <= 0) return '';
  const back = y / 11, net = y - back, row = (l, n) => `<div class="row between"><span>${l}</span><b>${esc(fmtL(Math.round(n)))} · ${esc(fmtH(n))}</b></div>`;
  return row('Without tax', net) + row(`Tax back (10%) ${info(TAXFREE)}`, back) + (net < 5000 ? `<div class="small muted">Tax-free starts at ${esc(fmtL(5000))} before tax, one shop, one day</div>` : '');
}
const conv = v => { const n = num(v); return Number.isFinite(n) ? Math.round(n * rate()).toLocaleString('nb-NO') : '—'; };
const qtable = () => [100, 500, 1000, 3000, 5000, 10000].map(n => `<div><b>${trip.curSym}${n.toLocaleString('en')}</b><span class="small muted">${trip.home} ${Math.round(n * rate()).toLocaleString('nb-NO')}</span></div>`).join('');

// Settings
const TZS = (() => { try { return Intl.supportedValuesOf('timeZone'); } catch { return ['Asia/Tokyo', 'Europe/Oslo', 'Europe/Amsterdam', 'Europe/Prague']; } })();
const tzSel = (key, val) => `<select data-trip="${key}">${TZS.map(z => `<option${z === val ? ' selected' : ''}>${esc(z)}</option>`).join('')}</select>`;
function catList(cat, M) {
  const list = M.all.filter(x => x.cat === cat);
  const sub = x => cat === 'flight' ? `${x.from} → ${x.to} · ${Number.isFinite(x.d) ? dayLabel(x.d, x.F.tz) : ''}${x.cx ? ' · cancelled' : ''}` : cat === 'stay' ? (Number.isFinite(x.i) ? `${dayLabel(x.i, itemTz(x))} → ${dayLabel(x.o, itemTz(x))}` : '') : cat === 'plan' ? (x.date ? labelYmd(x.date) + (x.time ? ' ' + x.time : '') : 'No date') : cat === 'task' ? (x.done ? 'Done' : x.due ? 'Due ' + labelYmd(x.due) : '') : cat === 'place' ? (x.area || '') : (x.text || '').slice(0, 60);
  return `<article class="card"><div class="row between"><div class="row"><div class="tone">${ico(CATS[cat].icon)}</div><b>${CATS[cat].l}</b></div><span class="chip">${list.length}</span></div>
    ${list.length ? `<div class="list" style="margin-top:12px">${list.map(x => `<button class="li" data-edit="${esc(x.id)}"><span class="tone">${ico(CATS[cat].icon, 's')}</span><span><b>${esc(x.no || x.name || 'Untitled')}</b><span>${esc(sub(x))}</span></span>${ico('edit', 's')}</button>`).join('')}</div>` : ''}
    <div class="btns"><button class="btn" data-new="${cat}">${ico('plus', 's')}Add ${esc(CATS[cat].one)}</button></div></article>`;
}
V.settings = M => {
  const cloudTxt = cloud.state === 'synced' ? ['ok', 'Saved to the cloud and synced between devices'] : cloud.state === 'empty' ? ['warn', 'Not saved to the cloud yet'] : cloud.state === 'loading' ? ['', 'Connecting…'] : cloud.state === 'readonly' ? ['warn', 'View only: ask the owner for edit access'] : ['', 'Saved on this device only'];
  const th = store.get('theme', 'auto');
  return `<div class="set"><h1>Settings</h1>
  <div class="row wrap"><span class="chip ${cloudTxt[0]}">${ico('cloud', 'xs')}${esc(cloudTxt[1])}</span>${cloud.state === 'empty' || cloud.state === 'local' && db ? '<button class="btn" data-pushall>Save everything to the cloud</button>' : ''}</div>
  ${tripsHTML()}
  ${googleHTML()}
  <h2>Trip</h2><div class="card fm">
    <div class="two"><label>Trip name<input data-trip="name" value="${esc(trip.name)}"></label><label>Main city<input data-trip="place" value="${esc(trip.place)}"></label></div>
    <label>Destination time zone${tzSel('tz', trip.tz)}</label>
    <div class="two"><label>Local currency<input data-trip="cur" value="${esc(trip.cur)}" maxlength="3"></label><label>Symbol<input data-trip="curSym" value="${esc(trip.curSym)}" maxlength="3"></label></div>
    <div class="two"><label>Home currency<input data-trip="home" value="${esc(trip.home)}" maxlength="3"></label><label>Symbol<input data-trip="homeSym" value="${esc(trip.homeSym)}" maxlength="4"></label></div>
    ${trip.cur !== trip.home ? `<label>Rate: 1 ${esc(trip.cur)} in ${esc(trip.home)}<input data-trip="rate" inputmode="decimal" value="${esc(trip.rateManual ? trip.rate : fmtRate(rate()))}"${trip.rateManual ? '' : ' disabled'}></label>
    <div class="row" style="gap:4px;margin-top:-4px"><label class="chk"><input type="checkbox" data-ratelive${trip.rateManual ? '' : ' checked'}>Update the rate daily</label>${info(`${esc(fxLine())}. Uses the European Central Bank’s reference rate from <a href="https://frankfurter.dev" target="_blank" rel="noopener">Frankfurter</a>. Turn this off to type the rate your card gives you.`, 'About the rate')}</div>` : ''}
    <div class="two"><label>Home city<input data-trip="homeCity" value="${esc(trip.homeCity)}"></label><label>Booking reference<input data-trip="ref" value="${esc(trip.ref || '')}"></label></div>
    <label>Home time zone${tzSel('homeTz', trip.homeTz)}</label>
    <label>Trip colour<input class="hue" type="range" min="0" max="359" data-trip="hue" value="${esc(trip.hue)}"></label>
  </div>
  ${alarmHTML()}
  <h2>Look</h2><div class="seg" role="group" aria-label="Theme"><button data-theme-set="auto" aria-pressed="${th === 'auto'}">Auto</button><button data-theme-set="light" aria-pressed="${th === 'light'}">Light</button><button data-theme-set="dark" aria-pressed="${th === 'dark'}">Dark</button></div>
  ${NATIVE ? `<h3 style="margin-top:14px">App icon</h3><div class="iconpick" role="group" aria-label="App icon">${APP_ICONS.map(([k, l]) => `<button data-appicon="${k}" aria-pressed="${store.get('appIcon', 'navy') === k}"><img src="icons/app/${k}.png" alt=""><span>${l}</span></button>`).join('')}</div>` : ''}
  <h2>Travellers ${info(`Details power the food card, the Help page and passport reminders. ${db ? 'Anyone you share Waypoko with can see them.' : 'They stay on this device and in trip files you save.'}`)}</h2><div class="card"><div class="list">${people.map(p => `<button class="li" data-person="${esc(p.id)}"><span class="tone">${ico('user', 's')}</span><span><b>${esc(p.name || p.short)}</b><span>${esc([p.role === 'child' ? 'Child' : p.role === 'infant' ? 'Infant' : 'Adult', (p.diet || []).length + (p.allergy || []).length ? 'food card' : '', p.insurer ? 'insurance' : '', p.passportExp ? 'passport ' + p.passportExp : ''].filter(Boolean).join(' · '))}</span></span>${ico('edit', 's')}</button>`).join('')}</div>
    <div class="btns"><button class="btn" data-person="new">${ico('plus', 's')}Add traveller</button></div></div>
  <h2>What’s in this trip</h2><div class="stack">${Object.keys(CATS).map(c => catList(c, M)).join('')}</div>
  <h2>Travel Agent</h2>${aiSettingsHTML()}
  ${inClaude ? '' : '<!--'}<h2>Connections</h2><div class="stack">
    <article class="card"><div class="row"><div class="tone">${ico('cal')}</div><div><b>Google Calendar</b><div class="small muted">${cal.state === 'live' ? 'Two-way: reads your trip dates; add, update or remove events from any entry.' : cal.state === 'off' ? (inClaude ? 'Not available in this view.' : 'Not in the web version yet. Calendar sync works when Waypoko runs inside Claude.') : esc(cal.msg || 'Waiting for access.')}</div></div></div>${mcp ? `<div class="btns"><button class="btn" data-sync>${ico('sync', 's')}Refresh now</button></div>` : ''}</article>
    <article class="card"><div class="row"><div class="tone">${ico('check')}</div><div><b>Google Tasks</b><div class="small muted">There’s no Google Tasks connector for Claude yet. To-dos live in Waypoko and sync between your devices, and any to-do with a due date can go to Google Calendar as a reminder.</div></div></div></article>
  </div>${inClaude ? '' : '-->'}
  ${permSetHTML()}
  <h2>Offline map</h2><div class="card" id="offmap">${offHTML()}</div>
  <h2>Smoothness</h2><div class="card" id="pf">${pfHTML()}</div>
  <h2>Data ${info('A backup holds every trip on this device with its travellers and entries, plus your guide checklist, flashcard progress and look. Use it to move to another phone. Photos and assistant keys stay on this device. Clearing the trip removes all its entries and resets its settings; travellers are kept.')}</h2><div class="card"><div class="btns" style="margin-top:0"><button class="btn" data-export>${ico('down', 's')}Save a backup</button>${fileBtn()}</div>
    <div class="btns"><label class="btn" tabindex="0">${ico('star', 's')}Google Maps saved places<input type="file" accept=".zip,.csv,.json,application/zip,text/csv,application/json" data-gmfile hidden></label>${info('In Google Takeout, export “Saved” (and “Maps (your places)” for starred places). Pick the zip, or one list’s CSV. Places near this trip are added as places of interest; ones already in the trip are matched.')}</div>
    <div class="btns"><button class="btn danger" data-restore>Clear the trip</button></div></div>
  </div>`;
};

// ============ SHEETS ============
function openSheet(title, html) { const d = $('#sheet'); $('#sheet-t').textContent = title; $('#sheet-b').innerHTML = html; d.style.transform = ''; if (!d.open) { d.showModal(); document.documentElement.classList.add('lock'); } d.scrollTop = 0; }
// A touchmove listener that may stop a scroll makes every scroll wait for the page's script before it starts. So it may only
// do that while `need()` says a swipe could be a drag; otherwise the browser scrolls on its own. Returns the re-check.
function moveListener(el, fn, need) {
  let now = null;
  const check = () => { const n = !!need(); if (n === now) return; if (now != null) el.removeEventListener('touchmove', fn); now = n; el.addEventListener('touchmove', fn, { passive: !n }); };
  el.addEventListener('scroll', check, { passive: true }); check(); return check;
}
function attachSheetDrag(sh, grabOnly) {
  let g = null;
  const reset = () => { sh.style.transition = ''; sh.style.transform = ''; };
  sh.addEventListener('close', () => { document.documentElement.classList.remove('lock'); reset(); });
  const start = (y, target) => { if (target.closest('input,textarea,select,.lmap,.plan,.tok')) return; const onGrab = !!target.closest('.grab,.dh'); if (grabOnly && !onGrab) return; g = { y0: y, s: [], on: false, onGrab }; };
  const move = (y, e) => {
    if (!g) return; const dy = y - g.y0;
    if (!g.on) { if (dy > 6 && (sh.scrollTop <= 0 || g.onGrab)) { g.on = true; sh.style.transition = 'none'; } else if (Math.abs(dy) > 6) { g = null; return; } else return; }
    if (e.cancelable) e.preventDefault();
    g.dy = Math.max(0, dy); sh.style.transform = `translateY(${g.dy}px)`;
    g.s.push([y, performance.now()]); if (g.s.length > 5) g.s.shift();
  };
  const end = () => {
    if (!g || !g.on) { g = null; return; }
    const a = g.s[0], b = g.s[g.s.length - 1], v = a && b && b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0;
    const go = g.dy > Math.min(160, sh.offsetHeight * .3) || v > .55; g = null;
    if (go) { sh.style.transition = 'transform .22s cubic-bezier(.4,0,1,1)'; sh.style.transform = 'translateY(110%)'; setTimeout(() => sh.close(), 210); }
    else { sh.style.transition = 'transform .28s cubic-bezier(.2,.9,.3,1.2)'; sh.style.transform = ''; setTimeout(reset, 300); }
  };
  sh.addEventListener('touchstart', e => start(e.touches[0].clientY, e.target), { passive: true });
  sh.wpCheck = moveListener(sh, e => move(e.touches[0].clientY, e), () => !grabOnly && sh.scrollTop <= 0); // the handle and title row have touch-action: none
  sh.addEventListener('touchend', end); sh.addEventListener('touchcancel', end);
  sh.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.target.closest('.grab,.dh') && !e.target.closest('button')) { start(e.clientY, e.target); sh.setPointerCapture(e.pointerId); } });
  sh.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') move(e.clientY, e); });
  sh.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') end(); });
}
attachSheetDrag($('#sheet'));
attachSheetDrag($('#ai'), true);
const closeSheet = () => { const d = $('#sheet'); if (d.open) d.close(); };
function detailHTML(x) {
  const n = norm(x), c = CATS[x.cat];
  const rows = [];
  if (x.cat === 'flight') { rows.push(['Route', `${x.from} ${n.F.city} → ${x.to} ${n.T.city}`]); if (Number.isFinite(n.d)) rows.push(['Departs', `${dayLabel(n.d, n.F.tz)} ${hm(n.d, n.F.tz)} local`]); if (Number.isFinite(n.a)) rows.push(['Arrives', `${dayLabel(n.a, n.T.tz)} ${hm(n.a, n.T.tz)} local`]); rows.push(['Airline', x.by], ['Terminals', [x.fromT, x.toT].filter(Boolean).join(' → ')]); }
  if (x.cat === 'stay') { rows.push(['Check-in', Number.isFinite(n.i) ? dayLabel(n.i, itemTz(x)) + (x.datesOnly ? '' : ' ' + hm(n.i, itemTz(x))) : ''], ['Check-out', Number.isFinite(n.o) ? dayLabel(n.o, itemTz(x)) + (x.datesOnly ? '' : ' ' + hm(n.o, itemTz(x))) : ''], ['Address', x.addr], ['Station', x.near], ['Phone', x.tel]); }
  if (x.cat === 'place' && x.date) rows.push(['Planned for', labelYmd(x.date) + (x.time ? ', ' + x.time : '')]);
  if (x.cat === 'plan') rows.push(['When', x.date ? labelYmd(x.date) + (x.time ? ', ' + x.time : '') : 'No date yet'], ['Where', x.place], ['In Japanese', x.addrLocal], ['Station', x.near], ['Tour stops', x.stops]);
  if (x.cat === 'place') rows.push(['Area', x.area], ['Address', x.addr], ['In Japanese', x.addrLocal], ['Station', x.near], ['Why', x.why], ['When', x.when]);
  if (x.cat === 'task') rows.push(['Due', x.due ? labelYmd(x.due) : ''], ['Who', people.find(p => p.id === x.who)?.short || 'Everyone'], ['Status', x.done ? 'Done' : 'Open']);
  if (x.cat === 'note') rows.push(['', x.text]);
  if (x.cat === 'expense') rows.push(['Amount', expTxt(x)], ['Date', x.date ? labelYmd(x.date) : ''], ['Type', EXP_KIND[x.kind] || '']);
  const loc = x.cat === 'stay' ? (x.name + ', ' + (x.addr || '')) : x.place || (x.cat === 'place' ? x.name + ' ' + (x.area || '') : '');
  const canCal = mcp && ['flight', 'stay', 'plan', 'task'].includes(x.cat) && (x.cat !== 'plan' || x.date) && (x.cat !== 'task' || x.due);
  return `<div class="stack">${cfHTML(x.id)}${wxWarn(x)}
    <div class="row wrap"><button class="chip pri" data-typesheet="${esc(x.id)}" aria-label="Type: ${esc(c.one)}. Change">${ico(c.icon, 'xs')}${esc(c.one)}${ico('chev', 'xs')}</button>${x.status === 'cancelled' ? '<span class="chip err">Cancelled</span>' : ''}${x.tag ? `<span class="chip">${esc(x.tag)}</span>` : ''}${x.cal ? '<span class="chip ok">In Google Calendar</span>' : ''}</div>
    ${['plan', 'place'].includes(x.cat) && !x.addrLocal && !(x.cat === 'place' ? x.addr : x.place) ? `<div class="warnbox" style="align-items:center"><span style="flex:1">No address yet.</span><button class="btn" data-findaddr="${esc(x.id)}">${ico('search', 's')}Find address</button></div>` : ['plan', 'place', 'stay'].includes(x.cat) && !x.addrLocal && isJa() ? `<div class="row between" style="gap:8px"><span class="small muted">No Japanese address for drivers yet.</span><button class="btn plain" data-findaddr="${esc(x.id)}">${ico('search', 's')}Look it up</button></div>` : ''}
    ${x.qr ? `<div class="qrbox" data-qr="${esc(x.qr)}"><div class="spin"></div></div><p class="fine" style="text-align:center">Turn your screen brightness up at the gate.</p>` : ''}
    ${rows.filter(r => r[1]).map(([k, v]) => `<div>${k ? `<div class="small muted">${esc(k)}</div>` : ''}<div style="white-space:pre-wrap">${esc(v)}</div></div>`).join('')}
    ${x.price ? `<div><div class="small muted">Price</div>${price(x.price, 0, '', true)}</div>` : ''}
    ${x.note ? `<div><div class="small muted">Note</div><div style="white-space:pre-wrap">${esc(x.note)}</div></div>` : ''}
    ${codeChips(x.codes)}
    ${x.photos && x.photos.length ? `<div class="photos">${x.photos.map(p => p.local ? `<button type="button" data-pview aria-label="Open the photo"><img data-idb="${esc(p.id)}" alt="Attached photo"></button>` : (u => u ? `<button type="button" data-pview aria-label="Open the photo"><img src="${esc(u)}" data-pid="${esc(p.id || '')}" alt="Attached photo"></button>` : '')(safeUrl(p.url) || safeUrl('/_blob/' + p.id))).join('')}</div>` : ''}
    <div class="btns">
      <button class="btn fill" data-edit="${esc(x.id)}">${ico('edit', 's')}Edit</button>
      ${hasLL(x) ? `<button class="btn" data-mapgo="${esc(x.id)}">${ico('map', 's')}On the map</button>` : ''}
      <button class="btn" data-addto="${esc(x.id)}">${ico('plus', 's')}Add info</button>
      <button class="btn" data-eshare="${esc(x.id)}">${ico('share', 's')}Send</button>
      ${x.cat === 'task' ? `<button class="btn" data-done="${esc(x.id)}">${ico('check', 's')}${x.done ? 'Mark open' : 'Mark done'}</button>` : ''}
      ${loc ? `<a class="btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(loc)}" target="_blank" rel="noopener">${ico('pin', 's')}Directions</a>` : ''}
      ${hasAddr(x) ? `<button class="btn" data-driver="${esc(x.id)}">${ico('car', 's')}Show driver</button>` : ''}
    </div>
    ${canCal ? `<div class="btns">${x.cal ? `<button class="btn" data-calup="${esc(x.id)}">${ico('sync', 's')}Update calendar event</button><button class="btn plain" data-caldel="${esc(x.id)}">Remove from calendar</button>` : `<button class="btn" data-caladd="${esc(x.id)}">${ico('cal', 's')}Add to Google Calendar</button>`}</div>` : ''}
    <div class="btns"><button class="btn danger" data-del="${esc(x.id)}">${ico('trash', 's')}Delete</button></div></div>`;
}
async function renderQRs(root) {
  const boxes = root.querySelectorAll('[data-qr]'); if (!boxes.length) return;
  try { await loadScript('vendor/qrcode.js'); } catch { boxes.forEach(b => b.textContent = 'QR library missing'); return; }
  boxes.forEach(b => { try { const q = qrcode(0, 'M'); q.addData(b.dataset.qr); q.make(); b.innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); } catch { b.textContent = 'Couldn’t draw this QR code.'; } });
}
function openDetail(id) { const x = items.find(i => i.id === id); if (!x) return; openSheet(x.no || x.name || 'Entry', detailHTML(x)); renderQRs($('#sheet-b')); hydratePhotos($('#sheet-b')); }

// Places of interest (saved, starred): every place entry, plus anything else starred on the map (a booking you like)
const isSaved = x => !!x && (x.cat === 'place' || !!x.fav);
// Editor
function fieldHTML([k, label, type, opt], o, ctxTz) {
  const v = o[k] ?? '';
  if (type === 'textarea') return `<label>${esc(label)}<textarea name="${k}">${esc(v)}</textarea></label>`;
  if (type === 'select') return `<label>${esc(label)}<select name="${k}">${opt.map(([a, b]) => `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
  if (type === 'cur') { const cs = [...new Set([trip.cur, trip.home, v].filter(Boolean))]; return `<label>${esc(label)}<select name="${k}">${cs.map(c => `<option${c === (v || trip.cur) ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`; }
  if (type === 'who') return `<label>${esc(label)}<select name="${k}"><option value="">Everyone</option>${people.map(p => `<option value="${esc(p.id)}"${p.id === v ? ' selected' : ''}>${esc(p.short || p.name)}</option>`).join('')}</select></label>`;
  if (type === 'multi') return `<fieldset><legend>${esc(label)}</legend><div class="opt">${Object.entries(opt).map(([a, b]) => `<label><input type="checkbox" name="${k}" value="${a}"${(v || []).includes(a) ? ' checked' : ''}>${esc(b[0])}</label>`).join('')}</div></fieldset>`;
  if (type === 'codes') { const rows = (v && v.length ? v : [{ l: '', c: '' }]); return `<fieldset><legend>${esc(label)}</legend><div class="stack" data-codes>${rows.map(r => codeRow(r)).join('')}</div><button type="button" class="btn plain" data-addcode style="justify-self:start">${ico('plus', 's')}Add code</button></fieldset>`; }
  if (type.startsWith('dt')) { const tz = type === 'dt-from' ? AP(o.from, o.fromTz).tz : type === 'dt-to' ? AP(o.to, o.toTz).tz : ctxTz; return `<label>${esc(label)} <span class="small muted" style="font-weight:500">(${esc(tz)})</span><input type="datetime-local" name="${k}" value="${esc(v ? isoToWall(v, tz) : '')}"></label>`; }
  const t = type === 'num' ? 'number' : type === 'iata' ? 'text' : type;
  return `<label>${esc(label)}<input type="${t}" name="${k}" value="${esc(v)}"${type === 'iata' ? ' maxlength="4" autocapitalize="characters" style="text-transform:uppercase"' : ''}${type === 'num' ? ' inputmode="decimal" step="any"' : ''}${opt && type !== 'num' ? ` placeholder="${esc(opt)}"` : ''}></label>`;
}
const codeRow = r => `<div class="coderow"><input name="code-l" placeholder="Label" value="${esc(r.l || '')}"><input name="code-c" placeholder="Code" value="${esc(r.c || '')}"><button type="button" class="ib" data-rmcode aria-label="Remove">${ico('x', 's')}</button></div>`;
let edPreset = null;
function openEditor(cat, id, preset = {}, over) {
  edPreset = id ? null : preset;
  const o = over || (id ? clone(items.find(i => i.id === id) || {}) : { cat, ...preset });
  const fields = CATS[o.cat || cat].fields;
  openSheet(`${id ? 'Edit' : 'New'} ${CATS[o.cat || cat].one}`, `<form class="fm" id="edform" data-cat="${esc(o.cat || cat)}" data-id="${esc(id || '')}"><label>Type<select data-edtype>${TYPES.map(([k, l]) => `<option value="${k}"${k === typeOf({ ...o, cat: o.cat || cat }) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>${fields.map(f => fieldHTML(f, o, itemTz(o))).join('')}
    ${o.qr ? `<div class="small muted">${ico('qr', 'xs')} QR code attached</div>` : ''}${o.photos && o.photos.length ? `<div class="small muted">${o.photos.length} photo(s) attached</div>` : ''}
    <div class="btns"><button class="btn fill" type="submit">${ico('check', 's')}Save</button><button class="btn" type="button" data-close>Cancel</button></div></form>`);
  pending = pending && pending.forNew ? pending : null;
}
function readForm(form, fields, base) {
  const fd = new FormData(form), o = { ...base };
  for (const [k, , type] of fields) {
    if (type === 'codes') { const ls = fd.getAll('code-l'), cs = fd.getAll('code-c'); o.codes = cs.map((c, i) => ({ l: String(ls[i] || '').trim(), c: String(c).trim() })).filter(x => x.c); continue; }
    if (type === 'multi') { o[k] = fd.getAll(k); continue; }
    let v = String(fd.get(k) ?? '').trim();
    if (type === 'iata') v = v.toUpperCase();
    if (type === 'num') v = v === '' ? '' : +v;
    o[k] = v;
  }
  for (const [k, , type] of fields) if (type.startsWith('dt') && o[k] && !/[+-]\d\d:\d\d$|Z$/.test(o[k])) {
    const tz = type === 'dt-from' ? AP(o.from, o.fromTz).tz : type === 'dt-to' ? AP(o.to, o.toTz).tz : itemTz(o);
    o[k] = wallToIso(o[k], tz);
  }
  Object.keys(o).forEach(k => (o[k] === '' || o[k] == null) && delete o[k]);
  return o;
}
function openPerson(id) {
  const p = id === 'new' ? { id: uid(), role: 'adult' } : clone(people.find(x => x.id === id) || {});
  openSheet(id === 'new' ? 'New traveller' : (p.short || p.name || 'Traveller'), `<form class="fm" id="pform" data-id="${esc(p.id)}">${PERSON_FIELDS.map(f => fieldHTML(f, p, trip.tz)).join('')}
    <div class="btns"><button class="btn fill" type="submit">${ico('check', 's')}Save</button><button class="btn" type="button" data-close>Cancel</button>${id !== 'new' ? `<button class="btn danger" type="button" data-delperson="${esc(p.id)}">${ico('trash', 's')}Remove</button>` : ''}</div></form>`);
}
const addrOf = x => x.addr || x.place || (x.cat === 'place' ? [x.name, x.area].filter(Boolean).join(', ') : '');
const hasAddr = x => !!(x.addrLocal || addrOf(x));
// Places shown to a driver, newest first: the taxi widget lists them (this device only, any trip)
function driverRecent(x) {
  const key = o => [o.local || o.name, o.addrLocal || o.addr].join('|'); if (!(x.local || x.name) || !(x.addrLocal || x.addr)) return;
  const r = { name: x.name || '', local: x.local || '', addr: x.addr || '', addrLocal: x.addrLocal || '', tel: x.tel || '', ja: isJa(), lang: trip.lang || '', at: Date.now() };
  store.set('drv', [r, ...store.get('drv', []).filter(o => key(o) !== key(r))].slice(0, 8)); widgetSync();
}
// A line of local-language text to show someone, with a button that reads the whole line aloud
const sayLine = (text, style = '', lang = trip.lang) => `<div class="sayl"><div lang="${esc(lang)}" class="big-jp"${style ? ` style="${style}"` : ''}>${esc(text)}</div><button class="ib" data-jsay="${esc(text)}" aria-label="Listen">${ico('vol', 's')}</button></div>`;
function driverSheet(x) {
  const ja = isJa(); driverRecent(x);
  // The address comes first and biggest: it's what finds the place in any country; then the name
  const name = x.local || x.name, addr = x.addrLocal || x.addr || '', all = [addr, name].filter(Boolean).join(ja ? '。' : ', ');
  openSheet('Show this to the driver', `<div class="stack">
    <button class="btn fill" data-jsay="${esc(all)}">${ico('vol', 's')}Say it all</button>
    ${addr ? `${sayLine(addr, 'font-size:30px;margin-top:0')}${x.addrLocal && x.addr ? `<div class="small muted">${esc(x.addr)}</div>` : ''}` : ''}
    ${name ? sayLine(name, `font-size:22px${addr ? '' : ';margin-top:0'}`) : ''}${x.local && x.name && x.local !== x.name ? `<div class="small muted">${esc(x.name)}</div>` : ''}
    ${x.tel ? `<div class="small">${ico('phone', 'xs')} ${esc(x.tel)}</div>` : ''}
    ${ja ? `<div lang="ja" class="big-jp" style="font-size:24px">ここまでお願いします。</div><div class="small muted">Koko made onegaishimasu · “To here, please.”</div>` : ''}
    ${ja && !x.addrLocal && x.id ? `<div class="warnbox">${ico('alert', 's')}<span>Drivers read Japanese addresses most easily. Add one under Edit → “Address in local script”.</span></div>` : ''}
    ${x.addr ? `<div class="btns"><a class="btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((x.name ? x.name + ', ' : '') + x.addr)}" target="_blank" rel="noopener">${ico('pin', 's')}Open in Maps</a></div>` : ''}</div>`);
}
function confirmBox(text, yesLabel, attr) { openSheet('Are you sure?', `<p>${esc(text)}</p><div class="btns"><button class="btn danger" ${attr}>${esc(yesLabel)}</button><button class="btn" data-close>Cancel</button></div>`); }

// ============ CLOUD (db) ============
const base = () => 'trips/' + trip.id;
const strip = o => JSON.parse(JSON.stringify(o));
function dbErr(e) { const m = String(e && (e.code || e.message) || ''); if (/permission|denied|forbidden|unauth/i.test(m)) { cloud.state = 'readonly'; return 'View only: ask the trip owner for edit access'; } return 'Saved on this device. The cloud didn’t answer.'; }
async function saveItem(it, quiet) {
  it.updated = Date.now(); const i = items.findIndex(x => x.id === it.id); i >= 0 ? items[i] = it : items.push(it);
  store.set('items', items); render(true);
  if (db) try { await db.doc(`${base()}/items/${it.id}`).set(strip(it)); if (!quiet) toast('Saved'); } catch (e) { toast(dbErr(e)); }
  else if (!quiet) toast('Saved on this device');
}
async function deleteItem(id) {
  tombAdd(id, items.find(x => x.id === id));
  items = items.filter(x => x.id !== id); store.set('items', items); render(true);
  if (db) try { await db.doc(`${base()}/items/${id}`).delete(); } catch (e) { toast(dbErr(e)); }
}
let tripT;
function saveTrip() { trip.updated = Date.now(); store.set('trip', trip); alarmSync(); clearTimeout(tripT); tripT = setTimeout(async () => { if (db) try { await db.doc(base()).set(strip(trip)); } catch (e) { toast(dbErr(e)); } }, 600); }
async function savePerson(p) { p.updated = Date.now(); const i = people.findIndex(x => x.id === p.id); i >= 0 ? people[i] = p : people.push(p); store.set('people', people); render(true); if (db) try { await db.doc(`${base()}/people/${p.id}`).set(strip(p)); toast('Saved'); } catch (e) { toast(dbErr(e)); } }
async function deletePerson(id) { tombAdd('p:' + id); people = people.filter(x => x.id !== id); store.set('people', people); render(true); if (db) try { await db.doc(`${base()}/people/${id}`).delete(); } catch (e) { toast(dbErr(e)); } }
async function pushAll() {
  if (!db) return toast('Cloud saving isn’t available in this view');
  toast('Saving to the cloud…');
  const pause = () => new Promise(r => setTimeout(r, 350));
  try { await db.doc(base()).set(strip(trip)); for (const it of items) { await pause(); await db.doc(`${base()}/items/${it.id}`).set(strip(it)); } for (const p of people) { await pause(); await db.doc(`${base()}/people/${p.id}`).set(strip(p)); } cloud.state = 'synced'; toast('Everything is saved to the cloud'); render(true); }
  catch (e) { toast(dbErr(e)); }
}
async function initDb() {
  try { db = window.claude && await window.claude.use('db'); } catch { db = null; }
  if (!db) { cloud.state = 'off'; return render(true); }
  cloud.state = 'loading'; render(true);
  const fresh = s => !(s.metadata && s.metadata.fromCache);
  db.doc(base()).onSnapshot(s => {
    if (s.exists) { trip = { ...DEFAULT_TRIP, ...s.data(), id: trip.id }; store.set('trip', trip); applyHue(); safeRender(); }
    else if (fresh(s)) { cloud.state = 'empty'; safeRender(); }
  }, () => {});
  db.collection(base() + '/items').onSnapshot(q => {
    if (!q.docs.length) { if (fresh(q) && cloud.state !== 'synced') { cloud.state = 'empty'; safeRender(); } return; }
    items = q.docs.map(d => ({ ...d.data(), id: d.data().id || d.id })); store.set('items', items); cloud.state = 'synced'; safeRender();
  }, () => {});
  db.collection(base() + '/people').onSnapshot(q => { if (!q.docs.length) return; people = q.docs.map(d => ({ ...d.data(), id: d.data().id || d.id })); store.set('people', people); safeRender(); }, () => {});
  db.doc('checks/' + GUIDE.id).onSnapshot(s => {
    if (!s.exists || !fresh(s)) return; const data = s.data(); if (!data || !Array.isArray(data.done)) return;
    checks[GUIDE.id] = data.done.filter(n => Number.isInteger(n) && n >= 0 && n < GUIDE.steps.length); store.set('checks', checks); if (view === 'narita') safeRender();
  }, () => {});
}

// ============ TRIP FILES (backup, move between devices) ============
const fileBtn = (t = 'Load a file') => `<label class="btn" tabindex="0">${ico('doc', 's')}${t}<input type="file" accept=".json,application/json" data-importfile hidden></label>`;
// A file holds the open trip at the top (so older versions can still read it), plus every other trip
// on this device and the personal settings. Never: assistant keys and chats, or photos.
const PREF_KEYS = ['checks', 'theme', 'cur', 'keepPhoto', 'mapStyle'];
const prefKey = k => PREF_KEYS.includes(k) || /^fc:[\w-]+$/.test(k);
const noLocal = list => (list || []).map(x => x && x.photos ? { ...x, photos: x.photos.filter(p => !p.local) } : x);
function backupData() {
  const prefs = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('wp:') && prefKey(k.slice(3))) prefs[k.slice(3)] = store.get(k.slice(3), null); }
  const library = Object.fromEntries(Object.entries(lib()).filter(([, b]) => b && b.trip).map(([k, b]) => [k, { ...b, items: noLocal(b.items) }]));
  return blank() ? { waypoint: 1, exported: new Date().toISOString(), trip: null, people: [], items: [], library, prefs } : { waypoint: 1, exported: new Date().toISOString(), trip, people, items: noLocal(items), library, prefs };
}
async function exportTrip() {
  const data = backupData(), library = data.library;
  const n = Object.keys(library).length;
  const name = `${n ? 'waypoint-backup' : String(trip.name || 'trip').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trip'}-${ymd(Date.now(), trip.tz)}.waypoint.json`;
  if (NATIVE) { try { await nSaveFile(name, JSON.stringify(data, null, 1)); } catch { toast('Couldn’t save the backup'); } return; }
  const file = new File([JSON.stringify(data, null, 1)], name, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1e4); toast(n ? `Backup saved: ${n + 1} trips` : 'Trip file saved');
}
let importing = null;
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
const okItem = x => isObj(x) && typeof x.id === 'string' && x.id;
const cleanBundle = b => ({ trip: b.trip, items: (Array.isArray(b.items) ? b.items : []).filter(x => okItem(x) && CATS[x.cat]), people: Array.isArray(b.people) ? b.people.filter(okItem) : [] });
async function readTripFile(file) {
  let o; try { o = JSON.parse(await file.text()); } catch { o = null; }
  if (!o || o.waypoint !== 1 || !isObj(o.trip) || !Array.isArray(o.items)) return toast('That isn’t a Waypoko trip file');
  importing = cleanBundle(o); if (!Array.isArray(o.people)) importing.people = clone(people);
  if (typeof importing.trip.id !== 'string' || !importing.trip.id) importing.trip = { ...importing.trip, id: 'trip-' + uid() };
  importing.library = isObj(o.library) ? Object.fromEntries(Object.values(o.library).filter(b => isObj(b) && isObj(b.trip) && typeof b.trip.id === 'string' && b.trip.id && b.trip.id !== importing.trip.id).map(b => [b.trip.id, cleanBundle(b)])) : {};
  importing.prefs = isObj(o.prefs) ? Object.fromEntries(Object.entries(o.prefs).filter(([k]) => prefKey(k))) : {};
  const n = importing.items.length, m = importing.people.length, tid = importing.trip.id, more = Object.keys(importing.library).length;
  importing.add = tid !== trip.id && items.length > 0;
  const what = `“${importing.trip.name || 'Trip'}” with ${n} ${n === 1 ? 'entry' : 'entries'} and ${m} ${m === 1 ? 'traveller' : 'travellers'}`;
  const also = more ? ` ${more} more ${more === 1 ? 'trip' : 'trips'} in the backup ${more === 1 ? 'is' : 'are'} added too, replacing copies of the same trips.` : '';
  confirmBox((importing.add ? `Load ${what}? ${lib()[tid] ? 'It replaces the copy of this trip on this device and opens it.' : `It’s added as another trip and opened. ${trip.name} stays on this device.`}` : `Load ${what}? It replaces what’s on this device now.`) + also, 'Load', 'data-importok');
}
function restoreExtras(more, prefs) {
  if (more && Object.keys(more).length) { const l = lib(); for (const [k, b] of Object.entries(more)) if (k !== trip.id) l[k] = b; setLib(l); }
  for (const [k, v] of Object.entries(prefs || {})) store.set(k, v);
  if (prefs && isObj(prefs.checks)) checks = prefs.checks;
  if (prefs && prefs.theme) applyTheme();
}
async function applyImport() {
  if (!importing) return;
  const more = importing.library, prefs = importing.prefs;
  untomb(importing); for (const b of Object.values(more || {})) untomb(b);
  if (importing.add) {
    const l = lib(), b = { trip: importing.trip, people: importing.people, items: importing.items };
    l[trip.id] = { trip, people, items }; delete l[b.trip.id]; setLib(l); importing = null; closeSheet();
    const ok = swapIn(b); restoreExtras(more, prefs);
    if (ok) { render(); toast(`Opened ${trip.name}`); if (db) pushAll(); }
    return;
  }
  const keepPhotos = new Map(items.filter(x => x.photos).map(x => [x.id, x.photos.filter(p => p.local)]));
  trip = { ...DEFAULT_TRIP, ...importing.trip }; people = importing.people;
  items = importing.items.map(x => { const lp = keepPhotos.get(x.id); return lp && lp.length ? { ...x, photos: [...(x.photos || []), ...lp] } : x; });
  importing = null; store.set('trip', trip); store.set('items', items); store.set('people', people);
  restoreExtras(more, prefs);
  mSel = mFor = null; autoRan = false; mMoved = false;
  applyHue(); closeSheet(); render(); toast('Trip loaded');
  if (db) pushAll();
}

// ============ PHOTOS ON THE DEVICE (IndexedDB, used when there's no cloud asset store) ============
const photoDb = () => new Promise((res, rej) => { const r = indexedDB.open('waypoint', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function photoTx(mode, fn) { const d = await photoDb(); return new Promise((res, rej) => { const t = d.transaction('photos', mode), q = fn(t.objectStore('photos')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); }
const putPhoto = (id, blob) => photoTx('readwrite', s => s.put(blob, id));
const getPhoto = id => photoTx('readonly', s => s.get(id));
async function hydratePhotos(root) {
  for (const img of root.querySelectorAll('img[data-idb]')) {
    try { const b = await getPhoto(img.dataset.idb); if (!b) { img.closest('button').remove(); continue; } img.src = URL.createObjectURL(b); } catch { img.closest('button').remove(); }
  }
}

// ============ GOOGLE CALENDAR (two-way) ============
const CAL = 'Google Calendar';
function calRange() { const M = model(); const s = ymd(M.start - 864e5, trip.homeTz), e = ymd(M.end + 864e5, trip.homeTz); return { startTime: s + 'T00:00:00', endTime: e + 'T23:59:00', orderBy: 'startTime', pageSize: 250 }; }
let calInput = null;
function payloadOf(r) { let p = r && r.payload; if (typeof p === 'string') { try { p = JSON.parse(p); } catch { p = null; } } return p; }
function readEvents(r) {
  const p = payloadOf(r), list = p && Array.isArray(p.events) ? p.events : [];
  return list.filter(e => e && e.status !== 'cancelled').map(e => {
    const s = e.start || {}, en = e.end || {}, allDay = !!s.date;
    return { id: String(e.id || ''), title: String(e.summary || 'Untitled event'), loc: String(e.location || ''), allDay, start: allDay ? String(s.date) : Date.parse(s.dateTime), end: allDay ? String(en.date || s.date) : Date.parse(en.dateTime || s.dateTime) };
  }).filter(e => e.allDay || Number.isFinite(e.start));
}
const CAL_ERR = { needs_reauth: 'Google Calendar needs reconnecting in claude.ai Settings → Connectors.', server_not_connected: 'Google Calendar isn’t connected. Check claude.ai Settings → Connectors.', selection_required: 'Choose which Google Calendar to use when Claude asks.', blocked_by_policy: 'Calendar access isn’t available for this page.', not_in_manifest: 'Calendar access is turned off for this page.' };
function onCalErr(err) {
  const c = err && err.code;
  if (CAL_ERR[c]) { cal.events = []; cal.state = 'error'; cal.msg = CAL_ERR[c]; }
  else if (c === 'approval_required' || c === 'consent_required') cal.state = 'ask';
  else if (['not_granted', 'capability_disabled', 'capability_removed'].includes(c)) cal.state = 'off';
  else if (c === 'held_export') { cal.state = 'error'; cal.msg = err.message || 'Calendar sync isn’t available for this copy.'; }
  else if (cal.state !== 'live') { cal.state = 'error'; cal.msg = 'Google Calendar didn’t answer. Showing the saved itinerary.'; }
  safeRender();
}
async function syncNow() {
  if (!mcp) return; if (cal.state !== 'live') cal.state = 'loading'; safeRender();
  try { const r = await mcp.callTool(CAL, 'list_events', calInput, { cache: { staleTime: 0, gcTime: 6048e5, refresh: true } }); cal.events = readEvents(r); cal.at = Date.now(); cal.state = 'live'; safeRender(); toast('Calendar synced'); }
  catch (e) { onCalErr(e); }
}
function toCal(x) {
  const n = norm(x), desc = [x.note, ...(x.codes || []).map(c => `${c.l ? c.l + ': ' : ''}${c.c}`), 'Added from Waypoko'].filter(Boolean).join('\n');
  if (x.cat === 'flight') return { summary: `Flight ${x.no}: ${x.from} → ${x.to}`, startTime: isoToWall(x.dep, n.F.tz) + ':00', endTime: isoToWall(x.arr, n.F.tz) + ':00', timeZone: n.F.tz, location: `${n.F.city} (${x.from})`, description: desc };
  if (x.cat === 'stay') { const tz = itemTz(x), a = ymd(n.i, tz), b = ymd(n.o, tz); return { summary: `Stay: ${x.name}`, allDay: true, startTime: a + 'T00:00:00', endTime: addDays(b, 1) + 'T00:00:00', location: x.addr || x.name, description: desc }; }
  if (x.cat === 'plan' && x.time) { const w = x.date + 'T' + x.time, s = Date.parse(wallToIso(w, itemTz(x))); return { summary: x.name, startTime: w + ':00', endTime: isoToWall(new Date(s + 2 * 36e5).toISOString(), itemTz(x)) + ':00', timeZone: itemTz(x), location: x.place || '', description: desc }; }
  if (x.cat === 'plan') return { summary: x.name, allDay: true, startTime: x.date + 'T00:00:00', endTime: addDays(x.date, 1) + 'T00:00:00', location: x.place || '', description: desc };
  if (x.cat === 'task') return { summary: `To-do: ${x.name}`, allDay: true, startTime: x.due + 'T00:00:00', endTime: addDays(x.due, 1) + 'T00:00:00', description: desc };
  return null;
}
async function calAction(kind, id) {
  const x = items.find(i => i.id === id); if (!x || !mcp) return;
  try {
    if (kind === 'add') { const ev = toCal(x); if (!ev) return; toast('Adding to Google Calendar…'); const r = await mcp.callTool(CAL, 'create_event', ev); const p = payloadOf(r) || {}; const eid = p.id || (p.event && p.event.id); if (eid) x.cal = String(eid); await saveItem(x, true); toast('Added to Google Calendar'); }
    if (kind === 'up') { const ev = toCal(x); toast('Updating…'); await mcp.callTool(CAL, 'update_event', { eventId: x.cal, ...ev }); toast('Calendar event updated'); }
    if (kind === 'del') { toast('Removing…'); await mcp.callTool(CAL, 'delete_event', { eventId: x.cal }); delete x.cal; await saveItem(x, true); toast('Removed from Google Calendar'); }
    mcp.invalidate(CAL, 'list_events').catch(() => {});
    if ($('#sheet').open) openDetail(id);
  } catch (e) {
    const c = e && e.code;
    toast(CAL_ERR[c] || (c === 'approval_required' ? 'Calendar changes need your approval in Claude' : c === 'tool_error' ? 'Google Calendar refused: ' + String(e.message || '').slice(0, 80) : 'Couldn’t reach Google Calendar. Check it before trying again.'));
  }
}
function importEvent(eid) {
  const e = cal.events.find(x => x.id === eid); if (!e) return;
  const it = { id: uid(), cat: 'plan', name: e.title, cal: e.id };
  if (e.allDay) it.date = e.start; else { it.date = ymd(e.start, trip.tz); it.time = hm(e.start, trip.tz); }
  if (e.loc) it.place = e.loc;
  saveItem(it); toast('Saved to your bookings');
}

// ============ SCAN: camera → QR + smart extraction → confirm ============
// PDFs (tickets, bookings) become a picture of page 1, so the QR reader and the photo reader work on them too
const isPdf = f => f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));
let pdfLib;
async function pdfOpen(file) {
  const base = new URL('vendor/pdfjs/', location.href).href;
  if (!pdfLib) { pdfLib = await import(base + 'pdf.min.mjs'); pdfLib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs'; }
  return pdfLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/' });
}
// The text a PDF carries (most e-tickets and booking mails have real text), up to 12 pages
async function pdfText(file) {
  const task = await pdfOpen(file);
  try {
    const doc = await task.promise; let out = '';
    for (let i = 1; i <= Math.min(doc.numPages, 12); i++) {
      const tc = await (await doc.getPage(i)).getTextContent();
      out += tc.items.map(t => (t.str || '') + (t.hasEOL ? '\n' : ' ')).join('') + '\n\n';
    }
    return out.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  } finally { task.destroy(); }
}
// Text for the model: a PDF's own text, a text file, or the text the phone reads in a picture ('' if none)
const isTextFile = f => /^text\/|json|calendar|rfc822/.test(f.type || '') || /\.(txt|ics|eml|json|csv|md|html?)$/i.test(f.name || '');
async function docText(file, blob) {
  try {
    if (file && isPdf(file)) { const t = await pdfText(file); if (t.replace(/\s/g, '').length > 40) return t; }
    if (file && isTextFile(file)) { let t = await file.text(); if (/html/.test(file.type) || /\.html?$/i.test(file.name)) t = new DOMParser().parseFromString(t, 'text/html').body.innerText || ''; return t.slice(0, 30000).trim(); }
    if (!blob && file && /^image\//.test(file.type)) blob = await downscale(file, 2000);
    return blob ? await nOcr(blob) : '';
  } catch { return ''; }
}
async function pdfPage(file) {
  const task = await pdfOpen(file);
  try {
    const doc = await task.promise;
    const pg = await doc.getPage(1), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(4, 2000 / Math.max(v1.width, v1.height)) });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvas: c, canvasContext: g, viewport: vp }).promise;
    return await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
  } finally { task.destroy(); }
}
async function downscale(file, max = 1600) {
  if (isPdf(file)) return pdfPage(file);
  const bmp = await createImageBitmap(file); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
}
async function decodeQR(blob) {
  const bmp = await createImageBitmap(blob);
  if ('BarcodeDetector' in window) { try { const d = new BarcodeDetector({ formats: ['qr_code'] }); const r = await d.detect(bmp); if (r[0] && r[0].rawValue) return r[0].rawValue; } catch {} }
  try { await loadScript('vendor/jsqr.js'); } catch { return ''; }
  for (const max of [1200, 800, 1800]) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, c.width, c.height);
    const res = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
    if (res && res.data) return res.data;
  }
  return '';
}
let sample = null;
async function extractInfo(blob, text) {
  const M = model();
  const prompt = `You read one travel document (a photo, screenshot or PDF): a ticket, booking confirmation, boarding pass, e-ticket, QR ticket, receipt or sign. The traveller is on a trip to ${trip.name} (${trip.place}) from ${ymd(M.start, trip.homeTz)} to ${ymd(M.end, trip.homeTz)}; local currency ${trip.cur}.
Return only JSON with this shape (use null for anything not visible; never guess codes or dates):
{"category":"flight|stay|plan|place|note","title":string|null,"date":"YYYY-MM-DD"|null,"time":"HH:MM"|null,"endDate":"YYYY-MM-DD"|null,"endTime":"HH:MM"|null,"place":string|null,"address":string|null,"price":number|null,"currency":string|null,"codes":[{"label":string,"code":string}],"flight":{"no":string,"from":"IATA","to":"IATA","dep":"YYYY-MM-DDTHH:MM","arr":"YYYY-MM-DDTHH:MM"}|null,"notes":string|null}
Use "plan" for event, museum, tour, transport or attraction tickets. Times are local to the place. Codes are booking references, ticket numbers, confirmation numbers or seat info, copied exactly.`;
  const v = await readDoc(prompt, blob, text);
  return v && typeof v === 'object' ? v : { err: 'Nothing readable found.' };
}
async function uploadPhoto(blob, file) {
  try { blob = await photoCopy(blob, file); } catch {}
  let assets = null; try { assets = window.claude && await window.claude.use('assets'); } catch {}
  if (!assets) {
    if (inClaude) { toast('Photos can only be saved by people who can edit Waypoko'); return null; }
    const id = uid(); try { await putPhoto(id, blob); return { id, local: true }; } catch { toast('Couldn’t save the photo on this device'); return null; }
  }
  try { const r = await assets.upload(blob); return { id: r.id, url: r.url }; } catch (e) { toast(e && e.message ? String(e.message) : 'Photo upload failed'); return null; }
}
function addSheet(targetId) {
  const t = targetId && items.find(i => i.id === targetId);
  openSheet(t ? `Add to “${t.no || t.name}”` : 'Add to your trip', `
    <div class="tiles"><label class="tile">${ico('camera')}<b>Photo</b><small>${NATIVE ? 'Camera or gallery' : 'Ticket, QR code or screenshot'}</small><input type="file" accept="image/*" data-photo data-target="${esc(targetId || '')}" hidden></label>
    <label class="tile">${ico('doc')}<b>File</b><small>PDF or image, from your files or Drive</small><input type="file" accept="image/*,application/pdf" data-photo data-target="${esc(targetId || '')}" hidden></label>
    <button class="tile wide" data-epaste="${esc(targetId || '')}">${ico('edit')}<b>Paste text</b><small>A confirmation email, an address, or an entry someone sent you</small></button></div>
    ${t ? '' : `<h3 style="margin-top:20px">Or add by hand</h3><div class="list">${Object.entries(CATS).map(([k, c]) => `<button class="li" data-new="${k}"><span class="tone">${ico(c.icon, 's')}</span><span><b>New ${esc(c.one)}</b><span>${esc(c.l)}</span></span>${ico('chev', 's')}</button>`).join('')}</div>`}`);
}
async function handlePhoto(file, targetId) {
  openSheet('Getting it ready', '<div class="row"><div class="spin"></div><span>One moment…</span></div>');
  let blob; try { blob = await downscale(file); } catch { return openSheet('Couldn’t open that file', `<p>${isPdf(file) ? 'That PDF couldn’t be read. Try a screenshot of it.' : 'Waypoko reads photos and PDFs. Try another file, or a screenshot.'}</p>`); }
  pending = { blob, file, url: URL.createObjectURL(blob), target: targetId || '' };
  const pre = `<img class="preview" src="${pending.url}" alt="Your photo">`;
  if (targetId) return openSheet('What is it?', `${pre}<div class="stack" style="margin-top:14px"><button class="choice" data-scan="into">${ico('search')}<span><b>Details for this entry</b><span>Read the address, times and codes, then you pick what to add</span></span></button><button class="choice" data-scan="qr">${ico('qr')}<span><b>The QR code for this entry</b><span>Waypoko reads the code and shows it big at the gate</span></span></button><button class="choice" data-scan="photo">${ico('image')}<span><b>A photo for this entry</b><span>Keep the picture with it</span></span></button></div>`);
  openSheet('What is it?', `${pre}<div class="stack" style="margin-top:14px">
    ${NATIVE ? `<button class="choice" data-taxishot>${ico('car')}<span><b>A taxi app screenshot</b><span>Find the car’s number and how to say it</span></span></button>` : ''}
    <button class="choice" data-scan="receipt">${ico('receipt')}<span><b>A receipt</b><span>Add it to your expenses with the amount it shows</span></span></button>
    <button class="choice" data-scan="new">${ico('ticket')}<span><b>A new ticket or booking</b><span>Read the details and the QR code, then you check them</span></span></button>
    <button class="choice" data-scan="qr">${ico('qr')}<span><b>QR code for something already added</b><span>Attach it to an entry</span></span></button>
    <button class="choice" data-scan="photo">${ico('image')}<span><b>Photo for something already added</b><span>Keep the picture with an entry</span></span></button>
    <button class="choice" data-scan="note">${ico('doc')}<span><b>Just keep it as a note</b><span>Receipts, documents, signs</span></span></button></div>`);
}
function pickEntry(mode) {
  const list = items.filter(x => ['flight', 'stay', 'plan', 'note', 'place'].includes(x.cat));
  openSheet('Which entry?', `<div class="list">${list.map(x => `<button class="li" data-pick="${esc(x.id)}" data-mode="${mode}"><span class="tone">${ico(CATS[x.cat].icon, 's')}</span><span><b>${esc(x.no || x.name)}</b><span>${esc(CATS[x.cat].one)}${x.qr ? ' · has QR' : ''}</span></span>${ico('chev', 's')}</button>`).join('')}</div>`);
}
async function attach(mode, id) {
  const x = clone(items.find(i => i.id === id)); if (!x || !pending) return;
  openSheet('Saving', '<div class="row"><div class="spin"></div><span>Working…</span></div>');
  if (mode === 'qr') {
    const qr = await decodeQR(pending.blob);
    if (!qr) return openSheet('No QR code found', `<p>Waypoko couldn’t find a QR code in that photo. Try again closer and flatter, or keep the photo instead.</p><div class="btns"><button class="btn fill" data-pick="${esc(id)}" data-mode="photo">Keep as photo</button><button class="btn" data-add>Take another</button></div>`);
    x.qr = qr;
  }
  if (mode === 'photo' || store.get('keepPhoto', true)) { const ph = await uploadPhoto(pending.blob, pending.file); if (ph) x.photos = [...(x.photos || []), ph]; }
  await saveItem(x, true); toast(mode === 'qr' ? 'QR code added' : 'Photo added'); pending = null; openDetail(id);
}
async function scanNew() {
  openSheet(pending.blob ? 'Reading your photo' : 'Reading the text', `${pending.url ? `<img class="preview" src="${pending.url}" alt="">` : ''}<div class="row" style="margin-top:14px"><div class="spin"></div><span>${pending.blob ? 'Looking for a QR code and the booking details…' : 'Looking for the booking details…'}</span></div>`);
  const p0 = pending, text = p0.text != null ? p0.text : await docText(p0.file, p0.blob);
  const [qr, ext] = await Promise.all([p0.blob ? decodeQR(p0.blob).catch(() => '') : '', extractInfo(p0.blob, text)]);
  if (pending !== p0) return;
  pending.qr = qr; const all = mergeFound(ext, quickParse(text)), e = all.err && !all.title && !all.codes.length ? {} : all; const f = e.flight || {};
  const tg = p0.target && items.find(i => i.id === p0.target);
  const cat = ['flight', 'stay', 'plan', 'place', 'note'].includes(e.category) ? e.category : 'plan';
  const row = (k, label, v, type = 'text') => `<div class="keep"><input type="checkbox" name="keep-${k}"${v ? ' checked' : ''} aria-label="Keep ${esc(label)}"><label>${esc(label)}${type === 'textarea' ? `<textarea name="${k}">${esc(v || '')}</textarea>` : `<input type="${type}" name="${k}" value="${esc(v || '')}">`}</label></div>`;
  const codes = (Array.isArray(e.codes) ? e.codes : []).filter(c => c && c.code);
  openSheet('Check what Waypoko found', `<form class="fm" id="scanform">
    ${ext && ext.err ? `<div class="warnbox">${ico('alert', 's')}<span>${esc(ext.err)}${e.title || (e.codes || []).length ? ' Waypoko filled in what it could spot.' : ''} Fill in what you need.</span></div>` : '<p class="small muted" style="margin:0">Untick anything wrong, fix any text, then save.</p>'}
    <label>Save as<select name="cat">${['plan', 'flight', 'stay', 'place', 'note'].map(c => `<option value="${c}"${c === cat ? ' selected' : ''}>${esc(CATS[c].one[0].toUpperCase() + CATS[c].one.slice(1))}</option>`).join('')}</select></label>
    ${row('title', 'Name', e.title)}
    <div class="two">${row('date', 'Date', e.date, 'date')}${row('time', 'Time', e.time, 'time')}</div>
    <div class="two">${row('endDate', 'End date', e.endDate, 'date')}${row('endTime', 'End time', e.endTime, 'time')}</div>
    ${row('place', 'Place', e.place)}${row('address', 'Address', e.address)}
    ${row('price', `Price${e.currency ? ' (' + e.currency + ')' : ''}`, e.price != null ? String(e.price) : '', 'number')}
    <fieldset data-fl><legend>Flight</legend><div class="two">${row('no', 'Flight number', f.no)}${row('from', 'From', f.from)}</div><div class="two">${row('to', 'To', f.to)}${row('dep', 'Departs (local)', f.dep, 'datetime-local')}</div>${row('arr', 'Arrives (local)', f.arr, 'datetime-local')}</fieldset>
    ${codes.map((c, i) => `<div class="keep"><input type="checkbox" name="keep-code${i}" checked aria-label="Keep code"><label>Code<div class="coderow" style="grid-template-columns:minmax(0,1fr) minmax(0,1.4fr)"><input name="cl${i}" value="${esc(c.label || '')}"><input name="cc${i}" value="${esc(c.code)}"></div></label></div>`).join('')}
    <input type="hidden" name="ncodes" value="${codes.length}">
    ${qr ? `<div class="keep"><input type="checkbox" name="keep-qr" checked aria-label="Keep QR"><label>QR code found<span class="small muted" style="font-weight:500;word-break:break-all">${esc(qr.length > 90 ? qr.slice(0, 90) + '…' : qr)}</span></label></div>` : p0.blob ? '<p class="small muted" style="margin:0">No QR code found in this photo.</p>' : ''}
    ${row('tel', 'Phone', e.tel, 'tel')}
    ${row('notes', 'Notes', e.notes, 'textarea')}
    ${p0.blob ? `<div class="keep"><input type="checkbox" name="keep-photo" checked aria-label="Keep photo"><label>Keep the photo with it<img class="preview" src="${pending.url}" alt="" style="max-height:140px"></label></div>` : ''}
    <div class="btns">${tg ? `<button class="btn fill" type="submit">${ico('check', 's')}Add to “${esc(tg.no || tg.name)}”</button>` : `<button class="btn fill" type="submit">${ico('check', 's')}Save as new</button><button class="btn" type="button" data-scanmerge>${ico('edit', 's')}Add to an entry already there</button>`}<button class="btn plain" type="button" data-close>Cancel</button></div></form>`);
  const sync = () => { const fl = $('#scanform [data-fl]'); if (fl) fl.hidden = $('#scanform [name=cat]').value !== 'flight'; };
  $('#scanform [name=cat]').addEventListener('change', sync); sync();
}
async function saveScan(form) {
  if (pending && pending.target) return scanToMerge();
  const it = scanItem(form), fd = new FormData(form);
  openSheet('Saving', '<div class="row"><div class="spin"></div><span>Saving…</span></div>');
  if (fd.get('keep-photo') && pending.blob) { const ph = await uploadPhoto(pending.blob, pending.file); if (ph) it.photos = [ph]; }
  await saveItem(it, true); toast('Added to your trip'); pending = null; openDetail(it.id);
}
function scanToMerge() {
  const f = $('#scanform'); if (!f || !pending) return;
  incoming = { it: scanItem(f), photo: new FormData(f).get('keep-photo') && pending.blob };
  if (pending.target) mergeSheet(pending.target); else pickMerge();
}
function scanItem(form) {
  const fd = new FormData(form), k = n => fd.get('keep-' + n) ? String(fd.get(n) || '').trim() : '';
  const cat = fd.get('cat'), it = { id: uid(), cat };
  const codes = []; for (let i = 0; i < +fd.get('ncodes'); i++) if (fd.get('keep-code' + i) && String(fd.get('cc' + i)).trim()) codes.push({ l: String(fd.get('cl' + i) || '').trim(), c: String(fd.get('cc' + i)).trim() });
  if (codes.length) it.codes = codes;
  if (fd.get('keep-qr') && pending.qr) it.qr = pending.qr;
  const title = k('title'), date = k('date'), time = k('time'), place = k('place'), addr = k('address'), notes = k('notes'), pr = k('price');
  if (cat === 'flight') { Object.assign(it, { no: k('no').toUpperCase(), from: k('from').toUpperCase(), to: k('to').toUpperCase() }); const d = k('dep'), a = k('arr'); if (d) it.dep = wallToIso(d, AP(it.from).tz); if (a) it.arr = wallToIso(a, AP(it.to).tz); if (notes) it.note = notes; }
  else if (cat === 'stay') { Object.assign(it, { name: title || place || 'Stay', addr: addr || place }); if (date) it.in = wallToIso(date + 'T' + (time || '15:00'), trip.tz); const ed = k('endDate'); if (ed) it.out = wallToIso(ed + 'T' + (k('endTime') || '11:00'), trip.tz); if (!time) it.datesOnly = true; if (notes) it.note = notes; }
  else if (cat === 'plan') { Object.assign(it, { name: title || place || 'Ticket' }); if (date) it.date = date; if (time) it.time = time; if (place || addr) it.place = place || addr; if (pr) it.price = +pr; if (notes) it.note = notes; }
  else if (cat === 'place') { Object.assign(it, { name: title || place || 'Place', area: place && place !== title ? place : '' }); if (notes) it.why = notes; if (pr) it.price = +pr; }
  else { Object.assign(it, { name: title || 'Note', text: [notes, place, addr].filter(Boolean).join('\n') }); }
  const tel = k('tel'); if (tel) { const nk = cat === 'place' ? 'why' : cat === 'note' ? 'text' : 'note'; if (cat === 'stay') it.tel = tel; else it[nk] = [it[nk], 'Phone: ' + tel].filter(Boolean).join('\n'); }
  if (addr && cat === 'stay') it.addr = addr; if (addr && cat === 'place') it.addr = addr;
  Object.keys(it).forEach(x => (it[x] === '' || it[x] == null) && delete it[x]);
  return it;
}

// ============ ADDRESS LOOKUP (Claude + optional web search connector) ============
const SEARCH = 'Parallel Search';
async function searchTools() {
  if (!mcp) return [];
  try {
    const desc = await mcp.describeTool(SEARCH, 'web_search');
    return [{ name: 'web_search', description: 'Search the public web. Use it to find and confirm the official address of the place.', inputSchema: desc.inputSchema,
      execute: async input => { const r = await mcp.callTool(SEARCH, 'web_search', input); const out = r.payload ?? (r.content || []).map(c => c.text || '').join('\n'); return JSON.stringify(out).slice(0, 12000); } }];
  } catch { return []; }
}
async function findAddress(id) {
  const x = items.find(i => i.id === id); if (!x) return;
  openSheet('Finding the address', `<div class="row"><div class="spin"></div><span>Looking up “${esc(x.name || x.no)}”…</span></div>`);
  try { sample = sample || (window.claude && await window.claude.use('sample')); } catch { sample = null; }
  if (!sample) return findAddressOSM(x);
  const tools = await searchTools(), web = tools.length > 0;
  const prompt = `Find the street address of a place a traveller is visiting on a trip to ${trip.name} (based in ${trip.place}).
Place: "${x.name}"${x.place ? `, noted as "${x.place}"` : ''}${x.area ? `, area "${x.area}"` : ''}${x.date ? `, visiting ${x.date}` : ''}.
${web ? 'Use web_search to confirm the address from the official website or another reliable source. One or two searches are enough.' : 'Answer from your own knowledge only.'}
Return only JSON: {"found":true|false,"name":"official English name","local":"name in the local script or null","addr":"street address in English","addrLocal":"address in the local script exactly as written locally, or null","near":"nearest station, exit and walking time, or null","source":"https URL you confirmed it on, or null","confidence":"high"|"medium"|"low"}
If you are not sure which place is meant, or don't know the address, return {"found":false}. Never make up an address.`;
  let v;
  try { v = sample.json ? await sample.json(prompt, { tools, modelTier: 'default' }) : JSON.parse((await sample(prompt, { tools })).text); }
  catch (e) { return openSheet('Couldn’t look it up', `<p>${esc(e && e.code === 'not_granted' ? 'Claude needs your permission to look things up for this page.' : e && e.code === 'rate_limited' ? 'Too many lookups just now. Try again in a minute.' : 'The lookup didn’t finish this time.')}</p><div class="btns"><button class="btn" data-findaddr="${esc(id)}">Try again</button></div>`); }
  if (!v || !v.found || !v.addr) return openSheet('No address found', `<p>Claude couldn’t pin down an address for “${esc(x.name)}”. Add the area or city to the name, or search it in Maps.</p><div class="btns"><a class="btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.name + ' ' + trip.place)}" target="_blank" rel="noopener">${ico('pin', 's')}Search in Maps</a><button class="btn" data-edit="${esc(id)}">Edit entry</button></div>`);
  addrSheet(id, v, 'claude');
}
function addrSheet(id, v, how) {
  const src = typeof v.source === 'string' && v.source.startsWith('https://') ? v.source : '';
  const ln = (() => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(String(trip.lang || 'ja').split('-')[0]); } catch { return 'the local language'; } })();
  const row = (k, label, val) => val ? `<div class="keep"><input type="checkbox" name="keep-${k}" checked aria-label="Keep ${esc(label)}"><label>${esc(label)}<input type="text" name="${k}" value="${esc(val)}"></label></div>` : '';
  openSheet('Is this the right place?', `<form class="fm" id="addrform" data-id="${esc(id)}">
    <div class="row wrap" style="gap:6px">${how === 'osm' ? `<span class="chip warn">From OpenStreetMap · ${esc(v.match || 'best match')}</span>` : `<span class="chip ${v.confidence === 'high' && src ? 'ok' : 'warn'}">${src ? 'Checked online' : 'From Claude’s knowledge'} · ${esc(v.confidence || 'medium')} confidence</span>`}</div>
    ${how === 'osm' ? '<p class="small muted" style="margin:0">The closest match in OpenStreetMap. Check it’s the right place before you rely on it.</p>' : src ? '' : '<p class="small muted" style="margin:0">Not checked against a website. Compare with Maps before you rely on it.</p>'}
    ${row('local', `Name in ${ln}`, v.local)}${row('addr', 'Address', v.addr)}${row('addrLocal', `Address in ${ln} (for drivers)`, v.addrLocal)}${row('near', 'Nearest station', v.near)}
    <div class="btns">${src ? `<a class="btn plain" href="${esc(src)}" target="_blank" rel="noopener">${ico('ext', 's')}${how === 'osm' ? 'On the map' : 'Source'}</a>` : ''}<a class="btn plain" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.addr)}" target="_blank" rel="noopener">${ico('pin', 's')}Check in Maps</a></div>
    ${Number.isFinite(v.lat) ? `<input type="hidden" name="lat" value="${v.lat}"><input type="hidden" name="lng" value="${v.lng}"><input type="hidden" name="osm" value="${esc(v.osm || '')}">` : ''}
    <div class="btns"><button class="btn fill" type="submit">${ico('check', 's')}Use this</button><button class="btn" type="button" data-close>Not right</button></div>
    ${how === 'osm' ? '<p class="fine">Address data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>.</p>' : ''}</form>`);
}

// Free lookup for the web version: OpenStreetMap Nominatim (max 1 request a second, attribution required)
let osmAt = 0;
async function osm(path, params) {
  const wait = osmAt + 1100 - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait)); osmAt = Date.now();
  const r = await fetch(`https://nominatim.openstreetmap.org/${path}?${new URLSearchParams({ format: 'jsonv2', ...params })}`, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('osm ' + r.status); return r.json();
}
const CJK = /^(ja|zh|ko)/;
function osmAddr(h, lang) {
  let parts = String(h.display_name || '').split(', ').filter(Boolean);
  if (parts.length > 1 && h.name && parts[0] === h.name) parts.shift();
  if (h.address && h.address.country && parts[parts.length - 1] === h.address.country) parts.pop();
  if (!CJK.test(lang)) return parts.join(', ');
  parts = parts.filter(p => !/^\d{3}-?\d{4}$/.test(p)).reverse();
  return parts.reduce((s, p, i) => s + (i && /^[\d-]+$/.test(p) && /\d$/.test(parts[i - 1]) ? '-' : '') + p, '');
}
async function findAddressOSM(x) {
  const id = x.id, lang = String(trip.lang || 'en').split('-')[0], maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.name + ' ' + trip.place)}`;
  const qs = [...new Set([[x.name, x.area, trip.place].filter(Boolean).join(', '), [x.name, trip.place].join(', '), x.name])];
  let h = null;
  try {
    // Photon first (no strict rate limit), then shorter names; Nominatim for the full address of what it found
    const near = tripCentre();
    for (const q of [...new Set([...qs, ...shorter(x.name || '').slice(1).map(n => [n, trip.place].filter(Boolean).join(', '))])]) {
      const p = await photon1(q, near).catch(() => null);
      if (p && p.osm_type && (!near || distM(near, { lat: p.lat, lng: p.lon }) < 1e6)) { const r = await osm('lookup', { osm_ids: p.osm_type[0].toUpperCase() + p.osm_id, addressdetails: 1, 'accept-language': 'en' }).catch(() => null); h = r && r[0] ? r[0] : { ...p, display_name: p.name }; break; }
    }
    if (!h) for (const q of qs) { const r = await osm('search', { q, limit: 1, addressdetails: 1, 'accept-language': 'en' }); if (r && r[0]) { h = r[0]; break; } }
  } catch { return openSheet('Couldn’t look it up', `<p>OpenStreetMap didn’t answer. Check your connection and try again, or search it in Maps.</p><div class="btns"><button class="btn" data-findaddr="${esc(id)}">Try again</button><a class="btn" href="${maps}" target="_blank" rel="noopener">${ico('pin', 's')}Search in Maps</a></div>`); }
  if (!h) return openSheet('No address found', `<p>OpenStreetMap has no match for “${esc(x.name)}”. Try the official name, add the area, or search it in Maps.</p><div class="btns"><a class="btn" href="${maps}" target="_blank" rel="noopener">${ico('pin', 's')}Search in Maps</a><button class="btn" data-edit="${esc(id)}">Edit entry</button></div>`);
  const v = { found: true, lat: +h.lat, lng: +h.lon, osm: h.osm_type ? h.osm_type[0].toUpperCase() + h.osm_id : '', addr: osmAddr(h, 'en'), source: `https://www.openstreetmap.org/${h.osm_type}/${h.osm_id}`, match: h.name && x.name && h.name.toLowerCase() === String(x.name).toLowerCase() ? 'name matches' : `matched “${h.name || h.display_name.split(',')[0]}”` };
  if (lang !== 'en' && h.osm_type) {
    try { const r = await osm('lookup', { osm_ids: h.osm_type[0].toUpperCase() + h.osm_id, addressdetails: 1, 'accept-language': lang }); if (r && r[0]) { if (r[0].name && r[0].name !== h.name) v.local = r[0].name; const al = osmAddr(r[0], lang); if (al && al !== v.addr) v.addrLocal = al; } } catch {}
  }
  addrSheet(id, v, 'osm');
}
async function saveAddress(f) {
  const fd = new FormData(f), x = clone(items.find(i => i.id === f.dataset.id) || {}); if (!x.id) return;
  const k = n => fd.get('keep-' + n) ? String(fd.get(n) || '').trim() : '';
  const addr = k('addr'), local = k('local'), al = k('addrLocal'), near = k('near');
  if (addr) { if (x.cat === 'plan') x.place = addr; else x.addr = addr; }
  if (local) x.local = local; if (al) x.addrLocal = al; if (near) x.near = near;
  const lat = parseFloat(fd.get('lat')), lng = parseFloat(fd.get('lng')); if (Number.isFinite(lat) && Number.isFinite(lng)) { x.lat = lat; x.lng = lng; if (fd.get('osm')) x.osm = String(fd.get('osm')); }
  closeSheet(); await saveItem(x); if (x.cal && mcp) calAction('up', x.id); openDetail(x.id);
}

// Inside Claude (an iframe) the page can't reach other services the same way
const framed = (() => { try { return self !== top; } catch { return true; } })();

// ============ THEME ============
const viewerTheme = document.documentElement.dataset.theme || '';
document.documentElement.dataset.icon = store.get('appIcon', 'navy');
function applyTheme() {
  const t = store.get('theme', 'auto');
  if (t === 'auto') viewerTheme ? document.documentElement.dataset.theme = viewerTheme : document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = t;
  const m = $('#bigmap'); if (m) m.classList.toggle('dk', isDark()); glassDraw();
}
const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

// ============ MAP ============
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
// ============ FLOOR PLAN PAN/ZOOM ============
function markPlan(svg) {
  if (!svg) return; const done = new Set(checks[GUIDE.id] || []);
  svg.querySelectorAll('.z[data-s]').forEach(r => {
    const i = +r.dataset.s, x = +r.getAttribute('x') + 18, y = +r.getAttribute('y') + 20;
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.innerHTML = `<circle class="bd${done.has(i) ? ' done' : ''}" cx="${x}" cy="${y}" r="11"/><text class="bdt" x="${x}" y="${y + 4}" text-anchor="middle">${i + 1}</text>`;
    r.after(g);
  });
}
function panzoom(svg) {
  if (!svg) return null;
  const b = svg.viewBox.baseVal, bs = [b.x, b.y, b.width, b.height]; let v = [...bs];
  const pts = new Map(); let pinch = 0;
  const apply = () => svg.setAttribute('viewBox', v.map(n => n.toFixed(2)).join(' '));
  const toSvg = (x, y) => { const m = svg.getScreenCTM(); return m ? new DOMPoint(x, y).matrixTransform(m.inverse()) : { x, y }; };
  const clamp = () => { v[0] = Math.min(Math.max(v[0], bs[0]), bs[0] + bs[2] - v[2]); v[1] = Math.min(Math.max(v[1], bs[1]), bs[1] + bs[3] - v[3]); };
  const zoom = (f, cx = v[0] + v[2] / 2, cy = v[1] + v[3] / 2) => { const w = Math.min(Math.max(v[2] / f, bs[2] / 4), bs[2]), k = w / v[2]; v = [cx - (cx - v[0]) * k, cy - (cy - v[1]) * k, w, v[3] * k]; clamp(); apply(); };
  svg.addEventListener('pointerdown', e => { svg.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { const [a, c] = [...pts.values()]; pinch = Math.hypot(a.x - c.x, a.y - c.y); } });
  svg.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; const prev = pts.get(e.pointerId);
    if (pts.size === 1) { const p0 = toSvg(prev.x, prev.y), p1 = toSvg(e.clientX, e.clientY); v[0] -= p1.x - p0.x; v[1] -= p1.y - p0.y; clamp(); apply(); }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) { const [a, c] = [...pts.values()], d = Math.hypot(a.x - c.x, a.y - c.y), m = toSvg((a.x + c.x) / 2, (a.y + c.y) / 2); zoom(d / pinch, m.x, m.y); pinch = d; }
  });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  svg.addEventListener('wheel', e => { e.preventDefault(); const p = toSvg(e.clientX, e.clientY); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y); }, { passive: false });
  return { zoom, reset() { v = [...bs]; apply(); } };
}

// ============ RENDER / ROUTING ============
const TITLES = { map: 'Today', plan: 'Itinerary', discover: 'Discover', narita: 'Narita arrival', local: 'Local', money: 'Money', settings: 'Settings' };
let dirty = false;
function editing() { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && $('#main').contains(a); }
function safeRender() { if (editing() || $('#sheet').open && $('#sheet form')) { dirty = true; return; } render(true); }
// ============ SIDE-SCROLLING ROWS ============
// Rows of tabs and chips that don't fit get arrow buttons; each tap brings the next hidden item fully into view.
const HSCROLL = '.chips,.qrow';
// Measure all rows first, then change them all, so the browser works out the layout once instead of once per row
function hsUpdate(...rows) {
  rows.map(sc => { const w = sc.parentElement; return w && w.classList.contains('hscroll') && [w, sc.scrollWidth - sc.clientWidth, Math.abs(sc.scrollLeft), sc.offsetLeft + 'px', sc.offsetWidth + 'px', sc.offsetTop + sc.offsetHeight / 2 + 'px']; })
    .forEach(r => r && hsPut(...r));
}
function hsPut(w, max, x, l, wd, c) {
  w.classList.toggle('hs-l', x > 2); w.classList.toggle('hs-r', x < max - 2);
  const k = l + wd + c; if (w.hsKey === k) return; w.hsKey = k; // scrolling the row only changes the arrows
  w.style.setProperty('--hl', l); w.style.setProperty('--hw', wd); w.style.setProperty('--hc', c);
}
const hsRO = 'ResizeObserver' in window ? new ResizeObserver(es => hsUpdate(...es.map(e => e.target))) : null;
function hsEnhance() {
  const rows = [...document.querySelectorAll(HSCROLL)].filter(sc => !sc.hsSeen && !sc.parentElement.classList.contains('hscroll')).filter(sc => { sc.hsSeen = true; return getComputedStyle(sc).flexWrap !== 'wrap'; });
  for (const sc of rows) {
    const w = document.createElement('div'); w.className = 'hscroll'; sc.before(w); w.append(sc);
    w.insertAdjacentHTML('beforeend', `<button class="hsb l" data-hs="-1" aria-label="Scroll back" tabindex="-1">${ico('chev', 's')}</button><button class="hsb r" data-hs="1" aria-label="Scroll on" tabindex="-1">${ico('chev', 's')}</button>`);
    sc.addEventListener('scroll', () => hsUpdate(sc), { passive: true });
    if (hsRO) hsRO.observe(sc); // calls hsUpdate straight away
  }
}
function hsStep(btn) {
  const sc = btn.parentElement.firstElementChild, dir = +btn.dataset.hs, r = sc.getBoundingClientRect(), pad = 46;
  const kids = [...sc.children].filter(k => k.offsetWidth);
  const k = dir > 0 ? kids.find(k => k.getBoundingClientRect().right > r.right - pad + 1) : kids.reverse().find(k => k.getBoundingClientRect().left < r.left + pad - 1);
  if (!k) return;
  const kr = k.getBoundingClientRect();
  sc.scrollBy({ left: dir > 0 ? kr.right - (r.right - pad) : kr.left - (r.left + pad), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
let hsQ = 0;
new MutationObserver(() => { if (!hsQ) hsQ = requestAnimationFrame(() => { hsQ = 0; hsEnhance(); }); }).observe(document.body, { childList: true, subtree: true });

// Nothing on this device yet (no trip planned or loaded): show only the welcome screen.
const blank = () => !db && !items.length && !store.get('trip', null) && !Object.keys(lib()).length;
const welcomeHTML = () => `<section class="welcome"><img src="icons/icon-192.png" alt="" width="88" height="88"><h1>Waypoko</h1>
  <p class="sub">Your trip in one place: stays, flights, plans and places on a map, with local phrases and help.</p>
  ${NATIVE ? (gOn() ? `<p class="small muted">${ico('cloud', 's')} Signed in to Google. No trips saved there yet.</p>` : `<div class="btns col"><button class="btn fill" data-gconnect>${ico('cloud', 's')}Continue with Google</button></div><p class="fine">Brings back trips you’ve saved to Google, and keeps this phone in step with your other devices.</p>`) : ''}
  <div class="btns col"><button class="btn${NATIVE && !gOn() ? '' : ' fill'}" data-plantrip>${ico('plus', 's')}Plan a new trip</button>${fileBtn('Import a trip')}</div>
  <p class="fine">Without Google, everything stays on this phone. To move a trip from another phone, save a backup there and import it here.</p>
  <p class="fine"><a href="privacy.html">Privacy policy</a> · <a href="terms.html">Terms of use</a></p></section>`;
function render(keepScroll) { return modelHold(draw); }
function draw() {
  popClose(); fxRefresh(); wxRefresh(); widgetSync();
  const isBlank = blank(); document.documentElement.classList.toggle('blank', isBlank);
  if (isBlank) {
    if (bigMap) { bigMap.remove(); bigMap = null; mLayer = userLayer = null; }
    document.documentElement.classList.remove('mapmode'); $('#fab').hidden = true;
    if (!$('#main .welcome')) $('#main').innerHTML = welcomeHTML(); dirty = false; return;
  }
  const M = model();
  const head = () => { headFlag(); headClock(); navCur(); };
  // Every page shows in the map's drawer: the map is made once and stays; only the drawer's content changes
  document.documentElement.classList.add('mapmode');
  const fresh = !$('#mpanel');
  if (fresh) { snapM = null; if (bigMap) { bigMap.remove(); bigMap = null; mLayer = userLayer = null; } $('#main').innerHTML = V.map(M); }
  document.querySelectorAll('nav.bar a').forEach(a => a.dataset.v === (view === 'narita' ? 'discover' : view) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('#gear').toggleAttribute('aria-current', view === 'settings');
  head();
  $('#fab').hidden = view !== 'plan';
  if (fresh) initBigMap(); else { mapRefresh(); renderPanel(); glassDraw(); if (mOpen) mShow(); }
  dirty = false;
}
// The Money tab's icon is the trip currency's symbol (¥ keeps its drawn icon)
function navCur() {
  const el = $('#navcur'); if (!el) return; const c = trip.cur || '', sym = (trip.curSym || curSym(c) || c).trim();
  if (el.dataset.c === c + sym) return; el.dataset.c = c + sym;
  el.innerHTML = /^(JPY|CNY)$/.test(c) || sym === '¥' ? '<svg class="ic"><use href="#i-yen"/></svg>'
    : `<svg class="ic" viewBox="0 0 24 24"><text x="12" y="${sym.length > 1 ? 16.5 : 18}" text-anchor="middle" fill="currentColor" stroke="none" font-size="${sym.length > 2 ? 9 : sym.length > 1 ? 12 : 19}" font-weight="600" font-family="system-ui,sans-serif">${esc(sym)}</text></svg>`;
}
function route() {
  if (/^#join=/.test(location.hash)) return shFromHash();
  bars(false); if ($('#photo').open) $('#photo').close(); closeSheet(); if ($('#mapdlg').open) $('#mapdlg').close(); if ($('#ai').open) $('#ai').close();
  let v = location.hash.slice(1); const was = view; if (v === 'guide') { v = 'narita'; history.replaceState(history.state, '', '#narita'); }
  view = TITLES[v] ? v : 'map'; if (v === 'today' || !TITLES[v]) history.replaceState(history.state, '', '#map');
  // Pages open the drawer; going back to the map brings it back open or closed, as it was there
  if (was !== view && $('#mpanel') && !blank()) {
    if (view !== 'map' && was === 'map') mapSnap = mSnap;
    // worked out as the drawer comes back up: a place opened from a page is set just after this
    const snap = () => view !== 'map' ? 'open' : mapSnap;
    return pageSwap(snap, render);
  }
  if (view !== 'map' && mSnap === 'closed') setSnap('open');
  render();
}
// ---- the back button: each open dialog and an open place is a history entry, so Back closes them one at a time
let skipPop = 0;
for (const sel of ['#sheet', '#ai', '#mapdlg', '#photo']) {
  const d = $(sel), show = d.showModal.bind(d);
  d.showModal = () => { show(); if (d.wpCheck) d.wpCheck(); history.pushState({ wp: 'dlg' }, '', location.hash); };
  d.addEventListener('close', () => { if (d.wpPop) { d.wpPop = false; return; } if (history.state && history.state.wp === 'dlg') { skipPop++; history.back(); } });
}
function placeState(on) {
  const st = history.state && history.state.wp;
  if (on) { if (st === 'place') history.replaceState({ wp: 'place' }, '', '#map'); else history.pushState({ wp: 'place' }, '', '#map'); }
  else if (st === 'place') { skipPop++; history.back(); }
}
addEventListener('popstate', e => {
  if (skipPop) { skipPop--; return; }
  const open = ['#photo', '#sheet', '#ai', '#mapdlg'].map(x => $(x)).find(d => d.open);
  if (open) { open.wpPop = true; open.close(); return; }
  const st = e.state && e.state.wp;
  if (st === 'dlg') { skipPop++; history.back(); return; } // a dialog that was closed some other way
  if (mSel && st !== 'place' && view === 'map') { mSel = null; closePlace(true); }
});

addEventListener('hashchange', route);
// The tab you're on, tapped while the drawer is closed, opens it again
$('nav.bar').addEventListener('click', e => { const a = e.target.closest('a'); if (a && a.getAttribute('aria-current') && !desk() && mSnap === 'closed' && $('#mpanel')) setSnap('open'); });
// Hide header + footer while scrolling down, reveal on scroll up (with a little hysteresis)
let lastY = scrollY, travel = 0;
const bars = hide => { const c = document.documentElement.classList; if (c.contains('barsoff') !== !!hide) c.toggle('barsoff', !!hide); };
addEventListener('scroll', () => {
  const y = scrollY, dy = y - lastY; lastY = y;
  $('#top').classList.toggle('on', y > 8);
  if (document.documentElement.classList.contains('lock')) return;
  if (y < 60) { travel = 0; return bars(false); }
  travel = Math.sign(dy) === Math.sign(travel) ? travel + dy : dy;
  if (travel > 24) bars(true); else if (travel < -18) bars(false);
}, { passive: true });
document.addEventListener('focusin', e => { if (e.target.matches?.('input,textarea,select')) return; bars(false); });
document.addEventListener('focusout', () => setTimeout(() => { if (dirty && !editing() && !($('#sheet').open && $('#sheet form'))) render(true); }, 50));
$('#sheet').addEventListener('close', () => { if (dirty) render(true); });
setInterval(() => { if (document.hidden || dragging()) return; modelHold(() => { headClock(); wxRefresh(); }); if (['map', 'plan'].includes(view)) safeRender(); }, 60000);

// ============ EVENTS ============
function speak(text) {
  if (NATIVE) return nSpeak(text);
  if (!('speechSynthesis' in window)) return toast('Speech isn’t available in this browser');
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = trip.lang || 'ja-JP'; u.rate = .9; const vv = speechSynthesis.getVoices().find(x => (x.lang || '').toLowerCase().startsWith((trip.lang || 'ja').slice(0, 2))); if (vv) u.voice = vv; speechSynthesis.speak(u); } catch { toast('Couldn’t play audio on this device'); }
}
const phraseText = s => s.toks.filter(t => !t.slot).map(t => t.kana).join('');
const ACT = '[data-alarm],[data-alarmtone],[data-toneplay],[data-tonepick],[data-alarmdel],[data-taxishot],[data-taxi],[data-taxiend],[data-perm],[data-permopen],[data-brx],[data-trips],[data-pview],[data-pz],[data-pdl],[data-pshare],[data-cf],[data-cfpick],[data-wxplan],[data-pf],[data-gwide],[data-senseretry],[data-dcity],[data-dtab],[data-dpick],[data-dadd],[data-offsave],[data-offdel],[data-shshare],[data-shjoin],[data-shsend],[data-shnew],[data-shoff],[data-hs],[data-wx],[data-mhide],[data-gconnect],[data-gsync],[data-gdisc],[data-gdiscok],[data-copy],[data-say],[data-sayt],[data-sayalt],[data-tok],[data-step],[data-plan],[data-z],[data-filter],[data-close],[data-ltab],[data-sync],[data-driver],[data-resetsteps],[data-gtab],[data-area],[data-theme-set],[data-appicon],[data-price],[data-ptab],[data-scat],[data-add],[data-addto],[data-new],[data-edit],[data-del],[data-delok],[data-person],[data-delperson],[data-delpersonok],[data-done],[data-caladd],[data-calup],[data-caldel],[data-import],[data-scan],[data-pick],[data-foodcard],[data-go],[data-addcode],[data-rmcode],[data-pushall],[data-restore],[data-restoreok],[data-export],[data-importok],[data-mfilter],[data-mfit],[data-mclear],[data-mlocate],[data-mpick],[data-pfav],[data-padd],[data-pdriver],[data-proute],[data-pmode],[data-pitin],[data-proutex],[data-mapgo],[data-pclose],[data-pset],[data-pmove],[data-pfind],[data-mforx],[data-mapnrt],[data-opentrip],[data-deltrip],[data-deltripok],[data-tripsheet],[data-plantrip],[data-mstyle],[data-deck],[data-fcmode],[data-driverloc],[data-findaddr],[data-ai],[data-aiq],[data-aiadd],[data-aiskip],[data-orin],[data-orout],[data-aiclear],[data-aiattx],[data-fcans],[data-fcnext],[data-fcsay],[data-fcpick],[data-eshare],[data-epaste],[data-epastecb],[data-emerge],[data-emergeto],[data-scanmerge],[data-pmerge],[data-typesheet],[data-retype]';
document.addEventListener('click', async e => {
  const t = e.target.closest(ACT);
  if (!t) { const o = e.target.closest('[data-open]'); if (o) openDetail(o.dataset.open); return; }
  const d = t.dataset;
  if (d.hs != null) return hsStep(t);
  if (d.mhide != null) { menuHide(); return togglePanel(); }
  if (d.wx != null) { if (popAnchor === t) return popClose(); wxRefresh(); return popOpen(t, wxPopHTML()); }
  if (d.gconnect != null) return gConnect();
  if (d.gsync != null) return gSync(true);
  if (d.gwide != null) { store.set('g:wideNo', false); return gSync(true); }
  if (d.gdisc != null) return confirmBox('Disconnect Google? Syncing stops. Your trips stay on this device and in Google Drive, the Waypoko calendar and the task list.', 'Disconnect', 'data-gdiscok');
  if (d.gdiscok != null) return gDisconnect();
  if (d.go) { localTab = d.ltab || localTab; store.set('localTab', localTab); location.hash = d.go; if (view === d.go) render(); if (d.aiset != null) setTimeout(() => $('#ai-settings')?.scrollIntoView({ block: 'start' }), 80); return; }
  if (d.shshare != null) return shareSheet();
  if (d.shjoin != null) return joinSheet();
  if (d.shsend != null) return shSend();
  if (d.shnew != null) { trip.share = shNewCode(); saveTrip(); shStart(); shareSheet(); return toast('New code made. Send it to the people who should stay in.', 4000); }
  if (d.dcity != null) { dCity = d.dcity; if (dState[dCity] && dState[dCity].err) delete dState[dCity]; return render(true); }
  if (d.dtab) { dTab = d.dtab; store.set('dTab', dTab); return render(true); }
  if (d.dpick != null) return dPick(+d.dpick);
  if (d.dadd != null) return dAddCity();
  if (d.pf) return pfDo(d.pf);
  if (d.cf) return cfSheet(d.cf);
  if (d.brx != null) return;
  if (d.alarm || d.alarmtone != null || d.toneplay || d.tonepick || d.alarmdel) return alarmAct(d);
  if (d.taxishot != null || d.taxi != null || d.taxiend != null || d.perm || d.permopen) return taxiAct(d);
  if (d.trips != null) return openSheet('Your trips', tripsHTML().replace('<h2>Trips</h2>', ''));
  if (d.pview != null) return photoView(t.querySelector('img'));
  if (d.pz) return pv && pvStep(d.pz);
  if (d.pdl != null) return pv && pvDownload();
  if (d.pshare != null) return pv && pvShare();
  if (d.cfpick) return cfPick(d.cfid, d.cfpick);
  if (d.wxplan) return wxPlanSheet(d.wxplan);
  if (d.offsave != null) return offSave();
  if (d.offdel != null) return offDelete();
  if (d.shoff != null) { delete trip.share; saveTrip(); shStop(); closeSheet(); render(true); return toast('This phone no longer syncs the trip. Others keep their copy.', 4000); }
  if (d.copy != null) { try { await navigator.clipboard.writeText(d.copy); toast('Copied'); } catch { toast('Copy blocked. Press and hold the code to select it.'); } }
  else if (d.say != null) speak(phraseText(SPEAK[+d.say]));
  else if (d.sayalt != null) { const [i, j] = d.sayalt.split('.').map(Number); speak(SPEAK[i].alts[j].kana.split(' / ')[0]); }
  else if (d.sayt != null) { const [i, j] = d.sayt.split('.').map(Number); speak(SPEAK[i].toks[j].kana); }
  else if (d.tok != null) { const [i, j] = d.tok.split('.').map(Number); if (popAnchor === t) popClose(); else tokPop(t, i, j); }
  else if (d.scat) { speakCat = d.scat; speakQ = ''; store.set('speakCat', speakCat); render(true); }
  else if (d.step != null) { const s = new Set(checks[GUIDE.id] || []), i = +d.step; s.has(i) ? s.delete(i) : s.add(i); checks[GUIDE.id] = [...s].sort((a, b) => a - b); store.set('checks', checks); if (db) db.doc('checks/' + GUIDE.id).set({ done: checks[GUIDE.id], at: Date.now() }).catch(() => {}); render(true); }
  else if (d.resetsteps != null) { checks[GUIDE.id] = []; store.set('checks', checks); if (db) db.doc('checks/' + GUIDE.id).set({ done: [], at: Date.now() }).catch(() => {}); render(true); }
  else if (d.plan != null) { planIdx = +d.plan; render(true); }
  else if (d.z) {
    const api = t.closest('dialog') ? pzFull : pz;
    if (d.z === 'full') { $('#mapdlg-t').textContent = GUIDE.plans[planIdx].label; $('#mapdlg-b').innerHTML = `<div class="plan" style="margin:0;width:100%">${GUIDE.plans[planIdx].svg}<div class="zc glass"><button class="ib" data-z="in" aria-label="Zoom in">${ico('plus', 's')}</button><button class="ib" data-z="out" aria-label="Zoom out">${ico('minus', 's')}</button><button class="ib" data-z="reset" aria-label="Reset view">${ico('reset', 's')}</button></div></div>`; $('#mapdlg').showModal(); const s = $('#mapdlg-b svg'); markPlan(s); pzFull = panzoom(s); }
    else if (api) d.z === 'in' ? api.zoom(1.3) : d.z === 'out' ? api.zoom(1 / 1.3) : api.reset();
  }
  else if (d.filter) { planFilter = d.filter; store.set('filter', planFilter); render(true); }
  else if (d.ptab) { planTab = d.ptab; store.set('planTab', planTab); render(true); }
  else if (d.ltab) { localTab = d.ltab; store.set('localTab', localTab); render(true); }
  else if (d.gtab) { guideTab = d.gtab; store.set('guideTab', guideTab); render(); scrollTo(0, 0); }
  else if (d.themeSet) { store.set('theme', d.themeSet); applyTheme(); render(true); }
  else if (d.close != null) t.closest('dialog').close();
  else if (d.sync != null) syncNow();
  else if (d.driver != null) { const s = items.find(i => i.id === d.driver); if (s) driverSheet({ name: s.no || s.name, local: s.local, addr: addrOf(s), addrLocal: s.addrLocal, tel: s.tel, id: s.id }); }
  else if (d.driverloc != null) driverSheet({ name: d.drivername || '', addr: d.driverloc });
  else if (d.foodcard != null) openSheet('Food card', `<p class="small muted" style="margin-top:0">Show this to restaurant staff.</p><div class="stack">${foodCards()}</div>`);
  else if (d.add != null) addSheet();
  else if (d.addto) addSheet(d.addto);
  else if (d.new) { pending = null; openEditor(d.new, null, d.new === 'expense' ? { date: ymd(Date.now(), trip.tz), cur: trip.cur } : {}); }
  else if (d.edit) { const x = items.find(i => i.id === d.edit); if (x) openEditor(x.cat, x.id); }
  else if (d.del) { const x = items.find(i => i.id === d.del); confirmBox(`Delete “${x?.no || x?.name}”?${x?.cal ? ' It will also be removed from Google Calendar.' : ''}`, 'Delete', `data-delok="${esc(d.del)}"`); }
  else if (d.delok) { const x = items.find(i => i.id === d.delok); if (x && x.cal && mcp) { try { await mcp.callTool(CAL, 'delete_event', { eventId: x.cal }); mcp.invalidate(CAL, 'list_events').catch(() => {}); } catch { toast('Removed here. The calendar event may still exist.'); } } await deleteItem(d.delok); closeSheet(); toast('Deleted'); }
  else if (d.person) openPerson(d.person);
  else if (d.delperson) confirmBox('Remove this traveller and their details?', 'Remove', `data-delpersonok="${esc(d.delperson)}"`);
  else if (d.delpersonok) { await deletePerson(d.delpersonok); closeSheet(); }
  else if (d.done) { const x = clone(items.find(i => i.id === d.done)); if (x) { x.done = !x.done; await saveItem(x, true); if ($('#sheet').open) openDetail(x.id); } }
  else if (d.caladd) calAction('add', d.caladd);
  else if (d.calup) calAction('up', d.calup);
  else if (d.caldel) calAction('del', d.caldel);
  else if (d.import) importEvent(d.import);
  else if (d.scan) { if (!pending) return; if (d.scan === 'new' || d.scan === 'into') scanNew(); else if (d.scan === 'receipt') scanReceipt(); else if (d.scan === 'note') { pending.forNew = true; const ph = await uploadPhoto(pending.blob, pending.file); const it = { id: uid(), cat: 'note', name: 'Photo ' + labelYmd(ymd(Date.now(), trip.tz)) }; if (ph) it.photos = [ph]; await saveItem(it, true); openEditor('note', it.id); } else if (pending.target) attach(d.scan, pending.target); else pickEntry(d.scan); }
  else if (d.pick) attach(d.mode, d.pick);
  else if (d.addcode != null) t.previousElementSibling.insertAdjacentHTML('beforeend', codeRow({}));
  else if (d.rmcode != null) t.closest('.coderow').remove();
  else if (d.pushall != null) pushAll();
  else if (d.findaddr) findAddress(d.findaddr);
  else if (d.ai != null) openAI();
  else if (d.aiq) aiSend(d.aiq);
  else if (d.aiadd != null) aiApply(+d.aiadd);
  else if (d.aiskip != null) { AI.pending.splice(+d.aiskip, 1); aiRefresh(); }
  else if (d.orin != null) orSignIn();
  else if (d.orout != null) { AI.or.key = ''; store.set('ai:or:key', ''); toast('Signed out of OpenRouter. Revoke the key on openrouter.ai if you like.'); render(true); }
  else if (d.appicon != null) setAppIcon(d.appicon);
  else if (d.aiattx != null) { AI.att.splice(+d.aiattx, 1); aiAttRender(); }
  else if (d.senseretry != null) { SENSE.st = 'off'; senseLoad(); }
  else if (d.aiclear != null) { AI.msgs = []; AI.pending = []; saveMsgs(); toast('Chat cleared'); }
  else if (d.deck) { deck = d.deck; store.set('deck', deck); fcCur = null; fcLast = null; render(true); }
  else if (d.fcmode) { fcMode = d.fcmode; store.set('fcMode', fcMode); render(true); }
  else if (d.fcans != null) {
    if (fcAns != null) return; fcAns = +d.fcans; const ok = fcAns === fcCur, st = fcState(), c = DECKS[deck].cards[fcCur], cur = fcCur;
    st[c.k] = ok ? Math.min(5, (st[c.k] || 0) + 1) : -1; store.set('fc:' + deck, st);
    fcScore(ok); if (!ok) fcTone(false); setTimeout(() => speak(c.kana), ok ? 450 : 650); render(true);
    // keep the run going: a right answer moves on by itself
    clearTimeout(fcAuto); if (ok) fcAuto = setTimeout(() => { if (fcCur === cur && fcAns != null && $('.fc')) { fcLast = fcCur; fcNext(); render(true); } }, 1500);
  }
  else if (d.fcnext != null) { clearTimeout(fcAuto); fcLast = fcCur; fcNext(); render(true); }
  else if (d.fcsay != null) speak(DECKS[deck].cards[fcCur].kana);
  else if (d.fcpick) { fcCur = +d.fcpick; fcSetOpts(); fcMode = 'cards'; store.set('fcMode', fcMode); render(true); scrollTo(0, 0); }
  else if (entryAct(d)) {}
  else if (d.restore != null) confirmBox('Remove all entries and reset trip settings? Save a trip file first if you might want them back.', 'Clear', 'data-restoreok');
  else if (d.export != null) exportTrip();
  else if (d.mfilter) { setFilter(d.mfilter); menuHide(); }
  else if (d.mfit != null) { menuHide(); if (!fitTrip()) toast('Nothing in this trip is on the map yet'); else mMoved = true; }
  else if (d.pclose != null) closePlace();
  else if (d.pset != null) setLocation();
  else if (d.pmove != null) { const it = matchItem(mSel); if (it) { mFor = it.id; mSel = null; mapShow(); renderPanel(); mapRefresh(); toast('Search, or tap the map where it should be'); } }
  else if (d.pfind) findSpot(d.pfind);
  else if (d.mforx != null) { mFor = null; mSearch(''); const i = $('#mq'); if (i) i.value = ''; mOpen = false; mShow(); renderPanel(); }
  else if (d.mapnrt != null) mapFlyTo(GUIDE.map.nrtBounds);
  else if (d.mclear != null) { mSearch(''); mOpen = false; mShow(); const i = $('#mq'); if (i) { i.value = ''; i.focus(); } }
  else if (d.mlocate != null) locate(false);
  else if (d.mpick != null) { const pl = mList[+d.mpick]; if (pl) selectPlace(pl); }
  else if (d.pfav != null) toggleFav();
  else if (d.padd != null) addPlaceSheet();
  else if (d.pdriver != null) placeDriver();
  else if (d.proute != null) { if (mRoute && mRoute.to === mSel) { routeClear(); renderPanel(); } else if (mSel) routeTo(mSel); }
  else if (d.pmode) { if (mSel) routeTo(mSel, d.pmode); }
  else if (d.pitin != null) { routePick(+d.pitin); if (!desk()) setSnap('closed'); } // picked: show it on the map
  else if (d.proutex != null) { routeClear(); renderPanel(); }
  else if (d.mapgo) mapGo(d.mapgo);
  else if (d.tripsheet) tripSheet(d.tripsheet);
  else if (d.opentrip) openTrip(d.opentrip);
  else if (d.plantrip != null) planTripSheet();
  else if (d.mstyle != null) { setMapStyle(d.mstyle || nextMapStyle()); menuHide(); }
  else if (d.deltrip) confirmBox(`Remove “${(tripById(d.deltrip) || {}).name || 'this trip'}” from this device?`, 'Remove', `data-deltripok="${esc(d.deltrip)}"`);
  else if (d.deltripok) { tombAdd('trip:' + d.deltripok); const l = lib(); delete l[d.deltripok]; setLib(l); closeSheet(); render(true); toast('Trip removed'); }
  else if (d.importok != null) applyImport();
  else if (d.restoreok != null) { trip = { ...DEFAULT_TRIP }; const old = items.map(x => x.id); items = clone(DEFAULT_ITEMS); store.set('trip', trip); store.set('items', items); applyHue(); closeSheet(); if (db) { try { await db.doc(base()).set(strip(trip)); for (const id of old) if (!items.some(x => x.id === id)) await db.doc(`${base()}/items/${id}`).delete(); for (const it of items) await db.doc(`${base()}/items/${it.id}`).set(strip(it)); } catch (e) { toast(dbErr(e)); } } render(true); toast('Built-in trip restored'); }
});
document.addEventListener('focusin', e => { if (e.target.id === 'mq') { mOpen = true; mShow(); } });
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-open]')) { e.preventDefault(); openDetail(e.target.dataset.open); } });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.matches('[data-edtype]')) edRetype(t);
  if (t.matches('[data-senseon]')) senseToggle(t.checked);
  if (t.matches('[data-plkind]')) t.form.querySelectorAll('[data-plk]').forEach(x => x.hidden = x.dataset.plk !== t.value);
  if (t.matches('[data-gmfile]')) { const f = t.files && t.files[0]; if (f) gmImport(f); t.value = ''; }
  if (t.matches('[data-importfile]')) { const f = t.files && t.files[0]; if (f) readTripFile(f); t.value = ''; }
  if (t.matches('[data-gopt]')) { store.set('g:' + t.dataset.gopt + 'On', t.checked); if (t.dataset.gopt === 'merge' && t.checked) { store.set('g:wideNo', false); gSync(true); } else gSchedule(500); }
  if (t.matches('[data-aifile]')) { aiAttach([...(t.files || [])]); t.value = ''; }
  if (t.matches('[data-receipt]')) { const f = t.files && t.files[0]; if (f) receiptPhoto(f); t.value = ''; }
  if (t.matches('[data-photo]')) { const f = t.files && t.files[0]; if (f) handlePhoto(f, t.dataset.target); t.value = ''; }
  if (t.dataset.maprest != null) return pfRest(t.checked);
  if (t.dataset.heads != null) { store.set('heads', t.checked); if (!t.checked) brHide(true); return; }
  if (t.dataset.headsai != null) return store.set('headsAI', t.checked);
  if (t.dataset.glassmove != null) return store.set('glassMove', t.checked);
  if (t.name === 'aiprov') { AI.prov = t.value; store.set('ai:prov', t.value); if (t.value === 'openrouter' && AI.or.key && !AI.or.models.length) orModels(); render(true); }
  if (t.matches('[data-ormodel]')) { AI.or.model = t.value; store.set('ai:or:model', t.value); }
  if (t.matches('[data-byok]')) { AI.byok[t.dataset.byok] = t.value.trim(); store.set('ai:byok', AI.byok); if (t.dataset.byok === 'kind') render(true); }
  if (t.matches('[data-ratelive]')) { trip.rateManual = !t.checked; if (trip.rateManual) trip.rate = +fmtRate(rate()) || trip.rate; saveTrip(); render(true); if (!trip.rateManual) fxRefresh(true); return; }
  if (t.matches('[data-trip]')) { const k = t.dataset.trip; let v = t.value; if (k === 'rate') v = parseFloat(v.replace(',', '.')) || trip.rate; if (k === 'hue') v = +v; if (['cur', 'home'].includes(k)) v = v.toUpperCase(); trip[k] = v; saveTrip(); applyHue(); if (['cur', 'home'].includes(k)) fxRefresh(); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'mq') mSearch(t.value);
  if (t.matches('[data-dq]')) { dQ = t.value; const st = dState[dCity] || {}, l = dList(), el = $('.dlist'); if (el) el.innerHTML = l.slice(0, 80).map(x => dCard(x, (st.list || []).indexOf(x))).join(''); }
  if (t.id === 'speakq') { speakQ = t.value; $('#speaklist').innerHTML = speakList(); speakSense(); }
  if (t.id === 'amt') { store.set('amt', t.value); $('#amtout').textContent = conv(t.value); const tx = $('#amttax'); if (tx) tx.innerHTML = taxLines(t.value); }
  if (t.matches('[data-trip=hue]')) { trip.hue = +t.value; applyHue(); }
  const kp = t.closest('.keep'); if (kp && t.type !== 'checkbox') { const cb = kp.querySelector(':scope > input[type=checkbox]'); if (cb) cb.checked = !!t.value; }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target;
  if (f.id === 'edform') {
    const cat = f.dataset.cat, id = f.dataset.id, baseItem = id ? clone(items.find(i => i.id === id) || {}) : { id: uid(), cat };
    const o = readForm(f, CATS[cat].fields, { ...baseItem, id: baseItem.id || uid(), cat });
    if (CATS[cat].fields.some(x => x[2] === 'codes') && !o.codes) delete o.codes;
    if (cat !== baseItem.cat && id) Object.keys(o).forEach(k => !['id', 'cat', 'qr', 'photos', 'local', 'osm', 'geo', 'src', 'done', 'cal', 'lat', 'lng', 'updated', ...WHEN_KEYS, ...G_LINK].includes(k) && !CATS[cat].fields.some(x => x[0] === k) && delete o[k]);
    if (o.qr === undefined && baseItem.qr) o.qr = baseItem.qr; if (baseItem.photos) o.photos = baseItem.photos; else if (!id && edPreset && edPreset.photos) o.photos = edPreset.photos; if (baseItem.cal) o.cal = baseItem.cal;
    closeSheet(); await saveItem(o);
    if (o.cal && mcp && toCal(o)) calAction('up', o.id);
  }
  if (f.id === 'pform') { const p = readForm(f, PERSON_FIELDS, { id: f.dataset.id }); closeSheet(); await savePerson(p); }
  if (f.id === 'scanform') saveScan(f);
  if (f.id === 'pasteform') readText(new FormData(f).get('t'), f.dataset.target);
  if (f.id === 'mergeform') saveMerge(f);
  if (f.id === 'eimpform') saveImport(f);
  if (f.id === 'bulkform') saveBulk(f);
  if (f.id === 'gmform') gmPick(f);
  if (f.id === 'addrform') saveAddress(f);
  if (f.id === 'plform') savePlace(f);
  if (f.id === 'tripnew') createTrip(f);
  if (f.dataset.form === 'dcity') { const c = String(new FormData(f).get('c') || '').trim(); if (c) { const k = 'dcity:' + trip.id; store.set(k, [...new Set([...store.get(k, []), c])]); dCity = c; } closeSheet(); render(true); }
  if (f.id === 'tripjoin') shJoin(String(new FormData(f).get('code') || ''));
  if (f.id === 'msform') { if (mList[0]) selectPlace(mList[0]); }
  if (f.id === 'ai-form') { const i = $('#ai-in'); const v = i.value; i.value = ''; aiSend(v); }
});

// ============ BOOT ============
(async () => {
  try { mcp = window.claude && await window.claude.use('mcp'); } catch { mcp = null; }
  if (!mcp) { cal.state = 'off'; return safeRender(); }
  calInput = calRange(); cal.state = 'loading'; safeRender();
  mcp.watchTool(CAL, 'list_events', calInput, ev => {
    if (ev.type === 'data') { cal.events = readEvents(ev.result); cal.at = ev.result.cache ? ev.result.cache.storedAt : Date.now(); cal.state = 'live'; safeRender(); }
    else onCalErr(ev.error);
  }, { cache: { staleTime: 5 * 6e4, gcTime: 6048e5 }, refetchInterval: 15 * 6e4 });
})();
initDb();
if ('speechSynthesis' in window) speechSynthesis.getVoices();
applyTheme();
route();
if (!document.hidden) cameBack();
setTimeout(briefTick, 3500); setInterval(briefTick, 2e4); document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(briefTick, 3000); });
fxRefresh(); document.addEventListener('visibilitychange', () => { if (!document.hidden) { fxRefresh(); wxRefresh(); widgetSync(); } });
setInterval(() => { if (!document.hidden) { fxRefresh(); wxRefresh(); widgetSync(); } }, 10 * 6e4); // open all day: keep rate, weather and widget data current
