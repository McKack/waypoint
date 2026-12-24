// ============ NATIVE (Android app built with Capacitor; see android/) ============
// In the browser none of this runs: NATIVE is false and every caller keeps its web path.
// Plugins: WidgetBridge and GoogleAuth live in android/app/src/main/java/io/github/mckack/waypoint;
// Filesystem, Share and TextToSpeech are Capacitor plugins from npm.
const NATIVE = !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
const nPlugs = {}, nPlug = n => NATIVE && Capacitor.registerPlugin ? nPlugs[n] || (nPlugs[n] = Capacitor.registerPlugin(n)) : null;
const NP = NATIVE ? { widgets: nPlug('WidgetBridge'), gauth: nPlug('GoogleAuth'), fs: nPlug('Filesystem'), share: nPlug('Share'), tts: nPlug('TextToSpeech') } : {};
if (NATIVE) document.documentElement.classList.add('native');

// Home screen widgets read what the app last sent: the trip's place and time zones, currencies and the rate.
let wT = 0, wLast = '';
function widgetSync() {
  if (!NATIVE || !NP.widgets) return;
  clearTimeout(wT);
  wT = setTimeout(() => {
    const f = fxLive();
    const d = { dest: trip.place || trip.name || '', destTz: trip.tz || 'UTC', home: trip.homeCity || 'Home', homeTz: trip.homeTz || 'UTC', cur: trip.cur || '', curSym: trip.curSym || '', homeCur: trip.home || '', homeSym: trip.homeSym || '', rate: rate(), rateDate: f ? f.date : '', live: !trip.rateManual, hue: +trip.hue || 268 };
    // Up next widget: the next few rows of the itinerary; the widget picks the first one still ahead, so it stays right while the app is closed
    try {
      const M = model(), now = Date.now(), today = ymd(now, trip.tz);
      d.next = M.items.filter(x => isUpcoming(x, now, today)).slice(0, 8).map(x => ({ id: x.id || '', t: itemTitle(x), ms: x.allDay ? 0 : x.ms, day: x.allDay ? x.day : '', tz: x.k === 'fl' ? x.f.F.tz : trip.tz, ic: x.k === 'fl' ? 'fl' : x.k === 'act' ? 'act' : x.k === 'cal' ? 'cal' : 'stay' }));
      if (M.flights.length) { d.start = +M.start; d.end = +M.end; }
      // Map widget: upcoming entries that are on the map (the first one is the focus) and where you're staying
      const seen = new Set(), pin = (x, it) => ({ id: it.id, lat: +it.lat, lng: +it.lng, kind: isSaved(it) ? 'fav' : it.cat === 'stay' ? 'stay' : it.cat === 'place' ? 'place' : 'plan', t: x ? itemTitle(x) : it.name, ms: x && !x.allDay ? x.ms : 0, day: x && x.allDay ? x.day : '' });
      d.pins = M.items.filter(x => isUpcoming(x, now, today) && x.k !== 'fl').map(x => [x, items.find(i => i.id === x.id)]).filter(([x, it]) => it && hasLL(it) && !seen.has(it.id) && seen.add(it.id)).slice(0, 5).map(([x, it]) => pin(x, it));
      const st = M.stays.find(s => s.i <= now && now < s.o && hasLL(s)) || M.stays.find(s => s.i > now && hasLL(s));
      d.stay = st ? pin(null, items.find(i => i.id === st.id) || st) : null;
      // Clock widget weather (MET Norway): roughly where you're staying and the home city, rounded to about a kilometre
      const wx = d.stay || d.pins[0]; if (wx) { d.wLat = Math.round(wx.lat * 100) / 100; d.wLng = Math.round(wx.lng * 100) / 100; }
      const hl = homeLL(); if (hl) { d.hLat = Math.round(hl.lat * 100) / 100; d.hLng = Math.round(hl.lng * 100) / 100; }
      // Stay widget: tonight's stay (or the next one), with the address in the local script for taxi drivers
      const sn = M.stays.find(s => s.i <= now && now < s.o) || M.stays.find(s => s.i > now), si = sn && items.find(i => i.id === sn.id);
      d.stayCard = si ? { id: si.id, name: si.name || '', local: si.local || '', addr: si.addrLocal || addrOf(si) || '', i: +sn.i || 0, o: +sn.o || 0, tz: itemTz(si) } : null;
      // Phrase of the day widget (Japan): short phrases without slots; the widget picks one by the date
      d.phrases = typeof SPEAK !== 'undefined' && isJa() ? SPEAK.filter(p => !p.toks.some(t => t.slot) && !/^(num|color|meds)$/.test(p.c)).map(p => ({ i: p.i, jp: p.toks.map(t => t.jp).join(''), kana: p.toks.map(t => t.kana).join(''), ro: p.toks.map(t => t.ro).join(' '), m: p.m })) : [];
    } catch { d.next = []; }
    { const t = numTab(); d.digits = t ? t.say : []; } // the taxi notification says the car's number with these
    d.taxi = store.get('drv', []); // taxi widget: places shown to a driver, newest first
    const s = JSON.stringify(d); if (s === wLast) return; wLast = s;
    NP.widgets.set({ data: s }).catch(() => {});
  }, 800);
}

