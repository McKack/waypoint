// ============ MAP: the home view ============
// A full-screen map of the trip (stays, plans, places of interest) with a panel over it that holds the trip overview
// or the selected place. In the app it's Google's native map (native.js NMap); without a Maps key, or with no
// connection and a saved offline map (offline.js OMap), it's the fallback below: Leaflet with OpenStreetMap's tiles.
// Search as you type: Photon (komoot, OpenStreetMap data, built for autocomplete; Nominatim's policy forbids that).
// Details on selection, reverse lookups and placing existing entries: Nominatim through osm() (max 1 request a second).
const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
let bigMap = null, mLayer = null, userLayer = null, routeLayer = null, userPos = null, mMoved = false;
let mapSnap = ['closed', 'hidden'].includes(store.get('mSnap', 'open')) ? 'closed' : 'open', mSel = null, mGo = null, mFly = null, mFor = null, mFilter = store.get('mFilter', 'all') === 'place' ? 'fav' : store.get('mFilter', 'all');
let mq = '', mState = null, mOpen = false, mList = [], mAbort = null, mT = null;
let mSnap = mapSnap, mSnapBack = null, panelKey = '';

async function leaflet() {
  if (!document.querySelector('link[href="vendor/leaflet.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'vendor/leaflet.css'; document.head.append(l); }
  await loadScript('vendor/leaflet.js');
}
// Map styles: 'std' = OpenStreetMap's standard tiles. 'jp' = GSI (Japan's mapping agency):
// free, no key, Japanese labels like the signs, very detailed in Japan. Credit required (出典：国土地理院).
const GSI_TILES = 'https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png';
const GSI_ATTR = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">地理院タイル</a> (出典：国土地理院) · ';
const inJapan = () => trip.tz === 'Asia/Tokyo' || /^ja/.test(trip.lang || '');
const STYLE_NAME = { std: 'Standard map', jp: 'Japanese map (GSI): labels as on the signs', google: 'Google map' };
// In the Android app with a Maps SDK key (nGMap), 'google' is Google's native map: free, and the default there.
const nativeGoogle = () => NATIVE && nGMap;
// The app shows only Google's map; the web map (Leaflet, OpenStreetMap) remains as a fallback if the app has no key.
const mapStyles = () => nativeGoogle() ? ['google'] : ['std', ...(inJapan() ? ['jp'] : [])];
const mapStyle = () => { const s = store.get('mapStyle', nativeGoogle() ? 'google' : 'std'); return mapStyles().includes(s) ? s : mapStyles()[0]; };
let nMapBad = false; // Google's map didn't start: use the standard map until the app restarts, don't try again and again
const useNative = (st = mapStyle()) => st === 'google' && !nMapBad && nativeGoogle();
function wpTiles(style = mapStyle()) {
  const T = L.TileLayer.extend({
    createTile(c, done) {
      const img = document.createElement('img'); img.alt = ''; img.setAttribute('role', 'presentation');
      const t = u => L.Util.template(u, { z: c.z, x: c.x, y: c.y });
      const srcs = style === 'jp' && c.z >= 5 && c.z <= 18 ? [t(GSI_TILES), t(OSM_TILES)] : [t(OSM_TILES)];
      let i = 0;
      img.onload = () => done(null, img);
      img.onerror = () => { i++; img.src = i < srcs.length ? srcs[i] : (img.onerror = null, BLANK); };
      img.src = srcs[0];
      return img;
    }
  });
  return new T('', { maxZoom: 19, maxNativeZoom: 18, attribution: (style === 'jp' ? GSI_ATTR : '') + TILE_ATTR });
}
let tileLayer = null;
async function setMapStyle(st, quiet) {
  if (bigMap && (bigMap.offline || !!bigMap.native !== useNative(st))) { // switching between Google's native map and the web map: rebuild it in place
    store.set('mapStyle', st); await rebuildMap();
      if (!quiet) toast(STYLE_NAME[st]); return;
  }
  store.set('mapStyle', st); if (!bigMap) return;
  if (tileLayer) bigMap.removeLayer(tileLayer); tileLayer = wpTiles(st).addTo(bigMap); tileLayer.bringToBack();
  if (!quiet) toast(STYLE_NAME[st]);
}
const nextMapStyle = () => { const l = mapStyles(); return l[(l.indexOf(mapStyle()) + 1) % l.length]; };

// ---- geometry and place helpers
const hasLL = x => x && x.lat != null && x.lng != null && x.lat !== '' && Number.isFinite(+x.lat) && Number.isFinite(+x.lng);
function distM(a, b) { const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r; const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2; return 2 * 6371e3 * Math.asin(Math.sqrt(h)); }
const kmTxt = m => m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : m < 9500 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000).toLocaleString('en')} km`;
const origin = () => userPos && Date.now() - userPos.at < 15 * 6e4 ? { lat: userPos.lat, lng: userPos.lng, you: true } : bigMap ? (c => ({ lat: c.lat, lng: c.lng }))(bigMap.getCenter()) : null;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const MAPCATS = ['stay', 'plan', 'place'];
const favs = () => items.filter(x => isSaved(x) && hasLL(x));
const mapped = () => items.filter(x => hasLL(x) && MAPCATS.includes(x.cat));
const unmapped = () => items.filter(x => MAPCATS.includes(x.cat) && !hasLL(x));
const placeOf = x => ({ name: x.name || 'Place', lat: +x.lat, lng: +x.lng, addr: x.addr || x.place || '', addrLocal: x.addrLocal || '', local: x.local || '', area: x.area || '', sub: x.area || cap(CATS[x.cat].one), osm: x.osm || '', itemId: x.id });
const matchItem = pl => pl && items.find(x => (pl.itemId && x.id === pl.itemId) || (pl.osm && x.osm === pl.osm && hasLL(x)) || (hasLL(x) && x.name === pl.name && distM({ lat: +x.lat, lng: +x.lng }, pl) < 80));
const osmPath = k => ({ N: 'node', W: 'way', R: 'relation' }[k[0]] || 'node') + '/' + k.slice(1);
function onToday(x, now) {
  const n = norm(x);
  if (x.cat === 'stay') return n.i <= now + 864e5 && now < n.o;
  if (x.cat === 'plan') return x.date === ymd(now, trip.tz);
  return false;
}
function shown() {
  const now = Date.now();
  return mapped().filter(x => mFilter === 'all' || (mFilter === 'fav' || mFilter === 'place' ? isSaved(x) : mFilter === 'today' ? onToday(x, now) : x.cat === mFilter));
}
function photonPlace(f) {
  const p = f.properties || {}, c = (f.geometry && f.geometry.coordinates) || [], lng = +c[0], lat = +c[1];
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const street = [p.street, p.housenumber].filter(Boolean).join(' '), name = p.name || street || p.city;
  if (!name) return null;
  const kind = p.osm_value && !['yes', 'house', 'residential', 'unclassified'].includes(p.osm_value) ? p.osm_value.replace(/_/g, ' ') : '';
  const area = [p.district || p.locality, p.city || p.county || p.state].filter((v, i, a) => v && v !== name && a.indexOf(v) === i).join(', ');
  return { name, lat, lng, area, sub: [cap(kind), area].filter(Boolean).join(' · '), addr: [p.name ? street : '', area, p.postcode].filter(Boolean).join(', '), osm: p.osm_type && p.osm_id ? p.osm_type + p.osm_id : '' };
}

// ---- view
const FILTERS = [['all', 'All'], ['today', 'Today'], ['stay', 'Stays'], ['plan', 'Plans'], ['fav', 'Places']];
// The menu behind the filter button: what's on the map, then the map itself, then the panel (computers)
const F_ICON = { all: 'layers', today: 'day', stay: 'bed', plan: 'ticket', fav: 'star' };
function menuHTML() {
  const n = k => { const was = mFilter; mFilter = k; const c = shown().length; mFilter = was; return c; }, st = mapStyles();
  const row = (attr, icon, label, on, extra = '') => `<button class="mm" ${attr}${on == null ? '' : ` role="menuitemradio" aria-checked="${on}"`}>${ico(icon, 's')}<span>${label}</span>${extra}${on ? ico('check', 's') : ''}</button>`;
  return `<h3>Show on the map</h3>${FILTERS.map(([k, l]) => row(`data-mfilter="${k}"`, F_ICON[k], l, mFilter === k, `<i>${n(k)}</i>`)).join('')}
    <hr><h3>Map</h3>${row('data-mfit', 'expand', 'Fit the whole trip')}${st.length > 1 ? st.map(k => row(`data-mstyle="${k}"`, 'map', esc(STYLE_NAME[k]), mapStyle() === k)).join('') : ''}
    <hr><h3>${desk() ? 'Panel' : 'Drawer'}</h3>${row('data-mhide', 'cards', panelHidden() ? `Open the ${desk() ? 'panel' : 'drawer'}` : `Close the ${desk() ? 'panel' : 'drawer'}`)}`;
}
const menuOpen = () => { const m = $('#mmenu'); try { return !!m && m.matches(':popover-open'); } catch { return false; } };
function menuHide() { if (menuOpen()) $('#mmenu').hidePopover(); }
document.addEventListener('toggle', e => { if (e.target.id === 'mmenu') mapTouchArea(); }, true);
addEventListener('popstate', menuHide);
// Filled and placed next to its button as it opens (a popover: a tap anywhere else closes it)
document.addEventListener('beforetoggle', e => {
  if (e.target.id !== 'mmenu' || e.newState !== 'open') return; const m = e.target, b = $('#mfb').getBoundingClientRect();
  m.innerHTML = menuHTML(); m.style.right = innerWidth - b.left + 8 + 'px'; m.style.bottom = Math.max(12, innerHeight - b.bottom) + 'px'; m.style.maxHeight = b.bottom - 70 + 'px';
}, true);
const filterMark = () => { const b = $('#mfb'); if (b) b.classList.toggle('dot', mFilter !== 'all'); };
const GL = '<i class="gl" aria-hidden="true"><canvas></canvas></i>'; // drifting colour behind the glass (glassTo)
V.map = () => `<div class="mapv"><div id="bigmap" class="bigmap" role="application" aria-label="Trip map"></div>
  <div class="msearch">
    <form id="msform" class="mbox glass lg" role="search" autocomplete="off">${GL}${ico('search', 's')}<input id="mq" type="search" placeholder="Search places" value="${esc(mq)}" enterkeyhint="search" aria-label="Search places" aria-controls="mres"><button type="button" class="ib" data-mclear aria-label="Clear search"${mq ? '' : ' hidden'}>${ico('x', 's')}</button></form>
    <div id="mres" class="mres glass" hidden></div>
  </div>
  <div class="mside"><button class="ib glass lg" data-mlocate aria-label="Show my location">${GL}${ico('locate')}</button><button class="ib glass lg${mFilter === 'all' ? '' : ' dot'}" id="mfb" popovertarget="mmenu" aria-label="Filters and map options" aria-haspopup="menu">${GL}${ico('sliders')}</button></div><div id="mmenu" class="glass" popover role="menu" aria-label="Filters and map options"></div>
  <section class="mpanel anim" id="mpanel" aria-label="Trip panel">${GL}<div class="mgrab" data-mgrab role="button" tabindex="0" aria-label="Open or close the drawer"></div><div class="mpbody" id="mpbody"></div></section>
