// ============ OFFLINE MAP ============
// MapLibre GL (vendor/maplibre, BSD-3) with OpenFreeMap's free vector tiles (no key, OpenMapTiles schema, © OSM).
// Everything it loads goes through the wpc:// protocol: Cache Storage 'wp-map', gzip-compressed (CompressionStream),
// network first while online. "Save map for offline" (Settings → Data) downloads the trip's areas up to zoom 14
// (MapLibre draws closer zooms from those). The app switches to this map when the phone is offline and a map is saved;
// Google's map can't be stored offline (SDK and terms), so the two are separate.
const OFM = 'https://tiles.openfreemap.org', OFM_STYLE = OFM + '/styles/liberty', OFM_TJ = OFM + '/planet';
const OFM_ATTR = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
const OFM_FONTS = ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic'], OFM_RANGES = ['0-255', '256-511', '8192-8447'];
const offmap = () => store.get('offmap', null);
const useOffline = () => !!(offmap() && navigator.onLine === false && 'caches' in self);
const gz = typeof CompressionStream === 'function';
async function mcPut(c, url, buf) {
  const body = gz ? await new Response(new Blob([buf]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer() : buf;
  await c.put(url, new Response(body, { headers: { 'x-wp-gz': gz ? '1' : '0', 'x-wp-len': String(buf.byteLength) } }));
  return body.byteLength;
}
async function mcRead(r) {
  if (r.headers.get('x-wp-gz') !== '1') return r.arrayBuffer();
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
// Cached fetch: online → network (and keep a copy), else the copy. Returns an ArrayBuffer.
async function mcGet(url, signal, net = navigator.onLine !== false) {
  const c = await caches.open('wp-map');
  if (net) {
    try {
      const r = await fetch(url, { signal });
      if (r.ok) { const b = await r.arrayBuffer(); mcPut(c, url, b).catch(() => {}); return b; }
      if (r.status === 404 || r.status === 204) return new ArrayBuffer(0); // no tile here (sea, beyond the data)
    } catch (e) { if (e && e.name === 'AbortError') throw e; }
  }
  const hit = await c.match(url); if (hit) return mcRead(hit);
  throw new Error('offline: ' + url);
}
const mcJSON = async (url, net) => JSON.parse(new TextDecoder().decode(await mcGet(url, undefined, net)));
let maplibreP = null;
function maplibre() {
  if (!maplibreP) maplibreP = (async () => {
    if (!document.querySelector('link[href="vendor/maplibre/maplibre-gl.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'vendor/maplibre/maplibre-gl.css'; document.head.append(l); }
    await loadScript('vendor/maplibre/maplibre-gl.js');
    maplibregl.addProtocol('wpc', async (p, ac) => {
      let data;
      try { data = await mcGet('https://' + p.url.slice(6), ac.signal); }
      catch (e) { if (/\.pbf$/.test(p.url) && !(e && e.name === 'AbortError')) return { data: new ArrayBuffer(0) }; throw e; } // outside the saved areas: blank
      return { data: p.type === 'json' ? JSON.parse(new TextDecoder().decode(data)) : data };
    });
  })().catch(e => { maplibreP = null; throw e; });
  return maplibreP;
}
const wpc = u => u.replace(/^https:\/\//, 'wpc://');
// The style with every URL through the cache
async function ofmStyle() {
  const s = await mcJSON(OFM_STYLE), tj = await mcJSON(OFM_TJ);
  for (const [k, src] of Object.entries(s.sources)) {
    if (k === 'openmaptiles') { delete src.url; src.tiles = tj.tiles.map(wpc); src.minzoom = tj.minzoom || 0; src.maxzoom = tj.maxzoom || 14; src.attribution = OFM_ATTR; }
    else if (src.url) src.url = wpc(src.url);
    else if (src.tiles) src.tiles = src.tiles.map(wpc);
  }
  s.glyphs = wpc(s.glyphs); s.sprite = typeof s.sprite === 'string' ? wpc(s.sprite) : s.sprite.map(x => ({ ...x, url: wpc(x.url) }));
  return s;
}
// A MapLibre map with the same small API as NMap (native.js), so map.js treats both alike (bigMap.native → marker API)
class OMap {
  constructor(el) { this.el = el; this.native = true; this.offline = true; this.ev = {}; this.mk = []; this.user = null; this.attributionControl = { setPrefix() {}, addAttribution() {}, removeAttribution() {} }; }
  async init(center, zoom) {
    await maplibre();
    const style = await ofmStyle();
    if (this.dead) return;
    const m = this.m = new maplibregl.Map({ container: this.el, style, center: [center[1], center[0]], zoom, minZoom: 2, maxZoom: 19, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, fadeDuration: 0 });
    m.touchZoomRotate.disableRotation();
    m.on('click', e => { if (this.lp) { this.lp = false; return; } this.fire('click', { latlng: { lat: e.lngLat.lat, lng: e.lngLat.lng } }); });
    m.on('contextmenu', e => this.fire('contextmenu', { latlng: { lat: e.lngLat.lat, lng: e.lngLat.lng } }));
    m.on('moveend', () => this.fire('moveend')); m.on('zoomend', () => this.fire('zoomend'));
    m.on('dragstart', () => this.fire('dragstart'));
    // Long press on a touch screen = contextmenu (MapLibre only has it for the right mouse button)
    let t = 0, p0 = null;
    const stop = () => { clearTimeout(t); t = 0; };
    m.on('touchstart', e => { stop(); if (e.originalEvent.touches.length !== 1) return; p0 = e.point; const ll = e.lngLat; t = setTimeout(() => { t = 0; this.lp = true; setTimeout(() => { this.lp = false; }, 700); this.fire('contextmenu', { latlng: { lat: ll.lat, lng: ll.lng } }); }, 550); });
    m.on('touchmove', e => { if (t && p0 && Math.hypot(e.point.x - p0.x, e.point.y - p0.y) > 10) stop(); });
    m.on('touchend', stop); m.on('touchcancel', stop);
    await new Promise(r => m.once('load', r));
    m.addSource('wproute', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    m.addLayer({ id: 'wproute-case', type: 'line', source: 'wproute', filter: ['!', ['get', 'walk']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 9, 'line-opacity': .9 } });
    m.addLayer({ id: 'wproute-line', type: 'line', source: 'wproute', filter: ['!', ['get', 'walk']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 5 } });
    m.addLayer({ id: 'wproute-walk', type: 'line', source: 'wproute', filter: ['get', 'walk'], layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-dasharray': [.5, 2] } });
    this.padNow();
    if (this.pending) { const p = this.pending; this.pending = null; p(); }
  }
  on(e, f) { (this.ev[e] = this.ev[e] || []).push(f); return this; }
  fire(e, a) { for (const f of this.ev[e] || []) try { f(a || {}); } catch {} }
  ready(f) { if (this.m && this.m.getSource('wproute')) f(); else { const p = this.pending; this.pending = () => { if (p) p(); f(); }; } }
  padNow() {
    if (!this.m) return;
    const dk = desk(), top = dk ? 16 : ($('.msearch')?.getBoundingClientRect().bottom || 120) + 4;
    const bottom = dk ? 8 : (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ph')) || 240) + 4;
    this.m.setPadding({ top, bottom: Math.min(bottom, innerHeight - top - 60), left: 0, right: 0 });
  }
  getCenter() { if (!this.m) return { lat: 0, lng: 0 }; const c = this.m.getCenter(); return { lat: c.lat, lng: c.lng }; }
  getZoom() { return this.m ? this.m.getZoom() : 2; }
  getBounds() { return this.m ? this.m.getBounds() : { getNorth: () => 0, getSouth: () => 0, getEast: () => 0, getWest: () => 0 }; }
  setView(c, z, o = {}) { const [lat, lng] = Array.isArray(c) ? c : [c.lat, c.lng]; this.ready(() => this.m[o.animate ? 'easeTo' : 'jumpTo']({ center: [lng, lat], zoom: z ?? this.m.getZoom() })); return this; }
  flyTo(c, z) { const [lat, lng] = Array.isArray(c) ? c : [c.lat, c.lng]; this.ready(() => this.m.flyTo({ center: [lng, lat], zoom: z ?? this.m.getZoom() })); return this; }
  fitBounds(pts, o = {}) {
    const ll = (Array.isArray(pts) ? pts : [[pts.getSouth(), pts.getWest()], [pts.getNorth(), pts.getEast()]]).map(p => Array.isArray(p) ? p : [p.lat, p.lng]);
    const la = ll.map(p => +p[0]), lo = ll.map(p => +p[1]);
    const tl = o.paddingTopLeft || o.padding || [20, 20], br = o.paddingBottomRight || o.padding || [20, 20];
    this.ready(() => { this.m.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); this.m.fitBounds([[Math.min(...lo), Math.min(...la)], [Math.max(...lo), Math.max(...la)]], { padding: { left: tl[0], top: tl[1], right: br[0], bottom: Math.min(br[1], innerHeight - tl[1] - 60) }, maxZoom: o.maxZoom || 17, animate: o.animate !== false }); });
    return this;
  }
  invalidateSize() { this.ready(() => { this.m.resize(); this.padNow(); }); }
  setMarkers(list) {
    this.ready(() => {
      this.mk.forEach(k => k.remove()); this.mk = [];
      for (const p of list) {
        const el = document.createElement('div'); el.className = 'mpinw'; el.style.zIndex = String(p.z || 0);
        el.innerHTML = `<span class="mpin ${p.kind}${p.sel ? ' sel' : ''}">${ico({ fav: 'star', stay: 'bed', plan: 'ticket', place: 'pin', res: 'pin' }[p.kind] || 'pin', 'xs')}</span>${p.sel || p.kind === 'stay' ? `<span class="mlab">${esc(p.title || '')}</span>` : ''}`;
        el.title = p.title || '';
        el.addEventListener('click', e => { e.stopPropagation(); p.onClick && p.onClick(); });
        this.mk.push(new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([p.lng, p.lat]).addTo(this.m));
      }
    });
  }
  setUser(pos) {
    this.ready(() => {
      if (this.user) { this.user.remove(); this.user = null; }
      if (pos) { const el = document.createElement('div'); el.className = 'omyou'; this.user = new maplibregl.Marker({ element: el }).setLngLat([pos.lng, pos.lat]).addTo(this.m); }
    });
  }
  setRoute(segs) {
    this.ready(() => this.m.getSource('wproute').setData({ type: 'FeatureCollection', features: (segs || []).filter(g => g.pts && g.pts.length > 1).map(g => ({ type: 'Feature', properties: { color: g.color || '#4B4FC9', walk: !!g.walk }, geometry: { type: 'LineString', coordinates: g.pts.map(([a, b]) => [b, a]) } })) }));
  }
  remove() { this.dead = true; this.mk.forEach(k => k.remove()); if (this.m) this.m.remove(); this.m = null; }
}

// ---- saving the trip's areas
const lon2x = (lng, z) => Math.floor((lng + 180) / 360 * 2 ** z);
const lat2y = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); };
// Pins grouped into areas (within 25 km of each other), each padded by about 4 km
function offAreas() {
  const pts = items.filter(hasLL).map(x => ({ lat: +x.lat, lng: +x.lng })), areas = [];
  for (const p of pts) {
    const a = areas.find(a => distM(p, { lat: (a.s + a.n) / 2, lng: (a.w + a.e) / 2 }) < 25e3);
    if (a) { a.s = Math.min(a.s, p.lat); a.n = Math.max(a.n, p.lat); a.w = Math.min(a.w, p.lng); a.e = Math.max(a.e, p.lng); }
    else areas.push({ s: p.lat, n: p.lat, w: p.lng, e: p.lng });
  }
  return areas.map(a => { const dy = .054, dx = .054 / Math.max(.2, Math.cos((a.s + a.n) / 2 * Math.PI / 180)); return { s: a.s - dy, n: a.n + dy, w: a.w - dx, e: a.e + dx }; });
}
function offTiles(areas, maxZ = 14) {
  const set = new Set();
  for (const a of areas) for (let z = 0; z <= maxZ; z++) {
    const x0 = lon2x(a.w, z), x1 = lon2x(a.e, z), y0 = lat2y(a.n, z), y1 = lat2y(a.s, z);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) set.add(z + '/' + x + '/' + y);
  }
  return [...set];
}
let offRun = null;
async function offSave() {
  if (offRun) return;
  if (!('caches' in self)) return toast('This device can’t store maps.');
  if (navigator.onLine === false) return toast('You’re offline. Connect to download the map.');
  let areas = offAreas();
  if (!areas.length) { const c = await tripCenter(); if (c) areas = [{ s: c[0] - .08, n: c[0] + .08, w: c[1] - .1, e: c[1] + .1 }]; }
  if (!areas.length) return toast('Add places with an address first, so the map knows where your trip is.');
  let list = offTiles(areas);
  if (list.length > 6000) list = offTiles(areas, 13);
  const run = offRun = { done: 0, total: 0, bytes: 0, fail: 0, stop: false };
  try {
    const c = await caches.open('wp-map');
    const tj = JSON.parse(new TextDecoder().decode(await mcGet(OFM_TJ))), st = JSON.parse(new TextDecoder().decode(await mcGet(OFM_STYLE)));
    const sp = typeof st.sprite === 'string' ? st.sprite : st.sprite[0].url;
    const urls = [...[sp + '.json', sp + '.png', sp + '@2x.json', sp + '@2x.png'], ...OFM_FONTS.flatMap(f => OFM_RANGES.map(r => st.glyphs.replace('{fontstack}', encodeURIComponent(f)).replace('{range}', r))),
      ...list.map(k => { const [z, x, y] = k.split('/'); return tj.tiles[0].replace('{z}', z).replace('{x}', x).replace('{y}', y); })];
    // the low-zoom shaded relief (raster tiles listed in the style)
    for (const src of Object.values(st.sources)) if (src.tiles) for (const k of offTiles(areas, Math.min(6, src.maxzoom || 6))) { const [z, x, y] = k.split('/'); urls.push(src.tiles[0].replace('{z}', z).replace('{x}', x).replace('{y}', y)); }
    run.total = urls.length; offShow();
    let i = 0;
    const work = async () => {
      while (i < urls.length && !run.stop) {
        const u = urls[i++];
        try {
          const r = await fetch(u); if (r.ok) run.bytes += await mcPut(c, u, await r.arrayBuffer()); else if (r.status !== 404 && r.status !== 204) run.fail++;
        } catch { run.fail++; }
        run.done++; if (run.done % 10 === 0) offShow();
      }
    };
    await Promise.all(Array.from({ length: 6 }, work));
    if (run.stop) return toast('Download stopped.');
    if (run.fail > run.total / 10) return toast('Part of the map didn’t download. Try again with a better connection.');
    store.set('offmap', { at: Date.now(), n: run.total, mb: +(run.bytes / 1048576).toFixed(1), areas: areas.length, trip: trip.id });
    toast('Map saved for offline use');
  } catch { toast('The map didn’t download. Try again later.'); }
  finally { offRun = null; offShow(); }
}
async function offDelete() {
  if (offRun) offRun.stop = true;
  try { await caches.delete('wp-map'); } catch {}
  localStorage.removeItem('wp:offmap');
  toast('Offline map deleted'); offShow();
  if (bigMap && bigMap.offline) rebuildMap();
}
function offHTML() {
  const o = offmap(), r = offRun;
  const state = r ? `Downloading… ${r.total ? Math.round(r.done / r.total * 100) : 0}%`
    : o ? `Saved ${new Date(o.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${o.areas} area${o.areas === 1 ? '' : 's'}${o.mb ? ' · ' + o.mb + ' MB' : ''}`
    : 'Not saved';
  return `<div class="row between"><span>${ico('map', 's')} Offline map <span class="small muted" id="offst">${state}</span></span>${info('Downloads OpenFreeMap’s map of the areas around your trip’s places, stored compressed on this phone. With no connection the app shows it in place of Google’s map. Map data © OpenStreetMap contributors.')}</div>
    ${store.get('mshotErr', '') ? `<p class="fine">Map blur under sheets didn’t work: ${esc(store.get('mshotErr', ''))}</p>` : ''}
    <div class="btns">${r ? '<button class="btn tonal" data-offdel>Stop</button>' : `<button class="btn tonal" data-offsave>${o ? 'Update' : 'Save map for offline'}</button>${o ? '<button class="btn plain" data-offdel>Delete</button>' : ''}`}</div>`;
}
function offShow() { const el = $('#offmap'); if (el) el.innerHTML = offHTML(); }
// Rebuild the map in place (style or online state changed)
async function rebuildMap() {
  if (!bigMap) return;
  const c = bigMap.getCenter(), z = bigMap.getZoom();
  store.set('map:' + trip.id, { c: [+(+c.lat).toFixed(5), +(+c.lng).toFixed(5)], z: Math.round(z) });
  bigMap.remove(); bigMap = null; mLayer = userLayer = routeLayer = null; mRoute = null; tileLayer = null;
  $('#bigmap')?.replaceChildren(); await initBigMap();
}
const offWant = () => !!bigMap && !!bigMap.offline !== useOffline();
addEventListener('offline', () => { if (offWant()) { rebuildMap(); toast('Offline: showing the saved map'); } });
addEventListener('online', () => { if (offWant()) rebuildMap(); });
