// ============ WEATHER: MET Norway (the forecasts behind yr.no). Free, no key, CORS ok; browsers identify the app by
// their Origin header. Fetched at most hourly for roughly where you're staying (rounded to about a kilometre), cached in
// store 'wx'. Data CC BY 4.0, credit "MET Norway" in the forecast popover.
const WX_SYM = [ // MET symbol_code → [sprite icon, word]
  [/thunder/, 'w-storm', 'Thunder'], [/sleet/, 'w-snow', 'Sleet'], [/snow/, 'w-snow', 'Snow'],
  [/heavyrain/, 'w-rain', 'Heavy rain'], [/lightrain/, 'w-rain', 'Light rain'], [/rainshowers/, 'w-rain', 'Showers'], [/rain/, 'w-rain', 'Rain'],
  [/fog/, 'w-fog', 'Fog'], [/^cloudy/, 'w-cloud', 'Cloudy'], [/partlycloudy/, 'w-pcloud', 'Partly cloudy'], [/fair/, 'w-pcloud', 'Fair'],
  [/clearsky_night|clearsky_polar/, 'w-moon', 'Clear'], [/clearsky/, 'w-sun', 'Clear']
];
const wxSym = code => (WX_SYM.find(([re]) => re.test(code || '')) || [0, 'w-cloud', ''])
  .slice(1);
