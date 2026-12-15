// ============ NATIVE (Android app built with Capacitor; see android/) ============
// In the browser none of this runs: NATIVE is false and every caller keeps its web path.
// Plugins: WidgetBridge and GoogleAuth live in android/app/src/main/java/io/github/mckack/waypoint;
// Filesystem, Share and TextToSpeech are Capacitor plugins from npm.
const NATIVE = !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
const nPlug = n => NATIVE && Capacitor.registerPlugin ? Capacitor.registerPlugin(n) : null;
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
    const s = JSON.stringify(d); if (s === wLast) return; wLast = s;
    NP.widgets.set({ data: s }).catch(() => {});
  }, 800);
}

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
  const scopes = Object.values(G_SCOPES);
  let r;
  try { r = await NP.gauth.authorize({ scopes, interactive: !!interactive }); }
  catch (e) { const m = String(e && e.message || e); throw Object.assign(new Error(m), { code: /cancel/i.test(m) ? 'popup_closed' : 'denied' }); }
  if (!r || !r.accessToken) return null;
  const got = new Set(r.grantedScopes || scopes);
  const granted = Object.fromEntries(Object.entries(G_SCOPES).map(([k, s]) => [k, got.has(s)]));
  const tok = { token: r.accessToken, exp: Date.now() + 50 * 6e4, granted, native: true };
  store.set('g:tok', tok); G.token = tok.token; G.granted = granted;
  return tok.token;
}
