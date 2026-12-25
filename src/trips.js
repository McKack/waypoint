// ============ TRIPS (several trips on one device) ============
// The open trip lives in the trip / items / people stores. Other trips wait in store 'library' as
// { [tripId]: { trip, people, items } } until they're opened.
const lib = () => store.get('library', {});
const setLib = l => { store.set('library', l); alarmSync(); };
const tripList = () => [
  { id: trip.id, name: trip.name || 'Trip', place: trip.place, n: items.length, current: true },
  ...Object.values(lib()).filter(b => b && b.trip).map(b => ({ id: b.trip.id, name: b.trip.name || 'Trip', place: b.trip.place, n: (b.items || []).length }))
];
const tripById = id => id === trip.id ? trip : (lib()[id] || {}).trip || null;
async function addToTrip(tid, it) {
  if (tid === trip.id) return saveItem(it, true);
  const l = lib(), b = l[tid]; if (!b) return toast('That trip isn’t on this device any more');
  it.updated = Date.now(); b.items = [...(b.items || []), it]; setLib(l);
}
function swapIn(b) {
  trip = { ...DEFAULT_TRIP, ...b.trip }; items = b.items || []; people = b.people || [];
  store.set('trip', trip); store.set('items', items); store.set('people', people);
  cal.events = []; mSel = mFor = null; autoRan = false; mMoved = false;
  if (db) { location.reload(); return false; }
  applyHue(); return true;
}
function openTrip(tid) {
  const l = lib(), b = l[tid]; if (!b || tid === trip.id) return;
  l[trip.id] = { trip, people, items }; delete l[tid]; setLib(l);
  closeSheet(); if (swapIn(b)) { render(); toast(`Opened ${trip.name}`); }
}
function tripSheet(tid) {
  const t = tripList().find(x => x.id === tid); if (!t) return;
  openSheet(t.name, `<p style="margin-top:0">${esc([t.place, `${t.n} ${t.n === 1 ? 'entry' : 'entries'}`].filter(Boolean).join(' · '))}</p>
    <div class="btns"><button class="btn fill" data-opentrip="${esc(tid)}">${ico('chev', 's')}Open this trip</button><button class="btn danger" data-deltrip="${esc(tid)}">${ico('trash', 's')}Remove</button></div>
    <p class="fine">Removing deletes the trip from this device. Save a trip file first if you want to keep it.</p>`);
}
function tripsHTML() {
  return `<h2>Trips</h2><div class="card"><div class="list">${tripList().map(t => `<button class="li" data-${t.current ? 'go="settings"' : `tripsheet="${esc(t.id)}"`}><span class="tone">${ico(t.current ? 'check' : 'plane', 's')}</span><span><b>${esc(t.name)}</b><span>${esc([t.current ? 'Open now' : '', t.place, `${t.n} ${t.n === 1 ? 'entry' : 'entries'}`].filter(Boolean).join(' · '))}</span></span>${t.current ? '' : ico('chev', 's')}</button>`).join('')}</div>
    <div class="btns"><button class="btn" data-plantrip>${ico('plus', 's')}New trip</button></div>${shareHTML()}</div>`;
}