</div>`;

// ---- panel (overview or a place)
// Redrawing the content under a finger cancels its touch, so while the panel is being dragged a redraw waits for the
// end of the drag; a redraw that would give the same HTML is skipped.
let mDrag = false, mDragAt = 0, mPanelLater = false, mPanelHTML = '';
// A drag whose finger-up never arrived (the map plugin can swallow it) must not hold the drawer's content back
const dragging = () => { if (mDrag && performance.now() - mDragAt > 900) { mDrag = false; $('.mside')?.classList.remove('drag'); } return mDrag; };
// The same page again with small changes (a minute passed, one entry was edited): only the parts whose HTML changed are
// swapped, so the rest keeps its layout and its scroll position. Each container remembers the HTML and element of each child.
// Not for Settings and other pages with form controls, which must go back to what the HTML says.
const PATCHED = new Set(['map', 'plan', 'discover']);
const patchParse = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content; };
const patchNote = (box, html) => { const src = [...patchParse(html).children].map(n => n.outerHTML), live = [...box.children]; box.wpKids = src.length === live.length ? live.map((node, i) => ({ node, html: src[i] })) : null; };
const patchText = n => [...n.childNodes].some(c => c.nodeType === 3 && c.data.trim()); // text between the elements isn't tracked
function patchKids(box, html) {
  const doc = patchParse(html), next = [...doc.children], old = patchText(doc) ? null : box.wpKids;
  const at = o => { let n = o.node; while (n && n.parentElement !== box) n = n.parentElement; return n; }; // a chip row gets a wrapper (hsEnhance)
  if (!old || !old.length || !next.length || old.some(o => !at(o))) { box.innerHTML = html; return patchNote(box, html); }
  const src = next.map(n => n.outerHTML); let a = 0, z = 0;
  while (a < old.length && a < next.length && old[a].html === src[a]) a++;
  while (z < old.length - a && z < next.length - a && old[old.length - 1 - z].html === src[next.length - 1 - z]) z++;
  const kids = old.slice(0, a), before = z ? at(old[old.length - z]) : null, out = old.slice(a, old.length - z), into = next.slice(a, next.length - z);
  into.forEach((n, i) => {
    const o = out[i], live = o && out.length === into.length ? at(o) : null;
    if (live && live === o.node && n.children.length > 2 && !patchText(n) && n.cloneNode(false).outerHTML === live.cloneNode(false).outerHTML) { if (!live.wpKids) patchNote(live, patchParse(o.html).firstElementChild.innerHTML); patchKids(live, n.innerHTML); kids.push({ node: live, html: src[a + i] }); }
    else { if (live) live.replaceWith(n); else box.insertBefore(n, before); kids.push({ node: n, html: src[a + i] }); }
  });
  if (out.length !== into.length) out.forEach(o => { const n = at(o); if (n) n.remove(); });
  box.wpKids = [...kids, ...old.slice(old.length - z)];
}
function renderPanel() {
  const b = $('#mpbody'); if (!b) return;
  if (dragging()) { mPanelLater = true; setTimeout(() => { if (mPanelLater && !dragging()) { mPanelLater = false; renderPanel(); } }, 1000); return; }
  snapLabel();
  let key, html;
  if (view !== 'map') { key = 'v:' + view; html = V[view](model()); }
  else {
    const forIt = mFor && items.find(i => i.id === mFor);
    if (mFor && !forIt) mFor = null;
    key = mFor ? 'for:' + mFor + (mSel ? ':' + mSel.lat + ',' + mSel.lng : '') : mSel ? 'pl:' + mSel.lat + ',' + mSel.lng : 'ov';
    html = (forIt ? `<div class="warnbox mfor" style="margin-top:0">${ico('pin', 's')}<span style="flex:1">Choose the spot for “${esc(forIt.name)}”: search above, or tap the map.</span><button class="btn plain" data-mforx>Cancel</button></div>` : '')
      + (mSel ? placeCardHTML(mSel) : forIt ? '' : overviewHTML(model()));
  }
  if (html === mPanelHTML && key === panelKey && b.childElementCount) return;
  const same = key === panelKey; mPanelHTML = html;
  if (!same && b.scrollTop) b.scrollTop = 0; // before the change: after it, this would force a layout
  b.classList.toggle('page', view !== 'map'); if (b.dataset.view !== view) b.dataset.view = view;
  if (same && PATCHED.has(view)) { const st = b.scrollTop; patchKids(b, html); tapFlush(); if (b.scrollTop !== st) b.scrollTop = st; }
  else { const st = same ? b.scrollTop : 0; b.innerHTML = html; b.wpKids = null; if (PATCHED.has(view)) patchNote(b, html); tapFlush(); if (st) b.scrollTop = st; }
  panelKey = key;
  if (view === 'narita') { const svg = b.querySelector('#plan svg'); if (svg) { pz = panzoom(svg); markPlan(svg); } }
}
const deskMQ = matchMedia('(min-width: 900px)'), desk = () => deskMQ.matches;
deskMQ.addEventListener('change', () => { if (bigMap) { setSnap(mSnap, false); applySide(); } });
// Hiding the panel: on phones the closed drawer leaves only the handle; on desktop the sidebar collapses (store mSideHide).
const panelHidden = () => desk() ? store.get('mSideHide', false) : mSnap === 'closed';
function applySide() {
  const h = panelHidden(); document.documentElement.classList.toggle('mhide', h);
  if (bigMap) setTimeout(() => bigMap && bigMap.invalidateSize(), 60);
}
function togglePanel(show = panelHidden()) {
  if (desk()) { store.set('mSideHide', !show); applySide(); }
  else setSnap(show ? 'open' : 'closed');
}
// Space the bottom nav takes, measured from its layout (not its position: it slides away on scroll, and that mustn't change the panel)
const navSpace = () => measure().navH;
// The drawer has two states: closed (just its handle) or open (the whole page). Nothing in between (owner's rule)
function snapPx(s) {
  const { H, navH, top } = measure();
  return Math.round(s === 'closed' ? navH + 40 : H - top);
}
// How much of the map counts as covered from below: always the closed drawer, so the map doesn't shift when it opens and closes
const mapPad = () => snapPx('closed');
// What the closed drawer says
function snapLabel() {
  const g = $('[data-mgrab]'), f = view === 'map' && mFor && items.find(i => i.id === mFor); if (!g) return;
  const t = f && !mSel ? 'Choose the spot for ' + f.name : 'Show ' + (view === 'map' && mSel ? mSel.name || 'place' : TITLES[view]); if (g.dataset.t !== t) g.dataset.t = t;
}
// Bring the map itself forward: close the drawer on the home view
function mapShow() { mapSnap = 'closed'; mSnapBack = null; if (view === 'map') setSnap('closed'); }
// The sizes a drag needs, measured once and kept until the window changes size: measuring during a drag forces a layout every frame
let snapM = null, phNow = 240; // phNow: how much of the panel shows, px
function measure() {
  if (snapM) return snapM;
  const nav = $('nav.bar'), sb = $('.msearch'), ch = sb && sb.querySelector('.mbox'), side = $('.mside');
  const navH = nav ? nav.offsetHeight + (parseFloat(getComputedStyle(nav).bottom) || 0) : 90, sBottom = sb ? sb.offsetTop + (ch ? ch.offsetTop + ch.offsetHeight : sb.offsetHeight) : 180;
  const m = { H: innerHeight, navH, top: ($('#top')?.offsetHeight || 60) + 4, sBottom, sideH: side ? side.offsetHeight : 200 };
  return nav && nav.offsetHeight ? snapM = m : m;
}
addEventListener('resize', () => { snapM = null; });
// The panel is always full height and slides with a transform (cheap: no layout while dragging). Its content gets extra
// bottom padding for the part that's below the screen, so everything can still be scrolled into view at any snap.
function setSnap(s, anim = true) {
  mSnap = s; if (view === 'map') store.set('mSnap', s); snapM = null;
  const p = $('#mpanel'); if (!p) return;
  const h = snapPx(s), F = snapPx('full'), side = $('.mside');
  p.classList.toggle('anim', anim); p.dataset.snap = s; const g = p.querySelector('[data-mgrab]'); if (g) g.setAttribute('aria-expanded', s === 'open');
  if (desk()) { p.style.height = ''; p.style.translate = ''; }
  else { p.style.height = F + 'px'; slide(h); }
  if (side) side.style.translate = desk() ? '' : `0 ${-h}px`;
  phNow = h; panelChrome(h); mapTouchArea(h); glassTo();
  // --ph only where it's used: on the root it would restyle the whole page at every snap
  if (!document.documentElement.classList.contains('nmap')) for (const el of [$('#bigmap'), side]) if (el) el.style.setProperty('--ph', h + 'px');
  const body = $('#mpbody'), pb = desk() ? '' : (navSpace() + 84 + F - h) + 'px'; if (body && body.style.paddingBottom !== pb) body.style.paddingBottom = pb;
  if (body && body.wpCheck) body.wpCheck();
  applySide();
}
// Changing page: the drawer drops away, the new page is put in, and it comes back up (phones; desktop swaps in place)
let swapT = 0;
function pageSwap(snap, put) {
  const p = $('#mpanel'); mDrag = false; mPanelLater = false;
  const to = () => setSnap(typeof snap === 'function' ? snap() : snap);
  if (!p || desk() || matchMedia('(prefers-reduced-motion: reduce)').matches) { put(); return to(); }
  clearTimeout(swapT); p.classList.add('anim', 'swap'); p.style.translate = `0 ${snapPx('full') + 40}px`;
  swapT = setTimeout(() => { try { put(); } finally { p.classList.remove('swap'); requestAnimationFrame(to); } }, 160);
}
const slide = h => { const p = $('#mpanel'); if (p) p.style.translate = `0 ${Math.max(0, snapPx('full') - h)}px`; };
// App map: only touches that start where the map is actually visible go through the map plugin; the drawer, the bars and
// the search area get their touches straight away, so they scroll natively (patch in scripts/patch-maps.js)
let nTouch = false;
function mapTouchArea(h = snapPx(mSnap)) {
  if (!bigMap || !(bigMap instanceof NMap)) return;
  let r;
  if ($('#photo').open || menuOpen()) r = { left: 0, top: 0, right: 0, bottom: 0 }; // the open photo and menu get every finger: pinching, and a tap beside the menu closes it
  else if (desk()) { const p = $('#mpanel'); r = { left: p && !panelHidden() ? p.getBoundingClientRect().right : 0, top: 0, right: innerWidth, bottom: innerHeight }; }
  else {
    const sb = $('.msearch'), tb = $('#top'), off = document.documentElement.classList.contains('msearch-off');
    const top = Math.max(tb ? tb.offsetTop + tb.offsetHeight : 0, !off && sb ? measure().sBottom : 0), bottom = innerHeight - h;
    r = bottom > top + 20 ? { left: 0, top, right: innerWidth, bottom } : { left: 0, top: 0, right: 0, bottom: 0 };
  }
  const pl = nPlug('CapacitorGoogleMaps'); if (!pl) return;
  pl.setTouchArea(r).then(() => { nTouch = true; }).catch(() => { nTouch = false; });
}
// As the panel grows, what floats over the map gets out of its way: the side buttons fade once they'd reach the search bar,
// and the search bar slides up out of sight once the panel would cover them
const SIDE_UP = 78; // the map buttons sit this far above the drawer, leaving room for the Travel Agent (views.css, .mside)
function panelChrome(h) {
  const de = document.documentElement; if (desk()) { de.classList.remove('mside-off', 'msearch-off'); return; }
  const { H, sBottom, sideH } = measure(), top = H - h, put = (c, on) => { if (de.classList.contains(c) !== on) de.classList.toggle(c, on); };
  put('mside-off', top - SIDE_UP - sideH < sBottom + 8); put('msearch-off', top < sBottom + 12);
}
// The panel drags from its handle, and from anywhere on its content like a bottom sheet: swiping up grows it until it's
// full, swiping down at the top of the content shrinks it. Otherwise the content scrolls; sideways swipes go to chip rows.
function attachPanelDrag() {
  const p = $('#mpanel'), g = p && p.querySelector('[data-mgrab]'), body = $('#mpbody'); if (!g) return;
  let y0 = null, h0 = 0, moved = false, cur = 0, raf = 0, lim = null, vy = 0, ly = 0, lt = 0;
  const shown = () => innerHeight - p.getBoundingClientRect().top; // how much of the panel is on screen
  const start = y => {
    snapM = null; y0 = ly = y; h0 = cur = shown(); lt = performance.now(); vy = 0; moved = false; mDrag = true; mDragAt = performance.now(); p.classList.remove('anim'); $('.mside')?.classList.add('drag');
    lim = [snapPx('closed') * .9, snapPx('open')];
  };
  // Pointer and touch moves only record the height; one animation frame applies it (panel and side buttons by transform)
  const sd = $('.mside'), frame = () => { raf = 0; if (p.dataset.snap === 'closed') p.dataset.snap = 'drag'; slide(cur); if (sd && !document.documentElement.classList.contains('mside-off')) sd.style.translate = `0 ${-cur}px`; panelChrome(cur); };
  const move = y => {
    const dy = y - y0, now = performance.now(); mDragAt = now; if (Math.abs(dy) > 5) moved = true;
    if (now > lt) { vy = .6 * (y - ly) / (now - lt) + .4 * vy; ly = y; lt = now; } // recent speed, px/ms
    if (!moved) return;
    cur = Math.max(lim[0], Math.min(lim[1], h0 - dy)); if (!raf) raf = requestAnimationFrame(frame);
  };
  const end = (y, tap) => {
    if (y0 == null) return; const dy = y - y0, v = performance.now() - lt > 120 ? 0 : vy; y0 = null;
    if (raf) { cancelAnimationFrame(raf); raf = 0; frame(); } $('.mside')?.classList.remove('drag');
    mDrag = false; if (mPanelLater) { mPanelLater = false; setTimeout(renderPanel, 340); }
    if (!moved) { p.classList.add('anim'); return tap ? setSnap(mSnap === 'closed' ? 'open' : 'closed') : setSnap(mSnap); }
    // a flick, or a clear pull, goes to the other state; anything less falls back
    const s = v < -.35 ? 'open' : v > .35 ? 'closed' : dy < -60 ? 'open' : dy > 60 ? 'closed' : mSnap;
    setSnap(s);
  };
  g.addEventListener('pointerdown', e => { start(e.clientY); g.setPointerCapture(e.pointerId); });
  g.addEventListener('pointermove', e => { if (y0 != null) move(e.clientY); });
  g.addEventListener('pointerup', e => end(e.clientY, true)); g.addEventListener('pointercancel', e => end(e.clientY, false));
  g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSnap(mSnap === 'closed' ? 'open' : 'closed'); } });
  if (!body) return;
  // Touch on the content: decide once the finger has moved 8 px whether this is a panel drag, a scroll or a sideways swipe.
  // In the app with the Google map, the map plugin takes every touch first and hands it back to the page late, which
  // breaks the WebView's own scrolling; there the content is scrolled here (with a short glide after the finger lifts).
  let tx = 0, ty = 0, mode = '', st0 = 0, sv = 0, sy = 0, stt = 0, glide = 0;
  const own = () => document.documentElement.classList.contains('nmap') && !nTouch; // only if the map plugin can't pass touches on
  const stopGlide = () => { if (glide) cancelAnimationFrame(glide); glide = 0; };
  body.addEventListener('touchstart', e => {
    stopGlide(); if (desk() || e.touches.length > 1) return; const t = e.touches[0];
    tx = t.clientX; ty = sy = t.clientY; stt = performance.now(); sv = 0; st0 = body.scrollTop; mode = '';
  }, { passive: true });
  const onMove = e => {
    if (desk() || e.touches.length > 1) return; const t = e.touches[0], dx = t.clientX - tx, dy = t.clientY - ty;
    if (!mode) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy)) mode = 'x';
      else if (dy < 0 ? mSnap === 'closed' : body.scrollTop <= 0) { mode = 'drag'; start(ty); moved = true; }
      else { mode = 'scroll'; ty = t.clientY; st0 = body.scrollTop; }
    }
    if (mode === 'scroll' && own()) {
      e.preventDefault(); const now = performance.now();
      if (now > stt) { sv = .6 * (t.clientY - sy) / (now - stt) + .4 * sv; sy = t.clientY; stt = now; }
      const want = st0 - (t.clientY - ty);
      if (want < 0 && t.clientY > sy - 1 && body.scrollTop <= 0) { mode = 'drag'; start(t.clientY); moved = true; } // pulled past the top: move the panel
      else body.scrollTop = want;
    }
    if (mode === 'drag') { if (e.cancelable) e.preventDefault(); move(t.clientY); }
  };
  body.wpCheck = moveListener(body, onMove, () => own() || mSnap === 'closed' || body.scrollTop <= 0);
  const tend = e => {
    if (mode === 'drag') { const t = e.changedTouches[0]; end(t ? t.clientY : y0, false); }
    else if (mode === 'scroll' && own() && performance.now() - stt < 100 && Math.abs(sv) > .1) {
      let v = -sv, last = performance.now();
      const step = now => { const dt = Math.min(32, now - last); last = now; const b = body.scrollTop; body.scrollTop += v * dt; v *= Math.pow(.995, dt);
        glide = Math.abs(v) > .03 && body.scrollTop !== b ? requestAnimationFrame(step) : 0; };
      glide = requestAnimationFrame(step);
    }
    mode = '';
  };
  body.addEventListener('touchend', tend); body.addEventListener('touchcancel', tend);
}
addEventListener('resize', () => { if (view === 'map' && $('#mpanel')) setSnap(mSnap, false); });

// ---- search phrases: "near me", "nearby", "open now" and kinds of place ("ramen", "pharmacy", "konbini").
// Those go to Overpass (OpenStreetMap data, free, keyless) around you or the map centre, with opening hours.
const QKINDS = [
  [/\b(coffee|caf[eé]s?)\b/, 'Café', ['[amenity=cafe]']],
  [/\bramen\b/, 'Ramen', ['[amenity~"^(restaurant|fast_food)$"][cuisine~"ramen"]']],
  [/\bsushi\b/, 'Sushi', ['[amenity~"^(restaurant|fast_food)$"][cuisine~"sushi"]']],
  [/\b(izakaya|pubs?|bars?|drinks?)\b/, 'Bar', ['[amenity~"^(bar|pub|biergarten)$"]', '[amenity=restaurant][cuisine~"izakaya"]']],
  [/\b(restaurants?|food|eat|dinner|lunch|breakfast)\b/, 'Restaurant', ['[amenity~"^(restaurant|fast_food|food_court)$"]']],
  [/\b(konbini|convenience( stores?)?)\b/, 'Convenience store', ['[shop=convenience]']],
  [/\b(supermarkets?|grocer(y|ies))\b/, 'Supermarket', ['[shop=supermarket]']],
  [/\b(pharmac(y|ies)|drug ?stores?|chemists?)\b/, 'Pharmacy', ['[amenity=pharmacy]', '[shop=chemist]']],
  [/\b(atms?|cash( machine)?)\b/, 'ATM', ['[amenity=atm]', '[amenity=bank][atm=yes]']],
  [/\b(toilets?|restrooms?|bathrooms?|wc)\b/, 'Toilets', ['[amenity=toilets]']],
  [/\b(hospitals?|clinics?|doctors?)\b/, 'Medical', ['[amenity~"^(hospital|clinic|doctors)$"]']],
  [/\b(stations?|trains?|subway|metro)\b/, 'Station', ['[railway=station]']],
  [/\b(bakery|bakeries|bread)\b/, 'Bakery', ['[shop=bakery]']],
  [/\b(laundr(y|ies)|laundromat)\b/, 'Laundry', ['[shop~"^(laundry|dry_cleaning)$"]']],
  [/\b(temples?|shrines?)\b/, 'Temple or shrine', ['[amenity=place_of_worship][religion~"^(buddhist|shinto)$"]']],
  [/\b(museums?|galler(y|ies))\b/, 'Museum', ['[tourism~"^(museum|gallery)$"]']],
  [/\b(parks?)\b/, 'Park', ['[leisure=park]']],
  [/\b(hotels?|hostels?)\b/, 'Hotel', ['[tourism~"^(hotel|hostel|guest_house)$"]']],
  [/\b(lockers?|coin lockers?)\b/, 'Lockers', ['[amenity~"^(locker|luggage_locker)$"]']],
  [/\b(onsen|sento|bath ?houses?|hot springs?)\b/, 'Bath', ['[amenity=public_bath]', '[leisure=sauna]']],
  [/\b(shops?|shopping|stores?|malls?)\b/, 'Shop', ['[shop~"^(mall|department_store|clothes|gift|variety_store)$"]']]
];
function parseQ(q) {
  let t = ' ' + q.toLowerCase() + ' ';
  const near = /\b(near ?me|nearby|close ?by|around (me|here)|near here)\b/.test(t), open = /\b(open ?now|open right now|currently open|still open|open late)\b|^\s*open\b/.test(t);
  t = t.replace(/\b(near ?me|nearby|close ?by|around (me|here)|near here|open ?now|open right now|currently open|still open|open late|in the area)\b/g, ' ').replace(/^\s*open\b/, ' ').replace(/\b(a|an|the|some|find|where('?s| is)?|best|good|cheap)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const k = QKINDS.find(([re]) => re.test(t));
  const rest = k ? t.replace(k[0], ' ').replace(/\s+/g, ' ').trim() : t;
  return { near, open, kind: k ? k[1] : '', sel: k ? k[2] : null, text: rest };
}
// Opening hours ("Mo-Fr 09:00-18:00; Sa 10:00-17:00", "24/7", "11:00-15:00,17:00-23:00", "Su off") at the place's local time.
// Returns {open, until|from} or null when the hours are missing or too unusual to read.
const ODAYS = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
function hoursNow(oh, tz) {
  if (!oh) return null; oh = String(oh).trim();
  if (/^24\/7$/.test(oh)) return { open: true, until: '' };
  const now = new Date(), parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value]));
  const dow = ODAYS.indexOf(parts.weekday.slice(0, 2).toLowerCase()), mins = +parts.hour * 60 + +parts.minute;
  const days = {}; // day index → spans [[a,b]] in minutes (b may pass 24:00)
  for (let rule of oh.split(/\s*;\s*/)) {
    rule = rule.replace(/,?\s*PH( off)?\b/i, '').trim(); if (!rule) continue;
    const m = /^((?:[A-Za-z]{2}(?:-[A-Za-z]{2})?)(?:\s*,\s*[A-Za-z]{2}(?:-[A-Za-z]{2})?)*)?\s*(.*)$/.exec(rule); if (!m) return null;
    let ds = [0, 1, 2, 3, 4, 5, 6];
    if (m[1]) { ds = []; for (const g of m[1].split(/\s*,\s*/)) { const [a, b] = g.toLowerCase().split('-').map(x => ODAYS.indexOf(x)); if (a < 0 || (b != null && b < 0)) return null; for (let i = a; ; i = (i + 1) % 7) { ds.push(i); if (b == null || i === b) break; } } }
    const tm = m[2].trim();
    let spans = [];
    if (/^(off|closed)$/i.test(tm)) spans = [];
    else { for (const sp of tm.split(/\s*,\s*/)) { const x = /^(\d\d?):(\d\d)\s*-\s*(\d\d?):(\d\d)\+?$/.exec(sp); if (!x) return null; let a = +x[1] * 60 + +x[2], b = +x[3] * 60 + +x[4]; if (b <= a) b += 1440; spans.push([a, b]); } }
    for (const d of ds) days[d] = spans;
  }
  if (!Object.keys(days).length) return null;
  const hm2 = v => String(Math.floor(v / 60) % 24).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0');
  for (const [a, b] of days[dow] || []) if (mins >= a && mins < b) return { open: true, until: hm2(b) };
  for (const [a, b] of days[(dow + 6) % 7] || []) if (b > 1440 && mins < b - 1440) return { open: true, until: hm2(b) };
  const later = (days[dow] || []).filter(([a]) => a > mins).sort((x, y) => x[0] - y[0])[0];
  return { open: false, from: later ? hm2(later[0]) : '' };
}
const hoursTxt = h => !h ? '' : h.open ? (h.until ? `Open until ${h.until}` : 'Open 24 hours') : h.from ? `Closed · opens ${h.from}` : 'Closed today';
const rxq = s => s.replace(/[\\"]/g, '\\$&').replace(/[.*+?^${}()|[\]]/g, '\\$&');
const OVP = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
async function overpass(pq, o, signal) {
  const r = pq.near ? 1200 : 3000, at = `(around:${r},${o.lat.toFixed(5)},${o.lng.toFixed(5)})`;
  const sels = pq.sel ? pq.sel.map(x => x + (pq.text ? `["name"~"${rxq(pq.text)}",i]` : '')) : [`["name"~"${rxq(pq.text)}",i]`, `["brand"~"${rxq(pq.text)}",i]`, `["name:en"~"${rxq(pq.text)}",i]`];
  const ql = `[out:json][timeout:20];(${sels.map(x => `nwr${x}${at};`).join('')});out center tags 80;`;
  // Public Overpass servers (free, keyless, CORS): the main one first, then mirrors; the last one that answered goes first next time
  let j = null, hosts = OVP.slice(); const last = store.get('ovp', ''); if (hosts.includes(last)) hosts = [last, ...hosts.filter(h => h !== last)];
  for (const h of hosts) {
    if (signal.aborted) throw new DOMException('', 'AbortError');
    const ac = new AbortController(), stop = () => ac.abort(), tm = setTimeout(stop, 12000); signal.addEventListener('abort', stop);
    try { const res = await fetch(h, { method: 'POST', body: new URLSearchParams({ data: ql }), signal: ac.signal }); if (res.ok && /json/.test(res.headers.get('content-type') || '')) { j = await res.json(); store.set('ovp', h); break; } }
    catch (e) { if (signal.aborted) throw e; }
    finally { clearTimeout(tm); signal.removeEventListener('abort', stop); }
  }
  if (!j) throw new Error('overpass');
  const out = [];
  for (const e of j.elements || []) {
    const t = e.tags || {}, lat = e.lat ?? (e.center && e.center.lat), lng = e.lon ?? (e.center && e.center.lon), name = t['name:en'] || t.name || t.brand;
    if (!name || !Number.isFinite(lat)) continue;
    const h = hoursNow(t.opening_hours, trip.tz), kind = pq.kind || cap(String(t.amenity || t.shop || t.tourism || t.leisure || '').replace(/_/g, ' '));
    out.push({ name, local: t.name && t.name !== name ? t.name : '', lat, lng, osm: e.type[0].toUpperCase() + e.id, tags: t, hours: h,
      sub: kind, addr: [t['addr:street'] || t['addr:block_number'], t['addr:housenumber'], t['addr:city']].filter(Boolean).join(' ') });
  }
  return out;
}

// ---- search
// The query, then its first three, two and one words (only for text with spaces; a Japanese name has none)
const shorter = q => { const w = q.trim().split(/[\s,]+/).filter(Boolean), out = [q.trim()]; for (const n of [3, 2, 1]) if (w.length > n) out.push(w.slice(0, n).join(' ')); return [...new Set(out)]; };
// Photon (OSM data, no strict rate limit) for one place: first hit as { lat, lon, name, osm_type, osm_id }
const tripCentre = () => { const m = mapped(), s = m.find(x => x.cat === 'stay') || m[0]; return s ? { lat: +s.lat, lng: +s.lng } : null; };
async function photon1(q, near) {
  const p = new URLSearchParams({ q, limit: '1' }); if (!JP.test(q)) p.set('lang', 'en'); if (near) { p.set('lat', near.lat.toFixed(4)); p.set('lon', near.lng.toFixed(4)); }
  const r = await fetch('https://photon.komoot.io/api/?' + p); if (!r.ok) throw new Error('photon ' + r.status);
  const f = ((await r.json()).features || [])[0]; if (!f) return null;
  const [lon, lat] = f.geometry.coordinates, pr = f.properties || {};
  return { lat, lon, name: pr.name || '', osm_type: { N: 'node', W: 'way', R: 'relation' }[pr.osm_type] || '', osm_id: pr.osm_id };
}
function mRow(pl, i, o) {
  const it = matchItem(pl), d = o ? distM(o, pl) : null;
  return `<button class="li mr" data-mpick="${i}"><span class="tone${isSaved(it) ? ' fav' : ''}">${ico(isSaved(it) ? 'star' : it ? CATS[it.cat].icon : 'pin', 's')}</span><span><b>${esc(pl.name)}</b><span>${esc([pl.sub || pl.area || '', pl.hours ? hoursTxt(pl.hours) : ''].filter(Boolean).join(' · '))}</span></span>${d != null ? `<span class="small muted">${kmTxt(d)}</span>` : ''}</button>`;
}
function mShow() {
  const box = $('#mres'); if (!box) return;
  const o = origin(), from = o ? (o.you ? 'Closest to you first' : 'Closest to the map centre first') : '';
  mList = [];
  let head = '', foot = '';
  if (mq.trim().length >= 2 && mState) {
    mList = (mState.list || []).map(pl => ({ pl, d: o ? distM(o, pl) : 0 })).sort((a, b) => (b.pl.gsi ? 1 : 0) - (a.pl.gsi ? 1 : 0) || a.d - b.d).map(x => x.pl);
    head = mState.loading && !mList.length ? '<div class="mhint"><div class="spin"></div>Searching…</div>' : mState.err ? `<div class="mhint">${esc(mState.err)}</div>` : mList.length ? `<div class="mhint">${esc(mState.hint || from)}${mState.loading ? ' · searching…' : ''}</div>` : `<div class="mhint">${esc(mState.none || 'Nothing found. Try another spelling or a nearby landmark.')}</div>`;
    if (mState.ovp) foot = `<p class="fine">Places and opening hours: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> via <a href="https://overpass-api.de" target="_blank" rel="noopener">Overpass</a>. Hours can be out of date.</p>`;
    else if (mState.web) foot = `<p class="fine">Search by <a href="https://photon.komoot.io" target="_blank" rel="noopener">Photon</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>${mState.gsi ? ' · Addresses: <a href="https://www.gsi.go.jp/" target="_blank" rel="noopener">国土地理院</a>' : ''}</p>`;
  }
  const body = mList.map((pl, i) => mRow(pl, i, o)).join('');
  box.innerHTML = head + (body ? `<div class="list">${body}</div>` : '') + foot;
  box.hidden = !mOpen || !head; document.documentElement.classList.toggle('mfind', !box.hidden);
}
function mSearch(q) {
  mq = q; clearTimeout(mT); if (mAbort) mAbort.abort();
  const clr = $('[data-mclear]'); if (clr) clr.hidden = !q;
  const term = q.trim().toLowerCase();
  if (term.length < 2) { mState = null; return mShow(); }
  const local = () => mapped().filter(x => String(x.name || '').toLowerCase().includes(term) || String(x.area || '').toLowerCase().includes(term)).map(placeOf);
  mState = { loading: true, list: local() }; mOpen = true; mShow();
  const pq = parseQ(q);
  if (pq.near || pq.open || (pq.sel && !JP.test(q))) {
    if (pq.near && !(userPos && Date.now() - userPos.at < 15 * 6e4)) locate(true);
    mT = setTimeout(async () => {
      const ac = new AbortController(); mAbort = ac;
      if (pq.near) for (let i = 0; i < 20 && !(userPos && Date.now() - userPos.at < 15 * 6e4); i++) await new Promise(r => setTimeout(r, 150)); // give the location a moment
      const o = origin(); if (!o || (!pq.sel && !pq.text)) { mState = { list: [], none: pq.text || pq.sel ? 'Search needs the map to load first.' : 'Add what you’re looking for, like “ramen near me” or “pharmacy open now”.' }; return mShow(); }
      try {
        let list = await overpass(pq, o, ac.signal); if (ac.signal.aborted || q !== mq) return;
        const what = pq.kind ? pq.kind.toLowerCase() + (pq.text ? ` “${pq.text}”` : '') : `“${pq.text}”`, where = o.you ? 'near you' : 'near the map centre';
        let hint = `${cap(what)} ${where}, closest first`, none = `No ${what} found ${where}.`;
        if (pq.open) {
          const op = list.filter(p => p.hours && p.hours.open), unk = list.filter(p => !p.hours);
          if (op.length) { list = op; hint = `Open now, ${where}, closest first`; }
          else if (unk.length) { list = unk; hint = 'None listed as open now. These have no hours listed:'; }
          else { list = []; none = `Nothing ${where} is listed as open now.`; }
        }
        mState = { list, ovp: true, hint, none };
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        mState = { list: [], err: navigator.onLine === false ? 'You’re offline. Search needs a connection.' : 'The nearby search is busy. Try again in a moment.' };
      }
      mShow();
    }, 450);
    return;
  }
  mT = setTimeout(async () => {
    const o = origin(), ac = new AbortController(); mAbort = ac;
    const jq = JP.test(q), p = new URLSearchParams({ q: q.trim(), limit: '15' }); if (!jq) p.set('lang', 'en'); // Japanese query: keep local names
    const addrHit = jpAddr(q) ? gsi(q.trim()).catch(() => null) : null;
    if (o) { p.set('lat', o.lat.toFixed(5)); p.set('lon', o.lng.toFixed(5)); p.set('zoom', String(Math.round(bigMap ? bigMap.getZoom() : 12))); }
    try {
      // Too literal finds nothing: try the first three words, then two, then one
      let j = null, used = q.trim();
      for (const t of shorter(q)) {
        p.set('q', t); const r = await fetch('https://photon.komoot.io/api/?' + p, { signal: ac.signal }); if (!r.ok) throw new Error('photon ' + r.status);
        j = await r.json(); if (ac.signal.aborted || q !== mq) return; used = t;
        if ((j.features || []).length) break;
      }
      const mine = local(), seen = new Set(mine.map(x => x.osm).filter(Boolean)), web = [];
      for (const f of j.features || []) { const pl = photonPlace(f); if (!pl || (pl.osm && seen.has(pl.osm)) || matchItem(pl)) continue; if (pl.osm) seen.add(pl.osm); if (web.some(w => w.name === pl.name && distM(w, pl) < 60)) continue; web.push(pl); }
      const g = addrHit && await addrHit; if (ac.signal.aborted || q !== mq) return;
      if (g) web.unshift({ name: g.title, lat: g.lat, lng: g.lng, addrLocal: g.title, sub: g.exact ? 'Address' : 'Address area', gsi: true });
      mState = { list: [...mine, ...web], web: true, gsi: !!g, hint: used !== q.trim() && web.length ? `Nothing for the full text. Showing “${used}”` : '' };
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      mState = { list: local(), err: navigator.onLine === false ? 'You’re offline. Search needs a connection; your trip’s places still work.' : 'Search didn’t answer. Try again in a moment.' };
    }
    mShow();
  }, 280);
}

// ---- map
async function initBigMap() {
  const el = $('#bigmap'); if (!el) return;
  setSnap(view !== 'map' || !items.length ? 'open' : mapSnap, false); attachPanelDrag(); renderPanel();
  await nInfo;
  const sv = store.get('map:' + trip.id, null), go = mGo && items.find(x => x.id === mGo);
  if (useOffline()) {
    if (!el.isConnected || bigMap) return;
    const om = bigMap = new OMap(el);
    om.init(go && hasLL(go) ? [+go.lat, +go.lng] : sv ? sv.c : [25, 10], go && hasLL(go) ? 16 : sv ? sv.z : 2)
      .catch(() => { if (bigMap !== om) return; om.remove(); bigMap = null; localStorage.removeItem('wp:offmap'); toast('The saved map couldn’t open.'); initBigMap(); });
  } else if (useNative()) {
    if (!el.isConnected || bigMap) return;
    const nm = bigMap = new NMap(el);
    nm.init(go && hasLL(go) ? [+go.lat, +go.lng] : sv ? sv.c : trip.tz === 'Asia/Tokyo' ? [35.6812, 139.7671] : [25, 10], go && hasLL(go) ? 16 : sv ? sv.z : trip.tz === 'Asia/Tokyo' ? 12 : 2)
      .then(() => { if (bigMap === nm) mapTouchArea(); })
      .catch(() => { if (bigMap !== nm) return; nm.remove(); bigMap = null; nMapBad = true; toast('Google’s map didn’t load, so the standard map is shown.'); initBigMap(); });
  } else {
    try { await leaflet(); } catch { el.innerHTML = '<p class="sub" style="padding:140px 16px">The map couldn’t load.</p>'; return; }
    if (!el.isConnected || bigMap) return;
    bigMap = L.map(el, { zoomControl: false, minZoom: 3, worldCopyJump: true });
    bigMap.attributionControl.setPrefix(false).setPosition('bottomleft'); // the buttons are on the right
    tileLayer = wpTiles().addTo(bigMap);
    el.classList.toggle('dk', isDark());
    routeLayer = L.layerGroup().addTo(bigMap); mLayer = L.layerGroup().addTo(bigMap); userLayer = L.layerGroup().addTo(bigMap);
  }
  mMoved = !!sv;
  if (go && hasLL(go)) { bigMap.setView([+go.lat, +go.lng], 16); mMoved = true; }
  else if (mFly) { bigMap.fitBounds(mFly, { padding: [20, 20] }); mMoved = true; }
  else if (sv) bigMap.setView(sv.c, sv.z);
  else if (!fitTrip(false)) { trip.tz === 'Asia/Tokyo' ? bigMap.setView([35.6812, 139.7671], 12) : bigMap.setView([25, 10], 2); if (trip.tz !== 'Asia/Tokyo') tripCenter().then(c => { if (c && bigMap && !mMoved) bigMap.setView(c, 12); }); }
  mFly = null;
  bigMap.on('dragstart', () => { mMoved = true; menuHide(); });
  bigMap.on('zoomend', onZoom);
  bigMap.on('moveend', () => { if (bigMap && bigMap.native) glassCam({ ...bigMap.cam }); }); bigMap.on('cam', c => glassCam(c, true)); glassTo();
  bigMap.on('moveend', () => { if (!bigMap || !mMoved) return; const c = bigMap.getCenter(); store.set('map:' + trip.id, { c: [+c.lat.toFixed(5), +c.lng.toFixed(5)], z: bigMap.getZoom() }); });
  bigMap.on('click', e => { if (mOpen) { mOpen = false; mShow(); $('#mq')?.blur(); return; } if (mFor) dropPin(e.latlng); else tapPick(e.latlng, e.poi); });
  bigMap.on('contextmenu', e => dropPin(e.latlng));
  mapRefresh(); drawUser(); mShow();
  setTimeout(() => bigMap && bigMap.invalidateSize(), 60);
  if (go) { mGo = null; selectPlace(placeOf(go), false, true); }
  if (await locAllowed()) locate(true);
  autoLocate();
}
// The trip's main area: pins within 1,000 km of where you're staying (or the next stay), so a stopover on the
// way doesn't zoom the map out to half the world.
function nearby(pts) {
  if (pts.length < 2) return pts;
  const now = Date.now(), st = mapped().filter(x => x.cat === 'stay').map(x => ({ x, n: norm(x) }));
  const a = (st.find(s => s.n.i <= now && now < s.n.o) || st.filter(s => s.n.i > now).sort((p, q) => p.n.i - q.n.i)[0] || {}).x || pts[0];
  const near = pts.filter(x => distM({ lat: +a.lat, lng: +a.lng }, { lat: +x.lat, lng: +x.lng }) < 1e6);
  return near.length ? near : pts;
}
function fitTrip(anim = true) {
  const pts = nearby(shown().length ? shown() : mapped()); if (!bigMap || !pts.length) return false;
  const dk = desk(), top = dk ? 32 : measure().sBottom + 16, bottom = dk ? 32 : mapPad() + 24;
  if (pts.length === 1) bigMap.setView([+pts[0].lat, +pts[0].lng], 15, { animate: anim });
  else bigMap.fitBounds(pts.map(x => [+x.lat, +x.lng]), { paddingTopLeft: [36, top], paddingBottomRight: [36, bottom], maxZoom: 15, animate: anim });
  return true;
}
async function tripCenter() {
  if (!trip.place) return null;
  const k = 'center:' + trip.place.toLowerCase(), hit = store.get(k, null); if (hit) return hit;
  try { const r = await osm('search', { q: trip.place, limit: 1 }); if (r && r[0]) { const c = [+r[0].lat, +r[0].lon]; store.set(k, c); return c; } } catch {}
  return null;
}
const pinIcon = (kind, sel, label) => L.divIcon({ className: 'mpinw', html: `<span class="mpin ${kind}${sel ? ' sel' : ''}">${ico({ fav: 'star', stay: 'bed', plan: 'ticket', place: 'pin', res: 'pin' }[kind] || 'pin', 'xs')}</span>${label ? `<span class="mlab">${esc(label)}</span>` : ''}`, iconSize: [32, 32], iconAnchor: [16, 16] });
function mapRefresh() {
  if (bigMap && bigMap.native) {
    const sel = mSel && matchItem(mSel);
    const list = shown().map(x => { const isSel = sel && sel.id === x.id; return { lat: +x.lat, lng: +x.lng, kind: isSaved(x) ? 'fav' : x.cat, sel: isSel, title: x.name, z: isSel ? 600 : x.cat === 'stay' ? 300 : isSaved(x) ? 200 : 0, onClick: () => selectPlace(placeOf(x), false) }; });
    if (mSel && !sel) list.push({ lat: mSel.lat, lng: mSel.lng, kind: 'res', sel: true, title: mSel.name, z: 700, onClick: () => renderPanel() });
    bigMap.setMarkers(list);
    const c = $('[data-mfilter="fav"] b'); if (c) c.textContent = favs().length;
    return;
  }
  if (!bigMap || !mLayer) return;
  mLayer.clearLayers();
  const sel = mSel && matchItem(mSel), z = bigMap.getZoom();
  for (const x of shown()) {
    const isSel = sel && sel.id === x.id;
    const m = L.marker([+x.lat, +x.lng], { icon: pinIcon(isSaved(x) ? 'fav' : x.cat, isSel, z >= 14 || isSel || x.cat === 'stay' ? x.name : ''), title: x.name, keyboard: true, zIndexOffset: isSel ? 600 : x.cat === 'stay' ? 300 : isSaved(x) ? 200 : 0 });
    m.on('click', () => selectPlace(placeOf(x), false)); m.addTo(mLayer);
  }
  if (mSel && !sel) { const m = L.marker([mSel.lat, mSel.lng], { icon: pinIcon('res', true, mSel.name), title: mSel.name, zIndexOffset: 700 }); m.on('click', () => renderPanel()); m.addTo(mLayer); }
  const c = $('[data-mfilter="fav"] b'); if (c) c.textContent = favs().length;
}
let lastZ = null;
function onZoom() { if (!bigMap || bigMap.native) return; const z = bigMap.getZoom() >= 14; if (z !== lastZ) { lastZ = z; mapRefresh(); } }
function drawUser() {
  if (bigMap && bigMap.native) return userPos && bigMap.setUser(userPos);
  if (!bigMap || !userLayer || !userPos) return;
  userLayer.clearLayers();
  L.circle([userPos.lat, userPos.lng], { radius: Math.min(userPos.acc || 0, 500), weight: 0, fillColor: '#2f7cf6', fillOpacity: .14, interactive: false }).addTo(userLayer);
  L.circleMarker([userPos.lat, userPos.lng], { radius: 8, weight: 3, color: '#fff', fillColor: '#2f7cf6', fillOpacity: 1, interactive: false }).addTo(userLayer);
}
function locate(quiet) {
  if (!navigator.geolocation) { if (!quiet) toast('Location isn’t available on this device'); return; }
  if (!quiet) toast('Finding you…');
  navigator.geolocation.getCurrentPosition(p => {
    userPos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() }; drawUser();
    if (!quiet && bigMap) { mMoved = true; bigMap.flyTo([userPos.lat, userPos.lng], Math.max(bigMap.getZoom(), 15), { duration: .6 }); }
    mShow(); if (mSel) renderPanel();
  }, e => { if (!quiet) toast(e && e.code === 1 ? 'Location is blocked. Allow it for this site in your browser settings.' : 'Couldn’t find your location just now.'); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 6e4 });
}

// Already allowed to use the location? (never asks)
async function locAllowed() {
  if (NATIVE) { try { return !!(await nPlug('AppInfo').info()).loc; } catch { return false; } }
  try { return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch { return false; }
}
// Back after half an hour or more, and not through a widget or another link into the app: the map comes forward, zoomed in on you.
// It stays put if you've touched the screen before the location is found, or have something open or half written
const BACK_AFTER = 30 * 6e4; let backTok = 0;
addEventListener('pointerdown', () => { backTok++; }, { capture: true, passive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function cameBack() {
  const at = store.get('away', 0); store.set('away', 0); if (!at || Date.now() - at < BACK_AFTER || blank()) return;
  const tok = ++backTok, t0 = Date.now(), off = () => tok !== backTok || document.hidden || nLinkAt > t0 - 3000;
  await wait(900); if (off() || !navigator.geolocation || !(await locAllowed())) return; // a widget's link arrives a moment after the app is shown
  const get = o => new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, o));
  let p; try { p = await get({ enableHighAccuracy: true, timeout: 10000, maximumAge: 12e4 }); } catch { try { p = await get({ enableHighAccuracy: false, timeout: 8000, maximumAge: 6e5 }); } catch { return; } }
  for (let i = 0; !bigMap && i < 25; i++) await wait(200);
  if (off() || !bigMap) return;
  userPos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() };
  if (!mFor && !editing() && !document.querySelector('dialog[open]')) {
    if (view !== 'map') { mSel = null; mapShow(); location.hash = 'map'; } else { if (mSel) closePlace(); mapShow(); }
  }
  mMoved = true; drawUser(); mShow(); bigMap.flyTo([userPos.lat, userPos.lng], 16, { duration: .6 });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) store.set('away', Date.now()); else cameBack(); });

// GSI address search: free, no key, Japanese addresses to the block (番) or building (号). Only for address-like text.
const JP = /[\u3040-\u30ff\u3400-\u9fff]/;
const jpAddr = s => JP.test(s || '') && /[都道府県市区町村]/.test(s) && /[0-9０-９一二三四五六七八九十丁番号]/.test(s);
async function gsi(q) {
  const r = await fetch('https://msearch.gsi.go.jp/address-search/AddressSearch?q=' + encodeURIComponent(q)); if (!r.ok) throw new Error('gsi ' + r.status);
  const j = await r.json(), f = Array.isArray(j) && j[0]; if (!f || !f.geometry) return null;
  const title = String(f.properties && f.properties.title || ''), m = title.replace(/^.{2,3}?[都道府県]/, '').match(/^.+?[市区町村]/);
  if (m && !q.replace(/\s/g, '').includes(m[0])) return null; // matched a different town
  const [lng, lat] = f.geometry.coordinates;
  return { lat: +(+lat).toFixed(6), lng: +(+lng).toFixed(6), title, exact: /[番号]$/.test(title) };
}

// ---- put existing entries on the map
let autoRan = false; const autoNow = new Set();
async function autoLocate() {
  if (autoRan || navigator.onLine === false) return; autoRan = true;
  const fails = store.get('geofail', {});
  const bare = s => s.replace(/\b\d+(?:[-−‐]\d+)*\b/g, '').replace(/\s*,\s*(,\s*)*/g, ', ').replace(/^[\s,]+|[\s,]+$/g, '');
  for (const x0 of unmapped()) {
    const addr = x0.cat === 'plan' ? x0.place : x0.addr;
    if (!addr && !x0.addrLocal) continue;
    const key = x0.id + '|' + [x0.addrLocal, addr].join('|'); if (fails[key]) continue;
    autoNow.add(x0.id); if (view === 'map' && !mSel && !mFor) renderPanel();
    const qs = [[x0.addrLocal, 'auto'], [addr, 'auto'], [addr && x0.name + ', ' + addr, 'auto'], [addr && x0.name + ', ' + (x0.area || trip.place), 'auto'], [addr && bare(addr), 'approx']]
      .filter((q, i, a) => q[0] && q[0].length > 2 && a.findIndex(z => z[0] === q[0]) === i);
    let hit = null, how = 'auto';
    for (const q of [x0.addrLocal, addr].filter(jpAddr)) { try { const g = await gsi(q); if (g) { hit = { lat: g.lat, lon: g.lng }; how = g.exact ? 'auto' : 'approx'; break; } } catch {} }
    const near = tripCentre();
    if (!hit) for (const [q, h] of qs) { try { const r = await photon1(q, near); if (r && (!near || distM(near, { lat: r.lat, lng: r.lon }) < 1e6)) { hit = r; how = h; break; } } catch { break; } }
    if (!hit) for (const [q, h] of qs) { try { const r = await osm('search', { q, limit: 1 }); if (r && r[0]) { hit = r[0]; how = h; break; } } catch { break; } }
    autoNow.delete(x0.id);
    const x = items.find(i => i.id === x0.id); if (!x || hasLL(x)) continue;
    if (hit) await saveItem({ ...x, lat: +(+hit.lat).toFixed(6), lng: +(+hit.lon).toFixed(6), geo: how }, true);
    else { fails[key] = Date.now(); store.set('geofail', fails); }
  }
  if (view === 'map') { if (!mSel && !mFor) renderPanel(); if (!mMoved) fitTrip(); }
}

// ---- the selected place
// show = it's about the map: the drawer closes and only says the place's name. Otherwise it opens with the place in it
function selectPlace(pl, fly = true, show = false) {
  const want = show ? 'closed' : 'open', page = view !== 'map';
  if (!mSnapBack) mSnapBack = page ? mapSnap : mSnap;
  if (mRoute && mRoute.to !== pl) routeClear();
  // From a page: one history entry for map + place, so Back returns to that page
  if (page) { mapSnap = want; history.pushState({ wp: 'place' }, '', '#map'); route(); }
  placeState(true); mSel = pl; mOpen = false; mShow(); $('#mq')?.blur();
  if (!page) setSnap(want); // from a page, route() brings the drawer back like that
  if (desk() && store.get('mSideHide', false)) togglePanel(true);
  if (bigMap && fly) { mMoved = true; bigMap.flyTo([pl.lat, pl.lng], Math.max(bigMap.getZoom(), 16), { duration: .6 }); }
  if (!pl.details && pl.osm && (!pl.addrLocal || !pl.addr)) pl.details = placeDetails(pl);
  else if (!pl.details && pl.gsi && !pl.addr) pl.details = (async () => { // English address for a GSI hit
    try { const r = await osm('reverse', { lat: pl.lat, lon: pl.lng, zoom: 18, addressdetails: 1, 'accept-language': 'en' }); if (r && r.display_name) pl.addr = osmAddr(r, 'en'); } catch {}
    pl.done = true; if (mSel === pl) { const box = $('#pl-addr'); if (box) box.innerHTML = addrBlock(pl); }
  })();
  mapRefresh(); renderPanel();
  if (pl.img === undefined) placeImage(pl).then(im => { pl.img = im; if (mSel === pl) { const b = $('#pl-img'); if (b) b.innerHTML = imgBlock(pl); plArt(pl); } });
}
// No photo of the place: its name sits on a gradient made from it instead
function plArt(pl) { const h = $('.pchead'); if (h) h.classList.toggle('art', !pl.img); }
function closePlace(fromBack) { if (!fromBack) placeState(false); routeClear(); mSel = null; if (mSnapBack) { setSnap(mSnapBack); mSnapBack = null; } mapRefresh(); renderPanel(); }
async function placeDetails(pl) {
  const lang = String(trip.lang || 'en').split('-')[0];
  try {
    if (!pl.fullAddr) { const en = await osm('lookup', { osm_ids: pl.osm, addressdetails: 1, extratags: 1, 'accept-language': 'en' }); if (en && en[0]) { pl.tags = en[0].extratags || {}; const full = osmAddr(en[0], 'en'); if (full && (!pl.addr || full.length > pl.addr.length)) pl.addr = full; } }
    if (lang !== 'en' && !pl.addrLocal) {
      const lo = await osm('lookup', { osm_ids: pl.osm, addressdetails: 1, 'accept-language': lang });
      if (lo && lo[0]) { if (lo[0].name && lo[0].name !== pl.name && !pl.own) pl.local = pl.local || lo[0].name; const al = osmAddr(lo[0], lang); if (al && al !== pl.addr) pl.addrLocal = al; }
    }
  } catch {}
  pl.done = true;
  const it = matchItem(pl);
  if (it && ((!it.addrLocal && pl.addrLocal) || (!it.local && pl.local))) { const x = clone(it); if (!x.addrLocal && pl.addrLocal) x.addrLocal = pl.addrLocal; if (!x.local && pl.local) x.local = pl.local; await saveItem(x, true); }
  if (mSel === pl) { const box = $('#pl-addr'); if (box) box.innerHTML = addrBlock(pl); }
}
function dropPin(ll) {
  const pl = { name: 'Dropped pin', lat: +ll.lat.toFixed(6), lng: +ll.lng.toFixed(6), sub: 'Dropped pin' };
  pl.details = (async () => {
    try {
      const r = await osm('reverse', { lat: pl.lat, lon: pl.lng, zoom: 18, addressdetails: 1, extratags: 1, 'accept-language': 'en' });
      if (r && r.osm_type) { pl.tags = r.extratags || {}; pl.osm = r.osm_type[0].toUpperCase() + r.osm_id; pl.addr = osmAddr(r, 'en'); pl.fullAddr = true; if (r.name) pl.name = r.name; }
    } catch {}
    if (pl.osm) await placeDetails(pl);
    pl.done = true; if (mSel === pl) renderPanel();
  })();
  selectPlace(pl, false);
}
// A tap on the map: a Google place icon (app map) is used as it is; elsewhere the nearest named place within
// about a finger's width (Nominatim, POIs only). Nothing there: close the open place, or drop a pin if none is open.
let tapSeq = 0;
async function tapPick(ll, poi) {
  const seq = ++tapSeq, lat = +ll.lat.toFixed(6), lng = +ll.lng.toFixed(6);
  if (poi && poi.name) {
    const pl = { name: poi.name.replace(/\n/g, ' '), lat, lng, sub: poi.placeId ? 'Place' : 'From Google Maps', gpid: poi.placeId, own: true, tags: {} }; // own: the address lookup below finds a nearby object, not this place, so keep its name
    pl.details = (async () => {
      try { const r = await osm('reverse', { lat, lon: lng, zoom: 18, addressdetails: 1, 'accept-language': 'en' }); if (r && r.osm_type) { pl.osm = r.osm_type[0].toUpperCase() + r.osm_id; pl.addr = osmAddr(r, 'en'); pl.fullAddr = true; } } catch {}
      if (pl.osm) await placeDetails(pl);
      pl.done = true; if (mSel === pl) renderPanel();
    })();
    return selectPlace(pl, false);
  }
  const z = bigMap ? bigMap.getZoom() : 16, reach = Math.max(12, 30 * 156543 * Math.cos(lat * Math.PI / 180) / 2 ** z);
  let hit = null;
  if (z >= 13) try {
    const r = await osm('reverse', { lat, lon: lng, zoom: 18, layer: 'poi,railway,natural,manmade', addressdetails: 1, extratags: 1, 'accept-language': 'en' });
    if (r && r.name && !/^(information|bench|waste_basket|vending_machine|bicycle_parking|parking_entrance)$/.test(r.type) && distM({ lat, lng }, { lat: +r.lat, lng: +r.lon }) <= reach) hit = r;
  } catch {}
  if (seq !== tapSeq || view !== 'map') return;
  if (hit) {
    const pl = { name: hit.name, lat: +(+hit.lat).toFixed(6), lng: +(+hit.lon).toFixed(6), sub: cap(String(hit.type || hit.category || 'place').replace(/_/g, ' ')),
      osm: hit.osm_type[0].toUpperCase() + hit.osm_id, addr: osmAddr(hit, 'en'), fullAddr: true, tags: hit.extratags || {} };
    pl.details = placeDetails(pl);
    return selectPlace(pl, false);
  }
  if (mSel) { mSnapBack = 'closed'; closePlace(); } else dropPin({ lat, lng });
}
// ---- a place shared to the app (Android share sheet, e.g. from Google Maps: "Name\nAddress\nhttps://maps.app.goo.gl/…").
// The short link is followed natively (AppInfo.resolve) to find the coordinates; without them, the name is searched instead.
function gmapsLL(u) {
  u = decodeURIComponent(String(u || ''));
  const m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(u) || /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(u) || /\/maps\/(?:search|place|dir)\/(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/.exec(u) || /[?&](?:q|ll|query|center|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/.exec(u);
  return m ? { lat: +m[1], lng: +m[2] } : null;
}
async function sharedPlace(text) {
  const url = (/https?:\/\/\S+/.exec(text) || [''])[0], lines = text.replace(url, '').split(/\n+/).map(x => x.trim()).filter(Boolean);
  let name = lines[0] || '', addr = lines.slice(1).join(', '), ll = gmapsLL(url), full = url;
  mapShow(); if (location.hash !== '#map') location.hash = 'map';
  if (!ll && url) {
    toast('Opening the shared place…');
    try { const r = await nPlug('AppInfo').resolve({ url }); full = r.url || url; ll = gmapsLL(full) || (Number.isFinite(r.lat) ? { lat: r.lat, lng: r.lng } : null); if (!name && r.title) name = r.title.replace(/\s*[·-]\s*Google Maps\s*$/, ''); } catch {}
  }
  if (!name) { const pm = /\/maps\/place\/([^/@?]+)/.exec(full); if (pm) name = decodeURIComponent(pm[1].replace(/\+/g, ' ')); }
  for (let i = 0; i < 60 && !(bigMap && view === 'map'); i++) await new Promise(r => setTimeout(r, 150));
  if (!bigMap) return toast('The map didn’t open. Try again.');
  if (!ll) { if (!name) return toast('No place found in what was shared'); const box = $('#mq'); if (box) box.value = name; mSearch(name); return toast('Pick the place from the list'); }
  mMoved = true; bigMap.flyTo([ll.lat, ll.lng], Math.max(bigMap.getZoom(), 16), { duration: .6 });
  await tapPick(ll, { name: name || 'Shared place' });
  if (mSel && addr && !mSel.addr) { mSel.addr = addr; renderPanel(); }
}

// ---- a photo of the place, from Wikipedia / Wikimedia Commons (free, no key; freely licensed images only):
// the place's own OSM tags (image, wikipedia, wikidata) first, else a Wikipedia article within 150 m whose title matches its name.
// Kept in store pimg (by OSM id or spot and name), misses too, for 30 days.
const WAPI = (host, q) => fetch(`https://${host}/w/api.php?${new URLSearchParams({ format: 'json', formatversion: 2, origin: '*', ...q })}`).then(r => r.ok ? r.json() : null);
const fileUrl = f => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(f.replace(/^(File|Image):/i, ''))}?width=960`;
const filePage = f => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(f.replace(/^(File|Image):/i, '').replace(/ /g, '_'))}`;
const nameKey = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
async function wikiThumb(lang, title) {
  const j = await WAPI(lang + '.wikipedia.org', { action: 'query', titles: title, redirects: 1, prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: 800 });
  const pg = j && j.query && j.query.pages && j.query.pages[0];
  return pg && pg.thumbnail ? { u: pg.thumbnail.source, page: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(pg.title.replace(/ /g, '_'))}`, by: 'Wikipedia' } : null;
}
async function placeImage(pl) {
  const key = pl.osm || `${(+pl.lat).toFixed(4)},${(+pl.lng).toFixed(4)},${nameKey(pl.name)}`, cache = store.get('pimg', {});
  if (cache[key] && Date.now() - cache[key].at < 30 * 864e5) return cache[key].u ? cache[key] : null;
  let im = null;
  try {
    if (pl.details) await pl.details;
    if (pl.osm && !pl.tags) { const r = await osm('lookup', { osm_ids: pl.osm, extratags: 1 }); pl.tags = (r && r[0] && r[0].extratags) || {}; }
    const t = pl.tags || {};
    if (/^(File|Image):/i.test(t.image || '')) im = { u: fileUrl(t.image), page: filePage(t.image), by: 'Wikimedia Commons' };
    else if (/^https:\/\/upload\.wikimedia\.org\//.test(t.image || '')) im = { u: t.image, page: t.image, by: 'Wikimedia Commons' };
    if (!im && t.wikipedia) { const m = /^([a-z-]{2,12}):(.+)$/.exec(t.wikipedia); if (m) im = await wikiThumb(m[1], m[2]); }
    if (!im && /^Q\d+$/.test(t.wikidata || '')) {
      const j = await WAPI('www.wikidata.org', { action: 'wbgetclaims', entity: t.wikidata, property: 'P18' });
      const f = j && j.claims && j.claims.P18 && j.claims.P18[0] && j.claims.P18[0].mainsnak.datavalue && j.claims.P18[0].mainsnak.datavalue.value;
      if (f) im = { u: fileUrl(f), page: filePage(f), by: 'Wikimedia Commons' };
    }
    // No tags: a nearby Wikipedia article with the same name (English, then the trip's language with the local name)
    if (!im && pl.name && pl.name !== 'Dropped pin') {
      const lang = String(trip.lang || 'en').split('-')[0];
      for (const [l, nm] of [['en', pl.name], ...(lang !== 'en' && pl.local ? [[lang, pl.local]] : [])]) {
        const j = await WAPI(l + '.wikipedia.org', { action: 'query', generator: 'geosearch', ggscoord: `${pl.lat}|${pl.lng}`, ggsradius: 150, ggslimit: 10, prop: 'pageimages', piprop: 'thumbnail', pithumbsize: 800 });
        const k = nameKey(nm), pg = ((j && j.query && j.query.pages) || []).find(p => p.thumbnail && k.length > 2 && (nameKey(p.title).includes(k) || k.includes(nameKey(p.title))));
        if (pg) { im = { u: pg.thumbnail.source, page: `https://${l}.wikipedia.org/wiki/${encodeURIComponent(pg.title.replace(/ /g, '_'))}`, by: 'Wikipedia' }; break; }
      }
    }
  } catch { return null; } // offline or rate-limited: try again next time
  cache[key] = { ...(im || {}), at: Date.now() };
  const ks = Object.keys(cache); if (ks.length > 300) ks.sort((a, b) => cache[a].at - cache[b].at).slice(0, ks.length - 300).forEach(k => delete cache[k]);
  store.set('pimg', cache);
  return im;
}
const imgBlock = pl => pl.img && pl.img.u ? `<figure class="pimg"><img src="${esc(pl.img.u)}" alt="${esc(pl.name)}" loading="lazy" onerror="document.querySelector('.pchead')?.classList.add('art');this.closest('figure').remove()"><figcaption><a href="${esc(pl.img.page)}" target="_blank" rel="noopener">Photo: ${esc(pl.img.by)}</a></figcaption></figure>` : '';
const addrBlock = pl => `${pl.local ? `<div lang="${esc(trip.lang)}" style="font-size:19px;font-weight:650">${esc(pl.local)}</div>` : ''}
    ${pl.addr ? `<div>${esc(pl.addr)}</div>` : ''}${pl.addrLocal ? `<div lang="${esc(trip.lang)}" class="small muted">${esc(pl.addrLocal)}</div>` : ''}
    ${pl.details && !pl.done ? '<div class="row small muted" style="gap:8px"><div class="spin"></div>Getting the address…</div>' : ''}`;
