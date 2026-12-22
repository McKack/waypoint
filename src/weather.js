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
function headClock() { const c = $('#clock'); if (!c) return; const h = `${esc(trip.place || trip.name)} ${hm(Date.now(), trip.tz)}${wxChip()}`; if (c.wpHTML !== h) c.innerHTML = c.wpHTML = h; }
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
