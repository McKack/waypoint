// ============ DISCOVER ============
// Travel picks from Wikivoyage (en.wikivoyage.org, keyless, CORS with origin=*, CC BY-SA): the listings
// ({{see}}, {{do}}, {{eat}}, {{drink}}, {{buy}}, {{listing|type=…}}) of the trip's city and its district articles,
// with coordinates, hours, prices and a Wikimedia Commons photo. Cached per city in store `wv:<city>` for 7 days.
// Tapping one opens it as a place on the map (add to trip, favourite, directions); no coordinates → map search.
const DK = { see: 'See', do: 'Do', eat: 'Eat', drink: 'Drink', buy: 'Buy' };
let dTab = store.get('dTab', 'see'), dCity = null, dQ = '';
const dState = {};
const wvApi = p => 'https://en.wikivoyage.org/w/api.php?' + new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...p });
// One template to plain text. Most carry their text last ({{lang|ja|…}}); stations and conversions carry it first
function wvTpl(body) {
  const [n, ...ps] = body.split('|').map(v => v.trim()), k = n.toLowerCase(), a = ps.filter(v => !/^\w+\s*=/.test(v)), cur = { jpy: '¥', '¥': '¥', yen: '¥', eur: '€', gbp: '£', usd: 'US$', krw: '₩', '₩': '₩', cny: '¥', nok: 'kr ', sek: 'kr ', dkk: 'kr ' }[k];
  if (!ps.length) return /^(ndash|snd|spaced ndash|–)$/.test(k) ? ' – ' : k === '!' ? '|' : ''; // an icon, a flag or a note to editors
  if (cur) return cur + (a[0] || '');
  if (/^(km|mi|m|ft|cm|kg|in|ha|sqm)$/.test(k)) return a[0] + ' ' + k;
  if (k === 'convert' || k === 'cvt') return a.slice(0, 2).join(' ');
  if (/^(station|stationlink|nihongo|abbr|marker|sic|nowrap|nobr|phone)$/.test(k)) return a[0] || '';
  if (/^(rint|dead ?link|citation needed|cn|when|update|ref|cite.*|see also|mapframe|flag.*|anchor|as of|clear)$/.test(k)) return '';
  return a.pop() || '';
}
function wvClean(s) {
  s = String(s || '').replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/gi, '').replace(/<br\s*\/?>/gi, ', ').replace(/<\/?[a-z][^>]*>/gi, '');
  for (let i = 0, was = ''; i < 6 && s !== was; i++) { was = s; s = s.replace(/\{\{([^{}]*)\}\}/g, (m, b) => wvTpl(b)).replace(/\[\[\s*(?:File|Image|Category):[^\[\]]*\]\]/gi, '').replace(/\[\[(?:[^\[\]|]*\|)?([^\[\]]*)\]\]/g, '$1'); } // inside out
  return s.replace(/\[(?:https?:)?\/\/\S+ ([^\]]+)\]/g, '$1').replace(/\[(?:https?:)?\/\/\S+\]/g, '').replace(/\{\{(?:[^{}|]*\|)*|\}\}|\[\[|\]\]|'{2,}/g, '')
    .replace(/&(#x[\da-f]+|#\d+|nbsp|thinsp|amp|ndash|mdash|lt|gt|quot|times|deg|yen|eacute|middot|rarr|apos);/gi, (m, e) => { e = e.toLowerCase(); if (e[0] !== '#') return { nbsp: ' ', thinsp: ' ', amp: '&', ndash: '–', mdash: '—', lt: '<', gt: '>', quot: '"', times: '×', deg: '°', yen: '¥', eacute: 'é', middot: '·', rarr: '→', apos: "'" }[e]; const c = e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1); return c > 31 && c < 0x110000 ? String.fromCodePoint(c) : ' '; })
    .replace(/\s+/g, ' ').replace(/ ([,.;])/g, '$1').trim();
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
  if (hit && hit.v === 2 && Date.now() - hit.at < 7 * 864e5) return hit;
  let main; try { [main] = await wvPages([city]); } catch (e) { if (hit) return hit; throw e; } // offline: an old guide beats none
  if (!main) { const r = { at: Date.now(), v: 2, list: [], none: true }; store.set(k, r); return r; }
  let list = wvListings(main.text, main.title);
  // Big cities keep their listings in district articles: City/District
  const esc2 = main.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const subs = [...new Set([...main.text.matchAll(new RegExp('\\[\\[(' + esc2 + '/[^\\]|#]+)', 'g'))].map(x => x[1].trim()))].slice(0, 40);
  for (let i = 0; i < subs.length; i += 20) { try { for (const p of await wvPages(subs.slice(i, i + 20))) list.push(...wvListings(p.text, p.title)); } catch {} }
  const seen = new Set(); list = list.filter(x => { const key = x.type + x.name.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; });
  const r = { at: Date.now(), v: 2, title: main.title, list };
  try { store.set(k, r); } catch {}
  return r;
}
const dCities = () => [...new Set([trip.place, ...store.get('dcity:' + trip.id, [])].map(s => String(s || '').trim()).filter(Boolean))];
function dLoad(city) {
  const was = dState[city]; if (was && (!was.err || Date.now() - was.at < 3e4)) return; // after a failure wait: every redraw comes through here
  dState[city] = { loading: true };
  wvCity(city).then(r => { dState[city] = r; }, () => { dState[city] = { err: true, at: Date.now() }; }).then(() => { if (view === 'discover') render(true); });
}
// ---- pictures. Each card starts as a gradient made from its title (`art`); a small photo (250 px, kept on the phone in Cache Storage
// 'wp-img', so it's there offline) fades in over it, then the sharp one (500 px). Wikimedia only serves fixed widths: 250, 500, 960…
// Same title, same colours: a hash of its first, middle and last letter (in that order) and its length
function artHash(t) {
  const c = [...String(t || '').toLowerCase().normalize('NFKC')].filter(x => /[\p{L}\p{N}]/u.test(x)); let h = c.length || 1;
  for (const x of [c[0], c[c.length >> 1], c[c.length - 1]]) { h = Math.imul(h ^ (x ? x.codePointAt(0) : 7), 0x9E3779B1); h ^= h >>> 15; }
  h = Math.imul(h, 0x85EBCA6B); return (h ^ h >>> 13) >>> 0;
}
function artStyle(t) {
  const h = artHash(t), a = h % 360, p = (s, lo, hi) => lo + (h >>> s & 31) / 31 * (hi - lo) | 0;
  return `--a:${a};--b:${(a + 180) % 360};--c:${(a + 35 + (h >>> 9 & 31)) % 360};--d:${(a + 215 + (h >>> 14 & 31)) % 360};--p:${p(4, 0, 35)}% ${p(8, 0, 40)}%;--q:${p(12, 70, 100)}% ${p(16, 55, 100)}%;--r:${p(20, 60, 100)}% ${p(24, 0, 30)}%;--s:${p(27, 0, 45)}% ${p(10, 75, 100)}%`;
}
// The big faded drawing behind the title: something from the name, else the first thing the description mentions, else the kind of place
function glyphOf(name, text, kind) {
  const n = String(name || ''), t = String(text || ''); let best = '', at = 1e9;
  const vague = g => g === 'footprints' || g === 'utensils', nm = GLYPH_RULES.find(([, re]) => re.test(n)); if (nm && !vague(nm[0])) return nm[0]; // "alley" or "restaurant": the description may know more
  for (const [g, re] of GLYPH_RULES) { const m = re.exec(t), i = m ? m.index + (vague(g) ? 1e6 : 0) : 1e9; if (i < at) { at = i; best = g; } }
  return (best && !vague(best) ? best : nm && nm[0] || best) || GLYPH_KIND[kind] || 'map-pin';
}
const glyphHTML = (name, text, kind) => `<svg class="gly" viewBox="0 0 24 24" aria-hidden="true" style="rotate:${(artHash(name) >>> 5) % 2 ? '' : '-'}${10 + (artHash(name) >>> 11) % 12}deg">${GLYPH[glyphOf(name, text, kind)]}</svg>`;
const IMGC = 'wp-img', imgKey = f => 'https://waypoko.invalid/img/' + encodeURIComponent(f.replace(/_/g, ' '));
const IMG = { urls: new Map(), wait: [], t: 0, stop: 0, pre: false };
// Addresses of the small and the sharp version, asked for up to 50 files at a time
function imgUrls(f) {
  if (IMG.urls.has(f)) return Promise.resolve(IMG.urls.get(f));
  return new Promise((res, rej) => { IMG.wait.push({ f, res, rej }); if (!IMG.t) IMG.t = setTimeout(imgAsk, 60); });
}
async function imgAsk() {
  IMG.t = 0; const l = IMG.wait.splice(0), fs = [...new Set(l.map(w => w.f))];
  try {
    for (let i = 0; i < fs.length; i += 50) {
      const part = fs.slice(i, i + 50), nm = s => s.replace(/_/g, ' ').replace(/^File:/i, '').trim(), j = await (await fetch(wvApi({ action: 'query', prop: 'imageinfo', iiprop: 'url', iiurlwidth: '250', titles: part.map(f => 'File:' + f).join('|') }))).json();
      const got = new Map(((j.query && j.query.pages) || []).filter(p => p.imageinfo).map(p => { const n = p.imageinfo[0], lo = (n.thumburl || n.url || '').split('?')[0]; return [nm(p.title), { lo, hi: ((n.responsiveUrls || {})['2'] || lo).split('?')[0] }]; }));
      const norm = new Map(((j.query && j.query.normalized) || []).map(x => [nm(x.from), nm(x.to)]));
      for (const f of part) { const k = nm(f); IMG.urls.set(f, got.get(k) || got.get(norm.get(k)) || got.get(k[0].toUpperCase() + k.slice(1)) || null); }
    }
    l.forEach(w => w.res(IMG.urls.get(w.f)));
  } catch (e) { l.forEach(w => w.rej(e)); }
}
const imgCache = () => window.caches ? caches.open(IMGC).catch(() => null) : Promise.resolve(null);
// The small photo: from the phone, else fetched and kept. null = Commons doesn't have it
async function imgSmall(f, c) {
  const hit = c && await c.match(imgKey(f)); if (hit) return hit.blob();
  if (navigator.onLine === false || Date.now() < IMG.stop) throw new Error('offline');
  const u = await imgUrls(f); if (!u || !u.lo) return null;
  const r = await fetch(u.lo); if (!r.ok) { if (r.status === 429) IMG.stop = Date.now() + 1e3 * Math.max(15, +r.headers.get('retry-after') || 0); throw new Error('img ' + r.status); }
  const b = await r.blob(); if (c) c.put(imgKey(f), new Response(b, { headers: { 'content-type': b.type } })).catch(() => {}); return b;
}
function imgShow(el, src, cls) {
  return new Promise(res => { const im = new Image(); im.alt = ''; im.className = cls; im.decoding = 'async'; im.onload = () => { el.append(im); im.decode().catch(() => {}).then(() => requestAnimationFrame(() => { im.classList.add('on'); res(true); })); }; im.onerror = () => res(false); im.src = src; });
}
async function imgFill(el) {
  const f = el.dataset.img, c = await imgCache(); let b;
  try { b = await imgSmall(f, c); } catch { el.closest('.dcard')?.classList.add('na'); delete el.dataset.on; return; } // tried again at the next drawing
  if (!b) return void el.closest('.dcard')?.classList.add('na');
  const u = URL.createObjectURL(b); await imgShow(el, u, 'lo'); URL.revokeObjectURL(u); el.closest('.dcard')?.classList.remove('na');
  if (navigator.onLine === false || navigator.connection && navigator.connection.saveData || !el.isConnected) return;
  try { const s = await imgUrls(f); if (s && s.hi && s.hi !== s.lo) await imgShow(el, s.hi, 'hi'); } catch {}
}
let imgIO = null;
function imgHydrate() {
  if (view !== 'discover') return;
  imgIO ||= new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { imgIO.unobserve(e.target); if (e.target.dataset.img) imgFill(e.target); } }), { root: $('#mpbody'), rootMargin: '500px 0px' });
  document.querySelectorAll('.art[data-img]:not([data-on])').forEach(el => { el.dataset.on = 1; imgIO.observe(el); });
  if (!IMG.pre) { IMG.pre = true; setTimeout(imgAhead, 4000); }
}
// While Discover is open: the small photos of the rest of this city's guide, one at a time, so they're there offline (about 3 MB a city)
async function imgAhead() {
  const c = await imgCache(), city = dCity, st = dState[city]; let miss = 0;
  if (c && st && st.list && !(navigator.connection && navigator.connection.saveData)) {
    const have = new Set((await c.keys()).map(r => r.url)), order = [dTab, ...Object.keys(DK).filter(k => k !== dTab)];
    const todo = order.flatMap(t => st.list.filter(y => y.type === t && y.img).slice(0, 60)).slice(0, 240);
    if (navigator.onLine !== false) await Promise.all(todo.filter(x => !have.has(imgKey(x.img))).map(x => imgUrls(x.img))).catch(() => {}); // all the addresses in a few requests
    for (const x of todo) {
      if (view !== 'discover' || dCity !== city || document.hidden || Date.now() < IMG.stop || miss > 4) break;
      if (have.has(imgKey(x.img)) || IMG.urls.get(x.img) === null) continue;
      if (dragging()) { await new Promise(r => setTimeout(r, 1000)); continue; }
      try { await imgSmall(x.img, c); } catch { miss++; } await new Promise(r => setTimeout(r, 350));
    }
    const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - 900))) await c.delete(k); // oldest first
  }
  IMG.pre = false;
}
function dCard(x, i) {
  const near = userPos && x.lat != null ? distM(userPos, x) : null;
  const meta = [x.area, near != null ? (near < 1000 ? Math.round(near / 10) * 10 + ' m' : (near / 1000).toFixed(1) + ' km') : '', x.price].filter(Boolean).map(esc).join(' · ');
  return `<button class="dcard${x.img ? '' : ' na'}" data-dpick="${i}"><span class="art" style="${artStyle(x.name)}"${x.img ? ` data-img="${esc(x.img)}"` : ''}>${glyphHTML(x.name, x.alt + ' ' + x.txt, x.type)}<b>${esc(x.name)}</b></span><span class="dtx"><b class="dnm">${esc(x.name)}</b>${x.alt ? `<span class="small muted">${esc(x.alt)}</span>` : ''}${meta ? `<span class="small muted">${meta}</span>` : ''}${x.txt ? `<span class="dtxt">${esc(x.txt)}</span>` : ''}${x.hours ? `<span class="small">${ico('cal', 'xs')} ${esc(x.hours)}</span>` : ''}</span></button>`;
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
  dLoad(dCity); setTimeout(imgHydrate, 0);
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
  mapShow(); location.hash = 'map';
  setTimeout(() => { const q = $('#mq'); if (q) { q.value = x.name + ', ' + dCity; mSearch(q.value); q.focus(); } }, 120);
}
function dAddCity() {
  openSheet('Add a city', `<form class="fm" data-form="dcity"><label>City or area<input name="c" required placeholder="Osaka" autocomplete="off"></label><div class="btns"><button class="btn tonal">Add</button></div></form>`);
  setTimeout(() => $('#sheet [name=c]')?.focus(), 60);
}