const wxF = () => /-(US|LR|MM)\b/i.test(navigator.language || '');
const wxDeg = c => Math.round(wxF() ? c * 9 / 5 + 32 : c) + '°';
// Where: the current or next stay on the map, else the first pinned entry
function wxSpot() {
  try {
    const M = model(), now = Date.now(), s = M.stays.find(x => x.i <= now && now < x.o && hasLL(x)) || M.stays.find(x => x.i > now && hasLL(x)) || items.find(hasLL);
    return s ? { lat: Math.round(+s.lat * 100) / 100, lng: Math.round(+s.lng * 100) / 100 } : null;
  } catch { return null; }
}
let wxBusy = false, wxFail = 0;
async function wxRefresh() {
  if (wxBusy || navigator.onLine === false) return; const sp = wxSpot(); if (!sp) return;
  const c = store.peek('wx', null);
  if (c && c.lat === sp.lat && c.lng === sp.lng && Date.now() - c.at < 30 * 6e4) return;
  if (Date.now() - wxFail < 6e4) return; // every redraw comes through here
  wxBusy = true; wxFail = Date.now();
  try {
    const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${sp.lat}&lon=${sp.lng}`); if (!r.ok) throw new Error('met ' + r.status);
    const j = await r.json(), ts = (j.properties && j.properties.timeseries || []).slice(0, 90);
    const series = ts.map(t => ({ t: Date.parse(t.time), c: t.data.instant.details.air_temperature, s: (t.data.next_1_hours || t.data.next_6_hours || t.data.next_12_hours || { summary: {} }).summary.symbol_code || '', s6: (t.data.next_6_hours || { summary: {} }).summary.symbol_code || '' }));
    wxFail = 0; store.set('wx', { lat: sp.lat, lng: sp.lng, at: Date.now(), series });
    headClock();
  } catch { /* keep the last forecast */ } finally { wxBusy = false; }
}
// The forecast hour closest to now, if the cache isn't stale (under 6 hours)
function wxNow() {
  const c = store.peek('wx', null), sp = wxSpot(); if (!c || !c.series || !sp || c.lat !== sp.lat || c.lng !== sp.lng || Date.now() - c.at > 6 * 36e5) return null;
  const now = Date.now(); return c.series.reduce((b, x) => Math.abs(x.t - now) < Math.abs(b.t - now) ? x : b, c.series[0]);
}
function wxChip() { const w = wxNow(); return w ? `<span class="wx">${ico(wxSym(w.s)[0], 'xs')}${wxDeg(w.c)}</span>` : ''; }
// ---- the weather where plans go. Forecasts for up to 24 places (rounded to about a kilometre), store `wxp`, at most hourly each.
// A step: [time, hours covered, °C, feels like, low cloud %, middle cloud %, fog %, wind m/s, mm, symbol]
const wxKey = p => `${(Math.round(p.lat * 100) / 100).toFixed(2)},${(Math.round(p.lng * 100) / 100).toFixed(2)}`;
const WXP = { q: [], busy: false, fail: 0, got: {} };
function wxNeed(p) {
  const k = wxKey(p), c = (store.peek('wxp', null) || {})[k];
  if (c && Date.now() - c.at < 60 * 6e4 || Date.now() - (WXP.got[k] || 0) < 60 * 6e4) return; if (!WXP.q.includes(k)) WXP.q.push(k);
  if (!WXP.busy && !WXP.t) WXP.t = setTimeout(() => { WXP.t = 0; wxFill(); }, 300);
}
async function wxFill() {
  if (WXP.busy || !WXP.q.length || navigator.onLine === false) return void (WXP.q = []);
  if (Date.now() - WXP.fail < 6e4) return void (WXP.q = []); // redraws ask again
  WXP.busy = true; let n = 0;
  try {
    while (WXP.q.length) {
      const k = WXP.q.shift(), [lat, lon] = k.split(','), r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${+lat}&lon=${+lon}`); if (!r.ok) throw new Error('met ' + r.status);
      const ts = ((await r.json()).properties || {}).timeseries || [], num = v => v == null ? 0 : Math.round(v * 10) / 10;
      const s = ts.map(t => { const d = t.data.instant.details, h = t.data.next_1_hours ? 1 : t.data.next_6_hours ? 6 : 0, x = h ? t.data[`next_${h}_hours`] : null; return [Date.parse(t.time), h, num(d.air_temperature), num(d.apparent_air_temperature ?? d.air_temperature), num(d.cloud_area_fraction_low), num(d.cloud_area_fraction_medium), num(d.fog_area_fraction), num(d.wind_speed), x ? num((x.details || {}).precipitation_amount) : 0, x ? x.summary.symbol_code : '']; }).filter(x => x[1]);
      const all = { ...(store.peek('wxp', null) || {}), [k]: { at: Date.now(), s } }, ks = Object.keys(all).sort((a, b) => all[b].at - all[a].at); ks.slice(24).forEach(x => delete all[x]);
      store.set('wxp', all); WXP.got[k] = Date.now(); n++;
      await new Promise(r => setTimeout(r, 150));
    }
  } catch { WXP.fail = Date.now(); WXP.q = []; } finally { WXP.busy = false; }
  if (n && (view === 'map' || view === 'plan')) render(true);
}
// What the weather is like at p between two times: null when there's no forecast (yet, or too far ahead)
function wxAt(p, from, to) {
  const c = (store.peek('wxp', null) || {})[wxKey(p)]; if (!c || Date.now() - c.at > 36 * 36e5) return null;
  let s = c.s.filter(x => x[0] < to && x[0] + x[1] * 36e5 > from); if (!s.length) return null;
  const col = i => s.map(x => x[i]).sort((a, b) => a - b), mid = i => { const v = col(i); return v[v.length >> 1]; }, max = i => col(i).pop(), min = i => col(i)[0];
  const wet = s.filter(x => x[8] / x[1] >= .1), is = re => s.some(x => re.test(x[9])), share = wet.length / s.length;
  const m = s[s.length >> 1], sky = Math.max(mid(4), mid(6), mid(5) * .85), bad = [];
  if (is(/thunder/)) bad.push('thunder'); if (is(/snow/)) bad.push('snow'); else if (is(/sleet/)) bad.push('sleet');
  if (!bad.length || is(/heavyrain/)) { if (is(/heavyrain/) || share >= .5 && Math.max(...wet.map(x => x[8] / x[1])) >= .8) bad.push(is(/heavyrain/) ? 'heavy rain' : 'rain'); }
  if (mid(6) >= 45) bad.push('fog'); if (max(7) >= 11) bad.push('strong wind'); if (max(3) >= 36) bad.push('extreme heat'); if (min(3) <= -8) bad.push('bitter cold');
  return { sym: (s.find(x => /thunder|snow|sleet|heavyrain/.test(x[9])) || m)[9], c: Math.round(mid(2)), lo: min(2), hi: max(2), feels: min(3), wind: max(7), mm: s.reduce((n, x) => n + x[8], 0), bad, sky: sky >= 70 || share >= .5 ? 'hidden' : sky >= 40 ? 'partly' : 'clear', far: from - Date.now() > 3 * 864e5, at: c.at };
}
const wxTag = w => w ? `<span class="wxt" title="${esc(wxSym(w.sym)[1])}">${ico(wxSym(w.sym)[0], 's')}${wxDeg(w.c)}</span>` : '';
// Where a plan goes. A tour leaves from one place and spends the day in others: the stops typed on the entry, else well-known
// day-trip spots named in it (WX_SPOTS), else its own spot
const TOURISH = /\b(tour|day ?trip|excursion|cruise|hik(e|ing)|trek|ski|onsen)\b|ツアー/i;
const wxSpotOf = t => WX_SPOTS.find(s => s[0].test(t));
const WXG = { q: [], busy: false };
function wxGeo(name) { // a stop typed by hand: looked up once with Photon, store `wxg`
  const k = name.toLowerCase(), g = (store.peek('wxg', null) || {})[k]; if (g && (g.lat || Date.now() - g.at < 864e5)) return g.lat ? g : null;
  if (navigator.onLine !== false && !WXG.q.includes(name)) { WXG.q.push(name); if (!WXG.busy) wxGeoRun(); } return null;
}
async function wxGeoRun() {
  WXG.busy = true;
  while (WXG.q.length) { const n = WXG.q[0]; let r = null, bad = false; try { r = await photon1(n, tripCentre()); } catch { bad = true; } if (!bad) store.set('wxg', { ...(store.peek('wxg', null) || {}), [n.toLowerCase()]: r ? { lat: r.lat, lng: r.lon, at: Date.now() } : { at: Date.now() } }); WXG.q.shift(); if (bad) { WXG.q = []; break; } await new Promise(r => setTimeout(r, 300)); if (!WXG.q.length) render(true); }
  WXG.busy = false;
}
function wxStops(x) {
  const typed = String(x.stops || '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).slice(0, 5), out = [], tour = TOURISH.test(x.name || '') || typed.length > 0;
  const add = p => { if (p && !out.some(o => distM(o, p) < 4000)) out.push(p); };
  for (const t of typed) { const s = wxSpotOf(t), g = s ? { lat: s[2], lng: s[3] } : wxGeo(t); if (g) add({ n: t, lat: g.lat, lng: g.lng, v: s && s[4] || '' }); }
  if (!typed.length && inJapan()) { const text = (x.name || '') + (tour ? ' ' + (x.note || '') : ''); for (const s of WX_SPOTS) if (s[0].test(text)) add({ n: s[1], lat: s[2], lng: s[3], v: s[4] || '' }); }
  if (!out.length && hasLL(x)) { const r = v => tour ? +v : Math.round(+v * 20) / 20; add({ n: '', lat: r(x.lat), lng: r(x.lng), v: '' }); } // in town, one forecast per 5 km or so will do
  return { list: out.slice(0, 4), tour, typed: typed.length };
}
function wxSpan(x, tour) { // the hours that matter
  const tz = itemTz(x), at = h => Date.parse(wallToIso(`${x.date}T${h}`, tz));
  if (!x.time) return [at('09:00'), at('17:00')]; const a = at(x.time); if (!tour) return [a, a + 2 * 36e5];
  return [a + 36e5, Math.max(a + 4 * 36e5, Math.min(a + 9 * 36e5, at('18:00')))];
}
// {rows: [{p, w}], bad: text or ''} for a dated plan in the coming nine days
function wxPlan(x) {
  if (x.cat !== 'plan' || !x.date) return null; const now = Date.now(), { list, tour } = wxStops(x), [a, b] = wxSpan(x, tour);
  if (!list.length || b < now || a > now + 9 * 864e5) return null;
  const rows = list.map(p => { wxNeed(p); return { p, w: wxAt(p, Math.max(a, now), b) }; }).filter(r => r.w); if (!rows.length) return null;
  const say = [], by = new Map();
  for (const { p, w } of rows) { const bs = w.bad.filter(t => tour || !/^(rain|fog)$/.test(t)); if (bs.length) { const k = bs.join(', '); by.set(k, [...(by.get(k) || []), p.n]); } }
  for (const [k, ns] of by) { const n = ns.filter(Boolean); say.push(`${cap(k)}${n.length ? ' at ' + n.join(' and ') : ''}`); }
  const views = [...new Set(rows.filter(r => r.p.v && r.w.sky === 'hidden').map(r => r.p.v))], seen = rows.some(r => r.p.v && r.w.sky !== 'hidden');
  if (views.length && !seen) say.push(`${views.join(' and ')} probably hidden by cloud`);
  return { rows, tour, bad: say.join('. '), clear: !views.length && rows.some(r => r.p.v && r.w.sky === 'clear') ? rows.find(r => r.p.v).p.v : '', far: rows[0].w.far };
}
function wxWarn(x) {
  const r = wxPlan(x); if (!r || !r.bad) return ''; const w = r.rows.reduce((m, y) => y.w.feels < m.w.feels ? y : m).w;
  return `<button class="warnbox wxw" data-wxplan="${esc(x.id)}">${ico(wxSym(w.sym)[0], 's')}<span><b>${esc(r.bad)}.</b> ${wxDeg(w.lo) === wxDeg(w.hi) ? wxDeg(w.lo) : wxDeg(w.lo) + ' to ' + wxDeg(w.hi)}${w.feels < w.lo - 2 ? `, feels like ${wxDeg(w.feels)}` : ''}.${r.far ? ' Early forecast, check again closer to the day.' : ''}</span>${ico('chev', 's')}</button>`;
}
function wxPlanSheet(id) {
  const x = items.find(i => i.id === id), r = x && wxPlan(x); if (!x) return; const st = wxStops(x), home = wxSpot(), [a, b] = wxSpan(x, st.tour), hw = home && wxAt(home, a, b);
  const sky = { hidden: 'probably hidden by cloud', partly: 'may come and go', clear: 'good chance of a clear view' };
  const row = (n, w, v) => `<div class="wxr">${ico(wxSym(w.sym)[0])}<span><b>${esc(n)}</b><span>${esc([wxSym(w.sym)[1], w.mm >= .1 && w.mm.toFixed(1) + ' mm', 'wind ' + Math.round(w.wind) + ' m/s'].filter(Boolean).join(' · '))}</span>${v ? `<span>${esc(v)}: ${sky[w.sky]}</span>` : ''}</span><span class="wxc"><b>${wxDeg(w.lo)}${wxDeg(w.lo) === wxDeg(w.hi) ? '' : ' to ' + wxDeg(w.hi)}</b><span>feels ${wxDeg(w.feels)}</span></span></div>`;
  openSheet('Weather on the way', `<p class="small muted" style="margin:0 2px 10px">${esc(x.name)} · ${esc(cfWhen(x))}</p>
    ${r ? r.rows.map(q => row(cap(q.p.n || x.name), q.w, q.p.v)).join('') : '<p>No forecast yet. They reach about nine days ahead.</p>'}
    ${hw ? `<h3 style="margin-top:18px">Where you’re staying, same hours</h3>${row(trip.place || 'Your stay', hw)}` : ''}
    <div class="btns"><button class="btn" data-open="${esc(id)}">${ico('ticket', 's')}Open entry</button><button class="btn plain" data-edit="${esc(id)}">${ico('edit', 's')}${st.typed ? 'Change' : 'Add'} stops</button></div>
    <p class="fine">Forecast from MET Norway (yr.no), CC BY 4.0. Views are judged from low cloud and fog, so treat them as a hint. Check the operator’s cancellation terms and a live camera before you decide.</p>`);
}
// Sunset (and sunrise) at a place on a day, to about a minute: the usual solar approximation, no network
function sunAt(p, day, rise) {
  const R = Math.PI / 180, n = Math.round(Date.parse(day + 'T12:00:00Z') / 864e5 - 10957) , J = n - p.lng / 360, M = (357.5291 + .98560028 * J) % 360, C = 1.9148 * Math.sin(M * R) + .02 * Math.sin(2 * M * R), L = (M + C + 282.9372) % 360;
  const noon = J + .0053 * Math.sin(M * R) - .0069 * Math.sin(2 * L * R), d = Math.asin(Math.sin(L * R) * Math.sin(23.4397 * R)), h = (Math.sin(-.833 * R) - Math.sin(p.lat * R) * Math.sin(d)) / (Math.cos(p.lat * R) * Math.cos(d));
  if (Math.abs(h) > 1) return null; const w = Math.acos(h) / R / 360; return (noon + (rise ? -w : w) + 10957.5) * 864e5;
}
// The country's flag, from the trip's time zone (TZ_CC, icons/flags)
function headFlag() {
  const el = $('#tripflag'), cc = TZ_CC[trip.tz] || ''; if (!el || el.dataset.cc === cc && el.firstChild) return; el.dataset.cc = cc;
  let nm = ''; try { nm = cc && new Intl.DisplayNames(['en'], { type: 'region' }).of(cc.toUpperCase()); } catch {}
  el.innerHTML = cc ? `<img src="icons/flags/${cc}.svg" alt="" width="26" height="26">` : ico('compass', 's'); el.setAttribute('aria-label', (nm ? nm + '. ' : '') + 'Your trips');
}
function headClock() { const c = $('#clock'); if (!c) return; const h = `<b>${esc(trip.place || trip.name)}</b><span>${hm(Date.now(), trip.tz)}</span>${wxChip()}`; if (c.wpHTML !== h) c.innerHTML = c.wpHTML = h; }
// Popover: now, the next hours, and the next three days
function wxPopHTML() {
  const c = store.peek('wx', null), w = wxNow(); if (!c || !w) return '<p class="small muted" style="margin:0">No forecast yet. Put where you’re staying on the map to see the weather there.</p>';
  const tz = trip.tz, now = Date.now(), [ic, word] = wxSym(w.s);
  const hours = c.series.filter(x => x.t > now).filter((x, i) => i % 3 === 2).slice(0, 4);
  const days = {}; c.series.forEach(x => { const d = ymd(x.t, tz); (days[d] ||= []).push(x); });
  const dayRows = Object.entries(days).slice(0, 4).filter(([d, xs]) => xs.length >= 3).slice(0, 3).map(([d, xs]) => {
    const mid = xs.reduce((b, x) => Math.abs(+hm(x.t, tz).slice(0, 2) - 12) < Math.abs(+hm(b.t, tz).slice(0, 2) - 12) ? x : b, xs[0]);
    const cs = xs.map(x => x.c);
    return `<div class="wxd"><span>${esc(d === ymd(now, tz) ? 'Today' : labelYmd(d).split(',')[0])}</span>${ico(wxSym(mid.s6 || mid.s)[0], 's')}<b>${wxDeg(Math.max(...cs))}</b><span class="muted">${wxDeg(Math.min(...cs))}</span></div>`;
  }).join('');
  return `<div class="wxnow">${ico(ic)}<b>${wxDeg(w.c)}</b><span>${esc(word)}</span></div>
    <div class="wxh">${hours.map(x => `<span><span class="muted">${hm(x.t, tz)}</span>${ico(wxSym(x.s)[0], 's')}${wxDeg(x.c)}</span>`).join('')}</div>
    <div class="wxds">${dayRows}</div><p class="fine" style="margin:6px 0 0">Forecast from MET Norway (yr.no), near where you’re staying.</p>`;
}