const dirUrl = (pl, from, mode) => `https://www.google.com/maps/dir/?api=1${from ? `&origin=${from.lat},${from.lng}` : ''}&destination=${pl.lat},${pl.lng}&travelmode=${mode === 'foot' ? 'walking' : mode === 'car' ? 'driving' : 'transit'}`;
const gmapsUrl = pl => pl.gpid ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pl.name)}&query_place_id=${encodeURIComponent(pl.gpid)}` : `https://www.google.com/maps/search/?api=1&query=${pl.lat},${pl.lng}`;
function placeCardHTML(pl) {
  const o = origin(), d = o ? distM(o, pl) : null, it = matchItem(pl), fav = isSaved(it), forIt = mFor && items.find(i => i.id === mFor);
  const when = it && it.cat === 'plan' && it.date ? labelYmd(it.date) + (it.time ? ', ' + it.time : '') : it && it.cat === 'stay' ? (n => Number.isFinite(n.i) ? `${dayLabel(n.i, itemTz(it))} → ${dayLabel(n.o, itemTz(it))}` : '')(norm(it)) : '';
  return `<div class="pchead${pl.img === null ? ' art' : ''}" style="${artStyle(it ? it.name : pl.name)}">${glyphHTML(it ? it.name : pl.name, [pl.sub, pl.tags && [pl.tags.cuisine, pl.tags.tourism, pl.tags.amenity, pl.tags.shop, pl.tags.leisure].filter(Boolean).join(' ').replace(/_/g, ' '), it && (it.why || it.note)].filter(Boolean).join(' '), it ? it.cat : 'place')}<h2>${esc(it ? it.name : pl.name)}</h2><button class="ib" data-pclose aria-label="Close">${ico('x', 's')}</button></div>
  <div class="stack">
    <div class="row wrap" style="gap:6px">${it ? `<span class="chip pri">${ico(CATS[it.cat].icon, 'xs')}${esc(cap(CATS[it.cat].one))}</span>` : pl.sub ? `<span class="chip">${esc(pl.sub)}</span>` : ''}${when ? `<span class="chip">${esc(when)}</span>` : ''}${(h => h ? `<span class="chip ${h.open ? 'ok' : ''}">${esc(hoursTxt(h))}</span>` : '')(pl.tags && hoursNow(pl.tags.opening_hours, trip.tz))}${d != null && d > 5 ? `<span class="chip">${kmTxt(d)} ${o.you ? 'from you' : 'from the map centre'}</span>` : ''}</div>
    ${forIt && (!it || it.id !== forIt.id) ? `<button class="btn fill" data-pset>${ico('pin', 's')}Use as the spot for “${esc(forIt.name)}”</button>` : ''}
    <div id="pl-img">${imgBlock(pl)}</div>
    <div id="pl-addr" class="stack" style="gap:4px">${addrBlock(pl)}</div>
    ${it && it.geo === 'approx' ? `<p class="fine" style="margin:0">Placed near its address, not exactly on it. <button class="linkbtn" data-pmove>Move the pin</button></p>` : it && it.geo === 'auto' ? `<p class="fine" style="margin:0">Placed from its address. <button class="linkbtn" data-pmove>Move the pin</button> if it’s off.</p>` : ''}
    <div class="pacts">
      <button class="pact" data-pfav aria-pressed="${fav}">${ico('star')}<span>${fav ? 'Saved' : 'Save'}</span></button>
      ${it ? `<button class="pact" data-open="${esc(it.id)}">${ico(CATS[it.cat].icon)}<span>Details</span></button>` : `<button class="pact" data-padd>${ico('plus')}<span>Add to trip</span></button>`}
      <button class="pact" data-pdriver>${ico('car')}<span>Driver</span></button>
      <button class="pact" data-proute aria-pressed="${!!(mRoute && mRoute.to === pl)}">${ico('route')}<span>Directions</span></button>
    </div>
    ${mRoute && mRoute.to === pl ? routeHTML(pl) : ''}
    ${it ? codeChips(it.codes) : ''}
    <div class="btns" style="margin-top:0">${it ? `${tripList().length > 1 ? `<button class="btn plain" data-padd>${ico('plus', 's')}Add to another trip</button>` : ''}${it.geo !== 'auto' && it.geo !== 'approx' ? `<button class="btn plain" data-pmove>${ico('pin', 's')}Move the pin</button>` : ''}` : items.length ? `<button class="btn plain" data-pmerge>${ico('edit', 's')}Add to an entry</button>` : ''}<a class="btn plain" href="${esc(gmapsUrl(pl))}" target="_blank" rel="noopener">${ico('ext', 's')}Google Maps</a>${pl.osm ? `<a class="btn plain" href="https://www.openstreetmap.org/${osmPath(pl.osm)}" target="_blank" rel="noopener">${ico('ext', 's')}OpenStreetMap</a>` : ''}</div>
  </div>`;
}
// ---- directions, drawn on the map. Walking and driving: OSRM on the FOSSGIS servers (free, no key, OSM data).
// Public transport: Transitous (transitous.org, MOTIS; free, no key, community-run for non-commercial open-source apps).
let mRoute = null;
const ROUTERS = { foot: 'routed-foot', car: 'routed-car' };
const durTxt = s => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
// Google's encoded polyline format (Transitous uses precision 6)
function decodePoly(str, prec = 6) {
  const f = 10 ** prec, out = []; let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const k of [0, 1]) { let r = 0, sh = 0, b; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); const d = r & 1 ? ~(r >> 1) : r >> 1; if (k) lng += d; else lat += d; }
    out.push([lat / f, lng / f]);
  }
  return out;
}
const legName = l => l.routeShortName || (l.routeLongName || '').replace(/\s*\(.*\)$/, '') || (l.mode === 'BUS' ? 'Bus' : 'Train');
const legChip = l => l.mode === 'WALK' ? (l.duration >= 90 ? `<span class="leg walk">${ico('walk', 'xs')}${Math.round(l.duration / 60)}</span>` : '')
  : `<span class="leg" style="${l.routeColor ? `background:#${esc(l.routeColor)};color:#${esc(l.routeTextColor || 'fff')}` : ''}">${ico(l.mode === 'BUS' ? 'bus' : 'train', 'xs')}${esc(legName(l))}</span>`;
