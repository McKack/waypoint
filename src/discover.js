// ============ DISCOVER ============
// Travel picks from Wikivoyage (en.wikivoyage.org, keyless, CORS with origin=*, CC BY-SA): the listings
// ({{see}}, {{do}}, {{eat}}, {{drink}}, {{buy}}, {{listing|type=…}}) of the trip's city and its district articles,
// with coordinates, hours, prices and a Wikimedia Commons photo. Cached per city in store `wv:<city>` for 7 days.
// Tapping one opens it as a place on the map (add to trip, favourite, directions); no coordinates → map search.
const DK = { see: 'See', do: 'Do', eat: 'Eat', drink: 'Drink', buy: 'Buy' };
let dTab = store.get('dTab', 'see'), dCity = null, dQ = '';
const dState = {};
const wvApi = p => 'https://en.wikivoyage.org/w/api.php?' + new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...p });
function wvClean(s) {
  return String(s || '')
    .replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '').replace(/<[^>]+>/g, '')
    .replace(/\{\{\s*(km|mi|m|ft)\s*\|\s*([^{}|]*)[^{}]*\}\}/gi, '$2 $1').replace(/\{\{(?:[^{}|]*\|)?([^{}|]*)\}\}/g, '$1')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[https?:\S+ ([^\]]+)\]/g, '$1').replace(/\[https?:\S+\]/g, '')
    .replace(/'{2,}/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}
// Split a template's inside at top-level pipes
function wvParams(body) {
  const out = {}; let depth = 0, cur = '';
  const push = () => { const i = cur.indexOf('='); if (i > 0) out[cur.slice(0, i).trim().toLowerCase()] = cur.slice(i + 1).trim(); cur = ''; };
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if ((two === '}}' || two === ']]') && depth) { depth--; cur += two; i++; continue; }
    if (body[i] === '|' && !depth) { push(); continue; }
    cur += body[i];
  }
  push(); return out;
}
function wvListings(text, page) {
  const out = [], re = /\{\{\s*(see|do|eat|drink|buy|listing)\s*\|/gi; let m;
  while ((m = re.exec(text))) {
    let i = re.lastIndex, depth = 1;
    while (i < text.length && depth) { const two = text.slice(i, i + 2); if (two === '{{') { depth++; i += 2; } else if (two === '}}') { depth--; i += 2; } else i++; }
    const p = wvParams(text.slice(re.lastIndex, i - 2)); re.lastIndex = i;
    const type = (m[1].toLowerCase() === 'listing' ? (p.type || '') : m[1]).toLowerCase();
    const name = wvClean(p.name); if (!DK[type] || !name) continue;
    const lat = parseFloat(p.lat), lng = parseFloat(p.long);
    out.push({ type, name, alt: wvClean(p.alt), addr: wvClean(p.address), hours: wvClean(p.hours), price: wvClean(p.price), url: /^https?:/.test(p.url || '') ? p.url.trim() : '',
      txt: wvClean(p.content || p.description).slice(0, 320), img: (p.image || '').replace(/^(File|Image):/i, '').trim(), lat: isFinite(lat) ? lat : null, lng: isFinite(lng) ? lng : null,
      area: page.includes('/') ? page.split('/').slice(1).join('/') : '' });
  }
  return out;
}
async function wvPages(titles) {
  const j = await (await fetch(wvApi({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: titles.join('|') }))).json();
  return ((j.query && j.query.pages) || []).filter(p => !p.missing && p.revisions).map(p => ({ title: p.title, text: p.revisions[0].slots.main.content }));
}
async function wvCity(city) {
  const k = 'wv:' + city.toLowerCase(), hit = store.get(k, null);
  if (hit && Date.now() - hit.at < 7 * 864e5) return hit;
  const [main] = await wvPages([city]);
  if (!main) { const r = { at: Date.now(), list: [], none: true }; store.set(k, r); return r; }
  let list = wvListings(main.text, main.title);
  // Big cities keep their listings in district articles: City/District
  const esc2 = main.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const subs = [...new Set([...main.text.matchAll(new RegExp('\\[\\[(' + esc2 + '/[^\\]|#]+)', 'g'))].map(x => x[1].trim()))].slice(0, 40);
  for (let i = 0; i < subs.length; i += 20) { try { for (const p of await wvPages(subs.slice(i, i + 20))) list.push(...wvListings(p.text, p.title)); } catch {} }
  const seen = new Set(); list = list.filter(x => { const key = x.type + x.name.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; });
  const r = { at: Date.now(), title: main.title, list };
  try { store.set(k, r); } catch {}
  return r;
}
const dCities = () => [...new Set([trip.place, ...store.get('dcity:' + trip.id, [])].map(s => String(s || '').trim()).filter(Boolean))];
function dLoad(city) {
  const was = dState[city]; if (was && (!was.err || Date.now() - was.at < 3e4)) return; // after a failure wait: every redraw comes through here
  dState[city] = { loading: true };
  wvCity(city).then(r => { dState[city] = r; }, () => { dState[city] = { err: true, at: Date.now() }; }).then(() => { if (view === 'discover') render(true); });
}
const commons = (f, w = 480) => 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(f.replace(/ /g, '_')) + '?width=' + w;
function dCard(x, i) {
  const near = userPos && x.lat != null ? distM(userPos, x) : null;
  const meta = [x.area, near != null ? (near < 1000 ? Math.round(near / 10) * 10 + ' m' : (near / 1000).toFixed(1) + ' km') : '', x.price].filter(Boolean).map(esc).join(' · ');
  return `<button class="dcard" data-dpick="${i}">${x.img ? `<img loading="lazy" alt="" src="${esc(commons(x.img))}" onerror="this.remove()">` : ''}<span class="dtx"><b>${esc(x.name)}</b>${x.alt ? `<span class="small muted">${esc(x.alt)}</span>` : ''}${meta ? `<span class="small muted">${meta}</span>` : ''}${x.txt ? `<span class="dtxt">${esc(x.txt)}</span>` : ''}${x.hours ? `<span class="small">${ico('cal', 'xs')} ${esc(x.hours)}</span>` : ''}</span></button>`;
}
function dList() {
  const st = dState[dCity] || {}, q = dQ.toLowerCase();
  let l = (st.list || []).filter(x => x.type === dTab && (!q || (x.name + ' ' + x.alt + ' ' + x.txt + ' ' + x.area).toLowerCase().includes(q)));
  if (userPos) l = l.slice().sort((a, b) => (a.lat == null) - (b.lat == null) || (a.lat != null ? distM(userPos, a) - distM(userPos, b) : 0));
  return l;
}
V.discover = () => {
  const cities = dCities();
  if (!cities.length) return `<h1>Discover</h1><div class="card"><p>Set the trip’s main city in Settings to see things to do there.</p><div class="btns"><button class="btn" data-go="settings">${ico('gear', 's')}Settings</button></div></div>${naritaCard()}`;
  if (!cities.includes(dCity)) dCity = cities[0];
  dLoad(dCity);
  const st = dState[dCity] || {}, l = dList();
  const body = st.loading ? '<p class="muted">Loading picks from Wikivoyage…</p>'
    : st.err ? `<div class="card"><p>Wikivoyage didn’t answer. Check the connection and try again.</p><div class="btns"><button class="btn" data-dcity="${esc(dCity)}">Try again</button></div></div>`
    : st.none ? `<div class="card"><p>Wikivoyage has no guide called “${esc(dCity)}”. Try the city’s English name.</p></div>`
    : l.length ? `<div class="dlist">${l.slice(0, 80).map(x => dCard(x, (st.list || []).indexOf(x))).join('')}</div>`
    : `<p class="muted">Nothing here${dQ ? ' for that search' : ''}.</p>`;
  return `<h1>Discover ${info('Picks from <a href="https://en.wikivoyage.org" target="_blank" rel="noopener">Wikivoyage</a>, the free travel guide anyone can edit (CC BY-SA). Photos from Wikimedia Commons. Tap one to see it on the map, add it to the trip or get directions.')}</h1>
    ${naritaCard()}
    <div class="chips" role="group" aria-label="City">${cities.map(c => `<button data-dcity="${esc(c)}" aria-pressed="${c === dCity}">${esc(c)}</button>`).join('')}<button data-dadd aria-label="Add a city">${ico('plus', 's')}City</button></div>
    <div class="chips" role="group" aria-label="Kind" style="margin-top:6px">${Object.entries(DK).map(([k, v]) => `<button data-dtab="${k}" aria-pressed="${k === dTab}">${v}${st.list ? ` <b>${st.list.filter(x => x.type === k).length}</b>` : ''}</button>`).join('')}</div>
    <label class="dsearch">${ico('search', 's')}<input type="search" data-dq placeholder="Filter ${esc(DK[dTab].toLowerCase())}" value="${esc(dQ)}"></label>
    ${body}
    ${st.title ? `<p class="fine">From <a href="https://en.wikivoyage.org/wiki/${encodeURIComponent(st.title.replace(/ /g, '_'))}" target="_blank" rel="noopener">Wikivoyage: ${esc(st.title)}</a>, CC BY-SA 4.0</p>` : ''}`;
};
// Japan trips keep the Narita arrival guide one tap away
const naritaCard = () => inJapan() ? `<button class="li dnrt" data-go="narita"><span class="tone">${ico('plane', 's')}</span><span><b>${esc(GUIDE.title)}</b><span class="small muted">Step by step from the plane to the train</span></span>${ico('chev', 's')}</button>` : '';
function dPick(i) {
  const x = ((dState[dCity] || {}).list || [])[i]; if (!x) return;
  if (x.lat != null) return selectPlace({ name: x.name, lat: x.lat, lng: x.lng, addr: x.addr, sub: DK[x.type] + (x.area ? ' · ' + x.area : ''), local: x.alt || '' });
  location.hash = 'map';
  setTimeout(() => { const q = $('#mq'); if (q) { q.value = x.name + ', ' + dCity; mSearch(q.value); q.focus(); } }, 120);
}
function dAddCity() {
  openSheet('Add a city', `<form class="fm" data-form="dcity"><label>City or area<input name="c" required placeholder="Osaka" autocomplete="off"></label><div class="btns"><button class="btn tonal">Add</button></div></form>`);
  setTimeout(() => $('#sheet [name=c]')?.focus(), 60);
}