// Where the home city is, for the clock widget's home weather: looked up once per city name with Photon (keyless), kept in store homeLL
let homeAsk = '';
function homeLL() {
  const q = String(trip.homeCity || '').trim(); if (!q || q === 'Home') return null;
  const c = store.get('homeLL', null); if (c && c.q === q) return c.lat != null ? c : null;
  if (homeAsk !== q) { homeAsk = q;
    fetch('https://photon.komoot.io/api/?limit=1&lang=en&osm_tag=place&q=' + encodeURIComponent(q)).then(r => r.json()).then(j => {
      const f = j.features && j.features[0], [lng, lat] = f ? f.geometry.coordinates : [];
      store.set('homeLL', { q, lat: f ? lat : null, lng: f ? lng : null }); if (f) { wLast = ''; widgetSync(); }
    }).catch(() => { setTimeout(() => { homeAsk = ''; }, 6e4); }); }
  return null;
}

// Links back into the app (io.github.mckack.waypoint://…), e.g. from the OpenRouter sign-in relay page: Capacitor's App plugin
let nLinkAt = 0; // when the app was last opened through a link (widgets, shared things)
function nOnAppUrl(cb0) {
  const cb = u => { if (u) nLinkAt = Date.now(); cb0(u); };
  if (!NATIVE) return;
  const A = nPlug('App'); if (!A) return;
  try { A.addListener('appUrlOpen', e => cb(e && e.url)); } catch {}
  A.getLaunchUrl().then(r => r && r.url && cb(r.url)).catch(() => {});
}

// Widgets open an entry with io.github.mckack.waypoint://open?id=… (its details sheet), a tab with ://open?view=money,
// a stay's driver card with ://open?driver=…, or say a phrase with ://open?say=<phrase index>
nOnAppUrl(u => {
  const sh = /^io\.github\.mckack\.waypoint:\/\/share\?(.*)$/.exec(u || ''); if (sh) return setTimeout(() => readText(new URLSearchParams(sh[1]).get('text') || ''), 300);
  const sf = /^io\.github\.mckack\.waypoint:\/\/sharefile\?(.*)$/.exec(u || ''); if (sf) return sharedFile(new URLSearchParams(sf[1]));
  const en = /^io\.github\.mckack\.waypoint:\/\/entry\?d=([01][A-Za-z0-9_-]+)/.exec(u || ''); if (en) return setTimeout(async () => { const it = await entryFrom(en[1]); if (it) importSheet(it); else toast('That shared entry couldn’t be read'); }, 300);
  const jn = /^io\.github\.mckack\.waypoint:\/\/join\?(.*)$/.exec(u || ''); if (jn) { const c = new URLSearchParams(jn[1]).get('code'); if (c) setTimeout(() => joinSheet(c), 300); return; }
  const m = /^io\.github\.mckack\.waypoint:\/\/open\b(.*)$/.exec(u || ''); if (!m) return;
  const q = new URLSearchParams(m[1].replace(/^[^?]*\?/, '')), id = q.get('id'), v = q.get('view'), dr = q.get('driver'), say = q.get('say');
  if (q.get('taxi')) return setTimeout(async () => { await rideSync(); taxiAct({ taxi: '' }); }, 400);
  setTimeout(() => {
    if (dr && items.some(i => i.id === dr)) { const b = document.createElement('button'); b.dataset.driver = dr; b.hidden = true; document.body.append(b); b.click(); b.remove(); }
    else if (say != null && typeof SPEAK !== 'undefined' && SPEAK[+say]) { location.hash = 'local'; setTimeout(() => { const b = document.createElement('button'); b.dataset.say = say; b.hidden = true; document.body.append(b); b.click(); b.remove(); }, 400); }
    else if (id && items.some(i => i.id === id)) { if (view !== 'map') location.hash = 'map'; setTimeout(() => openDetail(id), view === 'map' ? 0 : 350); }
    else if (v && TITLES[v]) location.hash = v;
  }, 250);
});