function itinHTML(it, i, sel) {
  const tz = trip.tz, t0 = Date.parse(it.startTime), t1 = Date.parse(it.endTime);
  const chips = it.legs.map(legChip).filter(Boolean).join(`<span class="muted">›</span>`);
  const steps = sel ? `<ol class="steps">${it.legs.filter(l => l.mode !== 'WALK' || l.duration >= 90).map(l => l.mode === 'WALK'
    ? `<li class="small muted">${ico('walk', 'xs')} Walk ${Math.round(l.duration / 60)} min${l.to && l.to.name && l.to.name !== 'END' ? ' to ' + esc(l.to.name) : ''}</li>`
    : `<li><b>${hm(Date.parse(l.startTime), tz)}</b> ${esc(l.from.name)} → ${esc(l.to.name)}<span class="small muted"> · ${esc(legName(l))}${l.headsign ? ' towards ' + esc(l.headsign) : ''} · ${durTxt(l.duration)}${l.agencyName ? ' · ' + esc(l.agencyName) : ''}</span></li>`).join('')}</ol>` : '';
  return `<button class="itin" data-pitin="${i}" aria-pressed="${sel}"><div class="row between"><b>${durTxt(it.duration)}</b><span class="small muted">${hm(t0, tz)} → ${hm(t1, tz)}${it.transfers ? ` · ${it.transfers} change${it.transfers > 1 ? 's' : ''}` : ''}</span></div><div class="legs">${chips}</div></button>${steps}`;
}
function routeHTML(pl) {
  const r = mRoute;
  const body = r.busy ? '<div class="row small muted" style="gap:8px"><div class="spin"></div>Finding a route…</div>'
    : r.err ? `<p class="small muted" style="margin:0">${esc(r.err)}</p>`
    : r.mode === 'transit' ? `<div class="itins">${r.itins.map((it, i) => itinHTML(it, i, i === r.pick)).join('')}</div><span class="small muted">From ${esc(r.fromName)}</span>`
    : `<div class="row between"><b style="font-size:20px">${durTxt(r.dur)}</b><span class="small muted">${kmTxt(r.dist)} · from ${esc(r.fromName)}</span></div>`;
  return `<div class="card route"><div class="seg fit">${[['transit', 'Transit'], ['foot', 'Walk'], ['car', 'Drive']].map(([k, l]) => `<button data-pmode="${k}" aria-pressed="${r.mode === k}">${l}</button>`).join('')}</div>
    ${body}
    <div class="row between"><a class="btn plain" href="${esc(dirUrl(pl, r.from, r.mode))}" target="_blank" rel="noopener">${ico('ext', 's')}Step by step in Google Maps</a><button class="btn plain" data-proutex>Clear</button></div>
    <p class="fine" style="margin:0">${r.mode === 'transit' ? 'Timetables: Transitous, from the operators’ open data' : 'Route: OSRM by FOSSGIS'} · © OpenStreetMap contributors</p></div>`;
}
// segs: [{pts: [[lat, lng], …], color, walk}] or null
function routeDraw(segs) {
  if (!bigMap) return;
  if (bigMap.native) return bigMap.setRoute(segs);
  if (!routeLayer) return; routeLayer.clearLayers();
  (segs || []).forEach(g => {
    if (!g.walk) L.polyline(g.pts, { color: '#fff', weight: 9, opacity: .9, interactive: false }).addTo(routeLayer);
    L.polyline(g.pts, { color: g.color || '#4b4fc9', weight: g.walk ? 4 : 5, opacity: .95, dashArray: g.walk ? '2 8' : null, lineCap: 'round', interactive: false }).addTo(routeLayer);
  });
}
function routeFit(segs) {
  const pts = segs.flatMap(g => g.pts); if (!pts.length) return; mMoved = true;
  const dk = desk(), top = dk ? 32 : measure().sBottom + 16, bottom = dk ? 32 : mapPad() + 24;
  bigMap.fitBounds(pts, { paddingTopLeft: [36, top], paddingBottomRight: [36, bottom], animate: true });
}
const itinSegs = it => it.legs.map(l => ({ pts: l.legGeometry ? decodePoly(l.legGeometry.points, l.legGeometry.precision || 6) : [], walk: l.mode === 'WALK', color: l.mode === 'WALK' ? '#6b6f80' : l.routeColor ? '#' + l.routeColor : '#4b4fc9' })).filter(g => g.pts.length > 1);
function routePick(i) { if (!mRoute || !mRoute.itins || !mRoute.itins[i]) return; mRoute.pick = i; const sg = itinSegs(mRoute.itins[i]); routeDraw(sg); routeFit(sg); renderPanel(); }
function routeClear() { if (!mRoute) return; mRoute = null; routeDraw(null); }
// Where to start: you (located in the last 15 minutes, or now), else where you're staying
function routeFrom() {
  return new Promise(res => {
    const stayNow = () => { const M = model(), now = Date.now(), s = M.stays.find(x => x.i <= now && now < x.o && hasLL(x)) || M.stays.find(x => x.i > now && hasLL(x)); return s ? { lat: +s.lat, lng: +s.lng, name: s.name } : null; };
    if (userPos && Date.now() - userPos.at < 15 * 6e4) return res({ lat: userPos.lat, lng: userPos.lng, name: 'you' });
    if (!navigator.geolocation) return res(stayNow());
    navigator.geolocation.getCurrentPosition(p => { userPos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, at: Date.now() }; drawUser(); res({ lat: userPos.lat, lng: userPos.lng, name: 'you' }); }, () => res(stayNow()), { enableHighAccuracy: true, timeout: 8000, maximumAge: 6e4 });
  });
}
async function routeTo(pl, mode) {
  const from = mRoute && mRoute.to === pl && mRoute.from ? { ...mRoute.from, name: mRoute.fromName } : await routeFrom();
  if (!from) { toast('Allow location, or add where you’re staying, to get directions'); return; }
  const d = distM(from, pl);
  if (!mode) mode = d < 1200 ? 'foot' : 'transit';
  mRoute = { to: pl, mode, from: { lat: from.lat, lng: from.lng }, fromName: from.name, busy: true }; renderPanel();
  const same = () => mRoute && mRoute.to === pl && mRoute.mode === mode;
  try {
    if (mode === 'transit') {
      const r = await fetch(`https://api.transitous.org/api/v5/plan?fromPlace=${from.lat},${from.lng}&toPlace=${pl.lat},${pl.lng}&time=${new Date().toISOString()}`);
      const j = await r.json(); if (!same()) return;
      const its = (j.itineraries || []).filter(it => it.legs.some(l => l.mode !== 'WALK')).slice(0, 4);
      if (!its.length) throw new Error(d < 1500 ? 'walk' : 'none');
      Object.assign(mRoute, { busy: false, itins: its, pick: 0 }); routePick(0); return;
    }
    const r = await fetch(`https://routing.openstreetmap.de/${ROUTERS[mode]}/route/v1/driving/${from.lng},${from.lat};${pl.lng},${pl.lat}?overview=full&geometries=geojson`);
    const j = await r.json(), rt = j && j.routes && j.routes[0]; if (!rt) throw new Error(j && j.code || 'no route');
    if (!same()) return;
    const segs = [{ pts: rt.geometry.coordinates.map(([lng, lat]) => [lat, lng]) }];
    Object.assign(mRoute, { busy: false, dur: rt.duration, dist: rt.distance }); routeDraw(segs); routeFit(segs);
  } catch (e) {
    if (same()) Object.assign(mRoute, { busy: false, err: navigator.onLine === false ? 'You’re offline.' : mode === 'transit' ? (e.message === 'walk' ? 'It’s quicker to walk.' : 'No public transport found here. Try Google Maps.') : 'No route found. Try another mode, or Google Maps.' });
  }
  if (mSel === pl) renderPanel();
}
// ---- travel time between stops in the itinerary: walk under 1.2 km (OSRM), else transit arriving by the next start (Transitous).
// Cached per pair and start time in store `tleg` (7 days); filled in after the page is drawn, one request at a time.
const TLEG = { busy: false, q: [] };
const tlegPt = x => x && hasLL(x) ? { lat: +x.lat, lng: +x.lng, name: x.name || '' } : null;
// The stops of one day, in order: where you sleep, plans with a time. Returns [{a, b, ms, after}] (after = the row it goes above)
function tlegPairs(g) {
  const out = []; let prev = null;
  for (const x of g.items) {
    if (x.k === 'fl') { prev = null; continue; }
    const it = x.k === 'act' ? x.p : (x.k === 'in' || x.k === 'out') ? x.s : null, pt = tlegPt(it);
    if (!it || x.allDay || !pt) continue;
    if (x.k === 'act' && !prev) { const s = model().stays.find(y => y.i < x.ms && x.ms < y.o && hasLL(y)); if (s) prev = { pt: tlegPt(s), id: s.id }; }
    if (prev && prev.id !== it.id && x.k !== 'out') { const d = distM(prev.pt, pt); if (d > 120 && d < 3e5) out.push({ a: prev.pt, b: pt, ms: x.ms, after: x.id + x.k }); }
    prev = { pt, id: it.id };
  }
  return out;
}
const tlegKey = l => `${l.a.lat.toFixed(4)},${l.a.lng.toFixed(4)}>${l.b.lat.toFixed(4)},${l.b.lng.toFixed(4)}@${l.ms}`;
function tlegText(l, c) {
  if (!c) return `${ico('train', 'xs')}<span>Travel time…</span>`; // no spinner: one per row kept the whole screen redrawing
  if (c.e) return `${ico('walk', 'xs')}<span>${kmTxt(distM(l.a, l.b))} away</span>`;
  const lb = c.lb ? ` · <b>leave by ${hm(c.lb, trip.tz)}</b>` : '';
  return `${ico(c.m === 'foot' ? 'walk' : 'train', 'xs')}<span>${durTxt(c.s)} ${c.m === 'foot' ? 'walk' : 'by ' + esc(c.v || 'transit')}${lb}</span>`;
}
function tlegHTML(l) {
  const k = tlegKey(l), c = (store.peek('tleg') || {})[k];
  return `<a class="tleg" data-tleg="${esc(k)}" href="${esc(dirUrl(l.b, l.a, c && c.m === 'foot' ? 'foot' : 'transit'))}" target="_blank" rel="noopener">${tlegText(l, c)}</a>`;
}
async function tlegGet(l) {
  if (distM(l.a, l.b) < 1200) {
    const r = await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/driving/${l.a.lng},${l.a.lat};${l.b.lng},${l.b.lat}?overview=false`);
    const rt = ((await r.json()).routes || [])[0]; if (!rt) throw new Error('no route');
    return { m: 'foot', s: rt.duration, lb: l.ms - rt.duration * 1e3 - 5 * 6e4 };
  }
  // Transitous knows current timetables: ask for the same weekday and time in the coming week
  let at = l.ms; const wk = 7 * 864e5; while (at > Date.now() + wk) at -= wk; while (at < Date.now()) at += wk;
  const r = await fetch(`https://api.transitous.org/api/v5/plan?fromPlace=${l.a.lat},${l.a.lng}&toPlace=${l.b.lat},${l.b.lng}&time=${new Date(at).toISOString()}&arriveBy=true`);
  const its = ((await r.json()).itineraries || []).filter(it => it.legs.some(x => x.mode !== 'WALK'));
  if (!its.length) throw new Error('none');
  const it = its.reduce((p, q) => Date.parse(q.startTime) > Date.parse(p.startTime) ? q : p), first = it.legs.find(x => x.mode !== 'WALK');
  return { m: 'transit', s: it.duration, v: first ? legName(first) : '', lb: l.ms - (at - Date.parse(it.startTime)) };
}
function tlegFill() {
  const all = store.get('tleg') || {}, now = Date.now();
  if (view !== 'plan' && view !== 'map') return;
  for (const k of Object.keys(all)) if (now - all[k].t > 7 * 864e5) delete all[k];
  document.querySelectorAll('a.tleg[data-tleg]').forEach(el => { const k = el.dataset.tleg; if (!all[k] && !TLEG.q.includes(k)) TLEG.q.push(k); });
  if (TLEG.busy || !TLEG.q.length || navigator.onLine === false) return;
  TLEG.busy = true;
  (async () => {
    while (TLEG.q.length) {
      const k = TLEG.q.shift(), m = /^(-?[\d.]+),(-?[\d.]+)>(-?[\d.]+),(-?[\d.]+)@(-?\d+)$/.exec(k); if (!m) continue;
      const l = { a: { lat: +m[1], lng: +m[2] }, b: { lat: +m[3], lng: +m[4] }, ms: +m[5] };
      let c; try { c = await tlegGet(l); } catch { c = { e: 1 }; }
      c.t = Date.now(); const st = store.get('tleg') || {}; st[k] = c; store.set('tleg', st);
      document.querySelectorAll('a.tleg[data-tleg]').forEach(el => { if (el.dataset.tleg !== k) return; el.innerHTML = tlegText(l, c); el.href = dirUrl(l.b, l.a, c.m === 'foot' ? 'foot' : 'transit'); });
      await new Promise(r => setTimeout(r, 400));
    }
    TLEG.busy = false;
  })();
}
const clean = o => JSON.parse(JSON.stringify(o, (k, v) => v === '' || v === null ? undefined : v));
async function toggleFav() {
  const pl = mSel; if (!pl) return; const it = matchItem(pl);
  if (it && it.cat === 'place' && it.src !== 'fav') return confirmBox(`Remove “${it.name}” from your places of interest?`, 'Remove', `data-delok="${esc(it.id)}"`);
  if (isSaved(it)) {
    if (it.src === 'fav') { await deleteItem(it.id); pl.itemId = null; } else await saveItem({ ...it, fav: false }, true);
    toast('Removed from places of interest');
  } else if (it) { await saveItem({ ...it, fav: true }, true); toast('Saved'); }
  else {
    if (pl.details && !pl.done) await pl.details;
    const x = clean({ id: uid(), cat: 'place', name: pl.name, area: pl.area, addr: pl.addr, addrLocal: pl.addrLocal, local: pl.local, lat: +pl.lat.toFixed(6), lng: +pl.lng.toFixed(6), osm: pl.osm, fav: true, src: 'fav' });
    await saveItem(x, true); pl.itemId = x.id; toast('Saved to places of interest');
  }
  mapRefresh(); renderPanel();
}
async function setLocation() {
  const pl = mSel, x = clone(items.find(i => i.id === mFor) || {}); if (!pl || !x.id) return;
  if (pl.details && !pl.done) await pl.details;
  x.lat = +pl.lat.toFixed(6); x.lng = +pl.lng.toFixed(6); x.geo = 'set'; if (pl.osm) x.osm = pl.osm; else delete x.osm;
  if (x.cat === 'plan' ? !x.place : !x.addr) { if (pl.addr) x[x.cat === 'plan' ? 'place' : 'addr'] = pl.addr; }
  if (!x.addrLocal && pl.addrLocal) x.addrLocal = pl.addrLocal; if (!x.local && pl.local) x.local = pl.local;
  mFor = null; mq = ''; const i = $('#mq'); if (i) i.value = ''; const c = $('[data-mclear]'); if (c) c.hidden = true;
  await saveItem(x, true); toast('Location saved'); selectPlace(placeOf(x), false, true);
}
function findSpot(id) {
  const x = items.find(i => i.id === id); if (!x) return;
  mFor = id; mSel = null; mapShow(); if (desk() && store.get('mSideHide', false)) togglePanel(true);
  const i = $('#mq'); if (i) i.value = x.name || '';
  renderPanel(); mapRefresh(); mSearch(x.name || '');
  toast('Pick a result, or tap the map to drop a pin');
}
function addPlaceSheet() {
  const pl = mSel; if (!pl) return; const it = matchItem(pl), trips = tripList(), other = trips.find(t => !t.current);
  const pick = it && other ? other.id : trip.id;
  openSheet('Add to a trip', `<form class="fm" id="plform">
    <p class="small muted" style="margin:0">${esc(pl.name)}</p>
    <label>Trip<select name="trip">${trips.map(t => `<option value="${esc(t.id)}"${t.id === pick ? ' selected' : ''}>${esc(t.name)}${t.current ? ' (open now)' : ''}</option>`).join('')}</select></label>
    <label>Add as<select name="kind" data-plkind><option value="place">Place to visit</option><option value="plan">Plan on a date</option><option value="stay">Stay</option></select></label>
    <div class="two" data-plk="plan" hidden><label>Date<input type="date" name="date"></label><label>Time (optional)<input type="time" name="time"></label></div>
    <div class="two" data-plk="stay" hidden><label>Check-in<input type="date" name="in"></label><label>Check-out<input type="date" name="out"></label></div>
    <label>Note (optional)<textarea name="note" rows="2"></textarea></label>
    <div class="btns"><button class="btn fill" type="submit">${ico('plus', 's')}Add</button><button class="btn" type="button" data-close>Cancel</button></div></form>`);
}
async function savePlace(f) {
  const fd = new FormData(f), pl = mSel; if (!pl) return;
  const tid = String(fd.get('trip') || trip.id), kind = fd.get('kind'), tt = tripById(tid) || trip;
  if (pl.details && !pl.done) await pl.details;
  const base = { id: uid(), name: pl.name, lat: +pl.lat.toFixed(6), lng: +pl.lng.toFixed(6), osm: pl.osm, local: pl.local, addrLocal: pl.addrLocal, note: String(fd.get('note') || '').trim() };
  let it;
  if (kind === 'plan') it = { ...base, cat: 'plan', place: pl.addr, date: fd.get('date'), time: fd.get('time') };
  else if (kind === 'stay') {
    const a = fd.get('in'), b = fd.get('out');
    if (!a || !b) return toast('Add check-in and check-out dates');
    if (b <= a) return toast('Check-out needs to be after check-in');
    it = { ...base, cat: 'stay', addr: pl.addr, in: wallToIso(a + 'T15:00', tt.tz), out: wallToIso(b + 'T11:00', tt.tz), datesOnly: true };
  } else it = { ...base, cat: 'place', area: pl.area, addr: pl.addr };
  it = clean(it);
  closeSheet(); await addToTrip(tid, it);
  if (tid === trip.id) pl.itemId = it.id;
  toast(`Added to ${tt.name}`); mapRefresh(); renderPanel();
}
async function placeDriver() {
  const pl = mSel; if (!pl) return; const it = matchItem(pl);
  if (pl.details && !pl.done) { openSheet('Show this to the driver', '<div class="row"><div class="spin"></div><span>Getting the local address…</span></div>'); await pl.details; }
  driverSheet({ name: it ? it.name : pl.name, local: (it && it.local) || pl.local, addr: (it && (it.addr || it.place)) || pl.addr, addrLocal: (it && it.addrLocal) || pl.addrLocal, tel: it && it.tel, id: it && it.id });
}
function setFilter(k) {
  mFilter = k; store.set('mFilter', k); filterMark();
  document.querySelectorAll('[data-mfilter]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mfilter === k));
  mapRefresh();
  if (shown().length) { mMoved = true; fitTrip(); }
  else if (k !== 'all') toast(k === 'today' ? 'Nothing on the map for today' : 'Nothing of that kind is on the map yet');
}
function mapGo(id) {
  const x = items.find(i => i.id === id); if (!x || !hasLL(x)) return;
  closeSheet();
  if (mFilter !== 'all' && !shown().includes(x)) { mFilter = 'all'; store.set('mFilter', 'all'); filterMark(); document.querySelectorAll('[data-mfilter]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mfilter === 'all')); }
  if (bigMap) { selectPlace(placeOf(x), true, true); return; } // from a page it switches to the map itself, as one history entry
  mGo = id; location.hash = 'map';
}
function mapFlyTo(bounds) {
  closeSheet(); mSel = null; mapShow();
  if (bigMap) { if (view !== 'map') location.hash = 'map'; mMoved = true; bigMap.fitBounds(bounds, { padding: [20, 20] }); renderPanel(); }
  else { mFly = bounds; location.hash = 'map'; }
}

// Frosted map (app only): the WebView can't blur the native map drawn beneath it, so while a sheet is open we fade in a small
// snapshot of the map (wpSnapshot, patched into the maps plugin), blurred and scaled up in CSS. The map doesn't move under a
// sheet, so the still picture looks the same as a live blur.
let mShotT = 0;
async function mShot(on) {
  const el = $('#mshot'); if (!el) return;
  clearTimeout(mShotT);
  if (!on) { el.classList.remove('on'); return; }
  if (!NATIVE) return;
  const fail = why => store.set('mshotErr', why); // shown in Settings → Data until it works (to find out why it fails on a phone)
  if (!bigMap) return; if (!bigMap.native) return fail('not the Google map'); if (!bigMap.m) return fail('Google map not ready');
  try {
    const r = await nPlug('CapacitorGoogleMaps').wpSnapshot({ id: bigMap.m.id, scale: 8 });
    if (!r || !r.data) return fail('empty picture'); if (!anyDlg()) return;
    // Blurred once, on the tiny picture; a CSS blur on the full screen would be worked out again in every frame of the sheet
    const im = new Image(); im.src = 'data:image/jpeg;base64,' + r.data; await im.decode(); if (!anyDlg()) return;
    const c = el.firstChild || el.appendChild(document.createElement('canvas')), x = c.getContext('2d');
    c.width = im.width; c.height = im.height; x.filter = 'blur(4px) saturate(1.15)'; x.drawImage(im, -8, -8, im.width + 16, im.height + 16);
    el.classList.add('on'); if (store.get('mshotErr', '')) store.set('mshotErr', '');
  } catch (e) { fail(String(e && (e.message || e.code) || e).slice(0, 120)); }
}
// Glass look for the drawer, search bar and nav over the app's map (which the page can't blur live): soft colour spots on a tiny
// picture (.gl>canvas, drawn once per theme) that the graphics chip stretches and slides. The pattern repeats every GT px, so it can
// follow the map for ever: while the map is dragged the app sends its position about ten times a second (`wpCam`, patch-maps.js) and
// an animation run by the compositor fills in between. Nothing runs per frame, and scrolling inside a page doesn't touch it.
const GT = 320, GS = 160, GR = 8; // pattern, longest single move, screen px per picture px
const glass = { x: 0, y: 0, fx: 0, fy: 0, t0: 0, dur: 0, ph: null, tab: null, cam: null, key: '' };
const glassEls = () => document.querySelectorAll('.gl>canvas');
function glassDraw() {
  const nm = document.documentElement.classList.contains('nmap'); if (!nm) return;
  const key = [isDark(), trip.hue, innerWidth, innerHeight].join(), els = [...glassEls()]; if (glass.key === key && els.every(c => c.wpKey === key)) return; glass.key = key;
  for (const c of els) {
    const box = c.parentElement, W = Math.ceil((box.offsetWidth + GT + GS) / GR), H = Math.ceil((Math.max(box.offsetHeight, 60) + GT + GS) / GR), P = GT / GR;
    c.width = W; c.height = H; c.style.width = W * GR + 'px'; c.style.height = H * GR + 'px'; c.wpKey = key; const at = box.getBoundingClientRect(), ox = Math.max(0, Math.round(at.left / GR % P)), oy = Math.max(0, Math.round(at.top / GR % P)); // each button shows its own part of one big pattern
    const cs = i => { box.style.color = `var(--g${i})`; return getComputedStyle(box).color; }, g = c.getContext('2d'); // light-dark() worked out by the browser
    const tile = document.createElement('canvas'); tile.width = tile.height = P; const q = tile.getContext('2d'); q.fillStyle = cs(0); q.fillRect(0, 0, P, P);
    [[.18, .2, .52, 1], [.72, .62, .55, 2], [.3, .82, .46, 3], [.86, .12, .44, 4]].forEach(([x, y, r, i]) => {
      const col = cs(i), clear = col.replace(/\s*(\/[^)]*)?\)$/, ' / 0)').replace(/^rgb\((\d+), (\d+), (\d+) \/ 0\)$/, 'rgba($1, $2, $3, 0)');
      for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) { const X = (x + dx) * P, Y = (y + dy) * P, G = q.createRadialGradient(X, Y, 0, X, Y, r * P); G.addColorStop(0, col); G.addColorStop(.5, col.replace(/\s*(\/[^)]*)?\)$/, ' / .5)').replace(/^rgb\((\d+), (\d+), (\d+) \/ \.5\)$/, 'rgba($1, $2, $3, .5)')); G.addColorStop(1, clear); q.fillStyle = G; q.fillRect(0, 0, P, P); }
    });
    box.style.color = ''; g.fillStyle = g.createPattern(tile, 'repeat'); g.translate(-ox, -oy); g.fillRect(0, 0, W + P, H + P);
    c.style.translate = `${glass.x}px ${glass.y}px`;
  }
}
// Slide the pattern by dx, dy over `ms`, from wherever it is right now
function glassMove(dx, dy, ms, ease) {
  const k = glass.dur ? Math.min(1, (performance.now() - glass.t0) / glass.dur) : 1, e = glass.ease ? 1 - (1 - k) ** 3 : k, lim = v => Math.max(-GS, Math.min(GS, v));
  const axis = (from, to, d) => { const now = from + (to - from) * e, end = now + lim(to + d - now), lo = Math.min(now, end), w = Math.floor((lo + GT + GS) / GT) * GT; return [now - w, end - w]; }; // whole patterns off: looks the same
  const [ax, bx] = axis(glass.fx, glass.x, dx), [ay, by] = axis(glass.fy, glass.y, dy);
  Object.assign(glass, { fx: ax, fy: ay, x: bx, y: by, t0: performance.now(), dur: ms, ease });
  for (const c of glassEls()) { const old = c.wpAn; c.style.translate = `${bx}px ${by}px`; c.wpAn = c.animate([{ translate: `${ax}px ${ay}px` }, { translate: `${bx}px ${by}px` }], { duration: ms, easing: ease ? 'cubic-bezier(.33,1,.68,1)' : 'linear' }); if (old) old.cancel(); }
}
const glassOn = () => document.documentElement.classList.contains('nmap') && !matchMedia('(prefers-reduced-motion:reduce)').matches;
// The map moved: slide by as many pixels as it did
function glassCam(c, live) {
  if (!glassOn() || !store.peek('glassMove', true)) return void (glass.cam = null);
  const was = glass.cam; glass.cam = c; if (!was) return;
  const px = 256 * 2 ** c.zoom, X = p => (p.lng + 180) / 360 * px, Y = p => { const s = Math.sin(p.lat * Math.PI / 180); return (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * px; };
  const dx = X(was) - X(c), dy = Y(was) - Y(c); if (Math.abs(dx) + Math.abs(dy) < .5) return;
  glassMove(dx, dy, live ? 130 : 260, !live);
}
// The drawer came to rest or the page changed: a short drift, as if the glass had moved over what's behind it
function glassTo() {
  if (!document.documentElement.classList.contains('nmap')) return; glassDraw();
  const tab = Math.max(0, [...document.querySelectorAll('nav.bar a')].findIndex(a => a.dataset.v === view)), ph = phNow, dx = glass.tab == null ? 0 : (glass.tab - tab) * 14, dy = glass.ph == null ? 0 : (ph - glass.ph) * .3;
  glass.tab = tab; glass.ph = ph; if ((dx || dy) && glassOn()) glassMove(dx, dy, 700, true);
}
const anyDlg = () => ['sheet', 'ai'].some(id => $('#' + id)?.open);
(() => {
  const mo = new MutationObserver(() => mShot(anyDlg()));
  ['sheet', 'ai'].forEach(id => { const d = document.getElementById(id); if (d) mo.observe(d, { attributes: true, attributeFilter: ['open'] }); });
})();