// ---- plan a new trip (the blank start, and Settings → New trip)
const TZ_LANG = { 'Asia/Tokyo': 'ja-JP', 'Asia/Seoul': 'ko-KR', 'Asia/Shanghai': 'zh-CN', 'Asia/Hong_Kong': 'zh-HK', 'Asia/Taipei': 'zh-TW', 'Asia/Bangkok': 'th-TH', 'Asia/Ho_Chi_Minh': 'vi-VN', 'Europe/Paris': 'fr-FR', 'Europe/Berlin': 'de-DE', 'Europe/Madrid': 'es-ES', 'Europe/Rome': 'it-IT', 'Europe/Lisbon': 'pt-PT', 'Europe/Amsterdam': 'nl-NL', 'Europe/Oslo': 'nb-NO', 'Europe/Stockholm': 'sv-SE', 'Europe/Copenhagen': 'da-DK', 'America/Mexico_City': 'es-MX' };
// Home currency from the phone's region (Intl knows no region → currency map, so a short table)
const REGION_CUR = { NO: 'NOK', SE: 'SEK', DK: 'DKK', IS: 'ISK', GB: 'GBP', US: 'USD', CA: 'CAD', AU: 'AUD', NZ: 'NZD', JP: 'JPY', CH: 'CHF', PL: 'PLN', CZ: 'CZK', IR: 'IRR', IN: 'INR', CN: 'CNY', KR: 'KRW', SG: 'SGD', HK: 'HKD', ZA: 'ZAR', BR: 'BRL', MX: 'MXN', TR: 'TRY', AE: 'AED' };
const homeCur = () => { try { const r = new Intl.Locale(navigator.language).maximize().region; return REGION_CUR[r] || (/^(AT|BE|CY|DE|EE|ES|FI|FR|GR|HR|IE|IT|LT|LU|LV|MT|NL|PT|SI|SK)$/.test(r) ? 'EUR' : ''); } catch { return ''; } };
const curSym = c => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find(p => p.type === 'currency').value; } catch { return c; } };
function planTripSheet() {
  const guessTz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return ''; } })();
  openSheet('Plan a new trip', `<form class="fm" id="tripnew">
    <div class="two"><label>Trip name<input name="name" required placeholder="Summer in Italy"></label><label>Main city<input name="place" placeholder="Rome"></label></div>
    <label>Time zone there<select name="tz" required><option value="">Choose…</option>${TZS.map(z => `<option>${esc(z)}</option>`).join('')}</select></label>
    <div class="two"><label>Money there<input name="cur" required placeholder="JPY" maxlength="3" autocapitalize="characters" pattern="[A-Za-z]{3}"></label><label>Your money<input name="home" required value="${esc(blank() ? homeCur() : trip.home)}" placeholder="EUR" maxlength="3" autocapitalize="characters" pattern="[A-Za-z]{3}"></label></div>
    <div class="two"><label>Home city<input name="homeCity" value="${esc(trip.homeCity && trip.homeCity !== 'Home' ? trip.homeCity : '')}"></label><label>Home time zone<select name="homeTz">${(TZS.includes(guessTz) || !guessTz ? TZS : [guessTz, ...TZS]).map(z => `<option${z === (blank() ? guessTz : trip.homeTz || guessTz) ? ' selected' : ''}>${esc(z)}</option>`).join('')}</select></label></div>
    <p class="fine" style="margin:0">Use three-letter currency codes, like JPY, EUR or USD. You can change all of this later in Settings.</p>
    <div class="btns"><button class="btn fill" type="submit">${ico('check', 's')}Start planning</button><button class="btn" type="button" data-close>Cancel</button></div></form>`);
}
async function createTrip(f) {
  const fd = new FormData(f), g = k => String(fd.get(k) || '').trim(), cur = g('cur').toUpperCase() || 'EUR', home = g('home').toUpperCase() || cur, tz = g('tz') || 'UTC';
  let rate = 1;
  if (cur !== home) {
    try { const r = await fetch(`https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(cur)}&symbols=${encodeURIComponent(home)}`); const j = r.ok && await r.json(); rate = j && j.rates && +j.rates[home] || 0; } catch { rate = 0; }
  }
  const t = { ...DEFAULT_TRIP, id: 'trip-' + uid(), name: g('name') || 'New trip', place: g('place'), tz, lang: TZ_LANG[tz] || 'en', cur, curSym: curSym(cur), home, homeSym: curSym(home), homeCity: g('homeCity') || 'Home', homeTz: g('homeTz') || 'UTC', rate: +(rate || 1).toPrecision(4), ref: '', hue: Math.floor(Math.random() * 360) };
  closeSheet();
  if (items.length) { const l = lib(); l[trip.id] = { trip, people, items }; setLib(l); } // keep the trip that was open
  if (swapIn({ trip: t, people, items: [] })) {
    location.hash = 'map'; render();
    toast(cur !== home && !rate ? 'Trip ready. Set the exchange rate in Settings.' : `${t.name} is ready. Add your first stay or flight.`);
  }
}