// Speech: Android's web view has no speechSynthesis, so use the system text-to-speech
async function nSpeak(text) {
  try { await NP.tts.stop().catch(() => {}); await NP.tts.speak({ text, lang: trip.lang && trip.lang.length > 2 ? trip.lang : (trip.lang === 'ja' || !trip.lang ? 'ja-JP' : trip.lang), rate: .9 }); }
  catch { toast('Couldn’t play audio. Check that a Japanese voice is installed in Android’s text-to-speech settings.'); }
}

// Backups: write the file to the app's cache, then open Android's share sheet (save to Drive, Files, send, …)
async function nSaveFile(name, text) {
  const r = await NP.fs.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
  try { await NP.share.share({ title: name, url: r.uri, dialogTitle: 'Save or send the backup' }); }
  catch (e) { if (!/cancel/i.test(String(e && e.message))) throw e; }
}

// Google sign-in: Google blocks its web sign-in inside apps, so the app asks Android's own Google account
// (Authorization API). It can renew the hour-long token silently once you have said yes.
async function nGoogleToken(interactive) {
  // The wider calendar access is optional: silent renewals only ask for it once it has been given, and saying no leaves the rest working
  const wide = store.get('g:wide', false), all = Object.values(G_SCOPES), some = Object.entries(G_SCOPES).filter(([k]) => !G_WIDE.includes(k)).map(([, s]) => s);
  const ask = wide || (interactive && gMergeOn() && !store.get('g:wideNo'));
  let scopes = ask ? all : some, r;
  try {
    try { r = await NP.gauth.authorize({ scopes, interactive: !!interactive }); }
    catch (e) { if (!ask || wide || !gOn()) throw e; store.set('g:wideNo', true); scopes = some; r = await NP.gauth.authorize({ scopes, interactive: false }); }
    if (wide && !interactive && !(r && r.accessToken)) { store.set('g:wide', false); scopes = some; r = await NP.gauth.authorize({ scopes, interactive: false }); } // taken away again
  }
  catch (e) { const m = String(e && e.message || e); throw Object.assign(new Error(m), { code: /cancel/i.test(m) ? 'popup_closed' : 'denied' }); }
  if (!r || !r.accessToken) { if (!interactive) return null; throw Object.assign(new Error('Google didn’t give access'), { code: 'denied' }); }
  const got = new Set(r.grantedScopes || scopes);
  const granted = Object.fromEntries(Object.entries(G_SCOPES).map(([k, s]) => [k, got.has(s)]));
  if (ask) { const ok = G_WIDE.every(k => granted[k]); store.set('g:wide', ok); if (interactive) store.set('g:wideNo', !ok); }
  const tok = { token: r.accessToken, exp: Date.now() + 50 * 6e4, granted, native: true };
  store.set('g:tok', tok); G.token = tok.token; G.granted = granted;
  return tok.token;
}

// ---- Native Google map (Android): Google's Maps SDK is free with no usage limit in apps.
// The map is drawn by Android underneath a see-through page; NMap gives map.js the few Leaflet-style calls it uses
// (setView, flyTo, fitBounds, getCenter, getZoom, getBounds, on, remove), plus setMarkers / setUser for the pins.
// Needs a Maps SDK key restricted to this app (manifest placeholder from WP_MAPS_KEY); without one the app keeps Leaflet.
let nGMap = false;
// App icon looks (Android launcher aliases, AppInfo.icon / setIcon); previews in icons/app
const APP_ICONS = [['navy', 'Navy'], ['midnight', 'Midnight'], ['sunset', 'Sunset'], ['forest', 'Forest'], ['white', 'White'], ['purple', 'Purple']];
if (NATIVE) setTimeout(() => nPlug('AppInfo').icon().then(r => { if (r && r.name && r.name !== store.get('appIcon', 'navy')) { store.set('appIcon', r.name); document.documentElement.dataset.icon = r.name; if (view === 'settings') render(true); } }).catch(() => {}), 1500);
async function setAppIcon(k) {
  if (!NATIVE || k === store.get('appIcon', 'navy')) return;
  try { await nPlug('AppInfo').setIcon({ name: k }); store.set('appIcon', k); document.documentElement.dataset.icon = k; render(true); toast('App icon changed. Your home screen may take a moment to update.'); }
  catch { toast('Couldn’t change the app icon'); }
}
// Text in a picture, read on the phone (ML Kit via Play services; AppInfo.ocr). '' when unavailable.
async function nOcr(blob) {
  if (!NATIVE) return '';
  try { const ja = /^ja/.test(trip.lang || '') || /[\u3040-\u30ff\u4e00-\u9fff]/.test(trip.place || ''); const r = await nPlug('AppInfo').ocr({ data: await blobB64(blob), ja }); return String(r && r.text || '').trim(); }
  catch { return ''; }
}
const nInfo = NATIVE ? (async () => { try { const r = await nPlug('AppInfo').info(); nGMap = !!(r && r.mapsKey); } catch {} return nGMap; })() : Promise.resolve(false);
async function nMapsLib() {
  if (window.capacitorCapacitorGoogleMaps) return window.capacitorCapacitorGoogleMaps;
  window.capacitorExports = window.capacitorExports || { Capacitor: window.Capacitor, registerPlugin: (...a) => Capacitor.registerPlugin(...a), WebPlugin: class {} };
  window.markerclusterer = window.markerclusterer || {};
  await loadScript('vendor/capacitor-google-maps.js');
  return window.capacitorCapacitorGoogleMaps;
}
const DARK_STYLE = '[{"elementType":"geometry","stylers":[{"color":"#1d2030"}]},{"elementType":"labels.text.fill","stylers":[{"color":"#a3a6c2"}]},{"elementType":"labels.text.stroke","stylers":[{"color":"#1d2030"}]},{"featureType":"poi","elementType":"geometry","stylers":[{"color":"#24283a"}]},{"featureType":"poi.park","elementType":"geometry","stylers":[{"color":"#1f3329"}]},{"featureType":"road","elementType":"geometry","stylers":[{"color":"#343850"}]},{"featureType":"road.highway","elementType":"geometry","stylers":[{"color":"#4a4f6e"}]},{"featureType":"transit","elementType":"geometry","stylers":[{"color":"#2c3046"}]},{"featureType":"water","elementType":"geometry","stylers":[{"color":"#121524"}]}]';
class NMap {
  constructor(el) { this.el = el; this.native = true; this.cam = { lat: 0, lng: 0, zoom: 2, b: null }; this.ev = {}; this.mk = new Map(); this.ids = []; this.user = null; this.pad = null; this.attributionControl = { setPrefix() {}, addAttribution() {}, removeAttribution() {} }; }
  async init(center, zoom) {
    const lib = await nMapsLib();
    document.documentElement.classList.add('nmap');
    this.cam = { lat: center[0], lng: center[1], zoom, b: null };
    this.m = await lib.GoogleMap.create({ id: 'wp-' + Date.now(), element: this.el, apiKey: '', forceCreate: true,
      config: { center: { lat: center[0], lng: center[1] }, zoom, minZoom: 3, androidLiteMode: false, ...(isDark() ? { styles: JSON.parse(DARK_STYLE) } : {}) } });
    if (this.dead) { this.m.destroy().catch(() => {}); return; }
    await this.m.setOnCameraIdleListener(d => { const b = d.bounds || {}; this.cam = { lat: d.latitude, lng: d.longitude, zoom: d.zoom, b }; this.fire('zoomend'); this.fire('moveend'); });
    await this.m.setOnCameraMoveStartedListener(d => { if (d && d.isGesture !== false) this.fire('dragstart'); });
    await this.m.setOnMapClickListener(d => this.fire(d.longPress ? 'contextmenu' : 'click', { latlng: { lat: d.latitude, lng: d.longitude }, poi: d.poi || null }));
    await this.m.setOnMarkerClickListener(d => { const f = this.mk.get(d.markerId); if (f) f(); });
    const pg = nPlug('CapacitorGoogleMaps'); if (pg && pg.addListener) try { const l = pg.addListener('wpCam', d => { if (this.m && d.mapId === this.m.id) this.fire('cam', { lat: d.latitude, lng: d.longitude, zoom: d.zoom }); }); Promise.resolve(l).then(h => { if (this.dead) h && h.remove && h.remove(); else this.camL = h; }, () => {}); } catch {}
    this.padNow(); this.rest();
    if (this.pending) { const p = this.pending; this.pending = null; p(); }
  }
  on(e, f) { (this.ev[e] = this.ev[e] || []).push(f); return this; }
  fire(e, a) { for (const f of this.ev[e] || []) try { f(a || {}); } catch {} }
  // The map's renderer pauses once it has been still for a second (scripts/patch-maps.js): wake it before changing anything on it
  wake() { const p = nPlug('CapacitorGoogleMaps'); if (p && this.m) p.wpWake({ id: this.m.id }).catch(() => {}); }
  rest() { const p = nPlug('CapacitorGoogleMaps'); if (p && this.m) p.wpRest({ id: this.m.id, on: store.get('mapRest', true) }).catch(() => {}); }
  ready(f) { if (this.m) { this.wake(); f(); } else { const p = this.pending; this.pending = () => { if (p) p(); f(); }; } }
  // Keep Google's logo and the camera clear of the search bar and the panel
  padNow() {
    if (!this.m) return;
    const r = devicePixelRatio || 1, dk = desk(), top = dk ? 16 : measure().sBottom + 4;
    const bottom = dk ? 8 : mapPad() + 4;
    const left = dk && !store.get('mSideHide', false) ? ($('#mpanel')?.getBoundingClientRect().right || 0) : 0;
    const p = { top: Math.round(top * r), bottom: Math.round(bottom * r), left: Math.round(left * r), right: 0 }, k = JSON.stringify(p);
    if (k !== this.pad) { this.pad = k; this.m.setPadding(p).catch(() => {}); }
  }
  getCenter() { return { lat: this.cam.lat, lng: this.cam.lng }; }
  getZoom() { return this.cam.zoom; }
  getBounds() { const b = this.cam.b || {}, sw = b.southwest || { lat: this.cam.lat, lng: this.cam.lng }, ne = b.northeast || sw; return { getNorth: () => ne.lat, getSouth: () => sw.lat, getEast: () => ne.lng, getWest: () => sw.lng }; }
  setView(c, z, o = {}) { const [lat, lng] = Array.isArray(c) ? c : [c.lat, c.lng]; this.cam = { ...this.cam, lat, lng, zoom: z ?? this.cam.zoom }; this.ready(() => this.m.setCamera({ coordinate: { lat, lng }, zoom: z ?? this.cam.zoom, animate: !!o.animate }).catch(() => {})); return this; }
  flyTo(c, z) { return this.setView(c, z, { animate: true }); }
  fitBounds(pts, o = {}) {
    const ll = (Array.isArray(pts) ? pts : [pts.getSouthWest ? [pts.getSouth(), pts.getWest()] : pts[0], pts.getNorthEast ? [pts.getNorth(), pts.getEast()] : pts[1]]).map(p => Array.isArray(p) ? p : [p.lat, p.lng]);
    const la = ll.map(p => +p[0]), lo = ll.map(p => +p[1]), s = Math.min(...la), n = Math.max(...la), w = Math.min(...lo), e = Math.max(...lo);
    this.ready(() => { this.padNow(); this.m.fitBounds({ southwest: { lat: s, lng: w }, northeast: { lat: n, lng: e }, center: { lat: (s + n) / 2, lng: (w + e) / 2 } }, Math.round(28 * (devicePixelRatio || 1))).catch(() => {}); });
    return this;
  }
  invalidateSize() { this.ready(() => this.padNow()); }
  // Pins: [{lat, lng, kind, sel, title, z, onClick}]
  setMarkers(list) {
    // The same pins again (most redraws): keep them on the map, only take over the new tap handlers
    const key = JSON.stringify(list); this.pins = list; if (key === this.mkKey) { this.ids.forEach((id, i) => this.mk.set(id, () => this.pins[i] && this.pins[i].onClick())); return; } this.mkKey = key;
    this.ready(async () => {
      const old = this.ids; this.ids = []; this.mk.clear();
      if (old.length) await this.m.removeMarkers(old).catch(() => {});
      if (!list.length) return;
      const ms = list.map(p => { const s = p.sel ? 48 : 40; return { coordinate: { lat: p.lat, lng: p.lng }, title: p.title || '', iconUrl: `icons/pins/${p.kind}${p.sel ? '-sel' : ''}.png`, iconSize: { width: s, height: s }, iconAnchor: { x: s / 2, y: s / 2 }, zIndex: p.z || 0 }; });
      const ids = await this.m.addMarkers(ms).catch(() => { this.mkKey = ''; return []; });
      this.ids = ids || []; this.ids.forEach((id, i) => this.mk.set(id, list === this.pins ? list[i].onClick : () => this.pins[i] && this.pins[i].onClick()));
    });
  }
  setUser(pos) {
    const at = pos ? (+pos.lat).toFixed(5) + ',' + (+pos.lng).toFixed(5) : ''; if (at === this.userAt) return; this.userAt = at;
    this.ready(async () => {
      if (this.user) { await this.m.removeMarker(this.user).catch(() => {}); this.user = null; }
      if (pos) this.user = await this.m.addMarker({ coordinate: { lat: pos.lat, lng: pos.lng }, iconUrl: 'icons/pins/you.png', iconSize: { width: 26, height: 26 }, iconAnchor: { x: 13, y: 13 }, zIndex: 900 }).catch(() => null);
    });
  }
  // Directions: route segments [{pts: [[lat, lng], …], color, walk}] or null to clear
  setRoute(segs) {
    this.ready(async () => {
      if (this.route) { await this.m.removePolylines(this.route).catch(() => {}); this.route = null; }
      const px = devicePixelRatio || 1, ls = (segs || []).filter(g => g.pts && g.pts.length > 1).map(g => ({ path: g.pts.map(([lat, lng]) => ({ lat, lng })), strokeColor: g.color || '#4B4FC9', strokeOpacity: g.walk ? .7 : .95, strokeWeight: Math.round((g.walk ? 3 : 5) * px), geodesic: false, zIndex: 50 }));
      if (ls.length) this.route = await this.m.addPolylines(ls).catch(() => null);
    });
  }
  remove() { this.dead = true; if (this.camL && this.camL.remove) this.camL.remove(); document.documentElement.classList.remove('nmap'); if (this.m) this.m.destroy().catch(() => {}); this.m = null; }
}
