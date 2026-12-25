// ============ TAXI NUMBER AND PERMISSIONS ============
// Your taxi's number and how to say it, digit by digit, in the trip's language. In the app, TaxiListener.java reads it from the
// notifications of taxi apps (GO, S.RIDE, DiDi, Uber …) once notification access is on; typing it or a screenshot works too.
// Digits 0 to 9: how to say them | how they're written (only when that differs)
const NUM_SAY = {
  ja: 'zero ichi ni san yon go roku nana hachi kyū|ゼロ いち に さん よん ご ろく なな はち きゅう', ko: 'gong il i sam sa o yuk chil pal gu|공 일 이 삼 사 오 육 칠 팔 구',
  zh: 'líng yī èr sān sì wǔ liù qī bā jiǔ|零 一 二 三 四 五 六 七 八 九', 'zh-HK': 'ling yat yi saam sei ng luk chat baat gau|零 一 二 三 四 五 六 七 八 九',
  th: 'sǔun nùeng sǒng sǎam sìi hâa hòk jèt pàet gâo|ศูนย์ หนึ่ง สอง สาม สี่ ห้า หก เจ็ด แปด เก้า', vi: 'không một hai ba bốn năm sáu bảy tám chín',
  en: 'zero one two three four five six seven eight nine', fr: 'zéro un deux trois quatre cinq six sept huit neuf', de: 'null eins zwei drei vier fünf sechs sieben acht neun',
  es: 'cero uno dos tres cuatro cinco seis siete ocho nueve', it: 'zero uno due tre quattro cinque sei sette otto nove', pt: 'zero um dois três quatro cinco seis sete oito nove',
  nl: 'nul een twee drie vier vijf zes zeven acht negen', nb: 'null en to tre fire fem seks sju åtte ni', sv: 'noll ett två tre fyra fem sex sju åtta nio', da: 'nul en to tre fire fem seks syv otte ni'
};
const numTab = () => { const l = trip.lang || 'en', t = NUM_SAY[l] || NUM_SAY[l.slice(0, 2)]; if (!t) return null; const [say, own] = t.split('|').map(s => s.split(' ')); return { say, own: own || null }; };
// '5-20' → [{c: '5', say: 'go', own: 'ご'}, …]; letters stay as they are
const numParts = s => { const t = numTab(); return [...String(s).toUpperCase()].filter(c => /[\p{L}\d]/u.test(c)).map(c => /\d/.test(c) && t ? { c, say: t.say[+c], own: t.own ? t.own[+c] : t.say[+c] } : { c, say: c, own: c }); };
const numSay = s => numParts(s).map(p => p.say).join('-');
const TX = { ride: null, typed: '', at: 0 };
async function rideSync() {
  if (!NATIVE) return; let r = null; try { r = (await nPlug('Access').ride()).ride || null; } catch { return; }
  if (JSON.stringify(r) === JSON.stringify(TX.ride)) return; TX.ride = r;
  if ($('#sheet').open && $('#taxinum')) { if (!TX.typed) taxiSheet(); } else if (view === 'map') safeRender();
}
// On Today while a ride is on
const taxiCard = () => { const r = TX.ride; return r && r.num ? `<article class="card txc tap" data-taxi tabindex="0"><div class="tone">${ico('car')}</div><div><span class="small muted">Your taxi${r.app ? ' · ' + esc(r.app) : ''}</span><b>${esc(r.num)}</b><span class="txs">${esc(numSay(r.num))}</span>${r.plate ? `<span class="small muted">${esc(r.plate)}</span>` : ''}</div>${ico('chev', 's')}</article>` : ''; };
const taxiBig = n => {
  const p = numParts(n); if (!p.length) return ''; const own = p.map(x => x.own), ja = isJa(), diff = p.some(x => x.own !== x.say), read = own.join(ja ? '、' : ' ');
  return `<div class="txn">${p.map(x => `<span><b>${esc(x.c)}</b><i>${esc(x.say)}</i></span>`).join('')}</div>${diff ? `<div class="txo" lang="${esc(trip.lang || '')}">${esc(own.join(ja ? '・' : ' '))}</div>` : ''}
    <button class="btn fill" data-jsay="${esc(read)}">${ico('vol', 's')}Say it</button>
    ${ja && /^\d+$/.test(n) ? `<button class="btn" data-jsay="${esc(read)}番のタクシーですか？">${ico('vol', 's')}“Is this taxi ${esc(n)}?”</button><p class="fine" style="margin:0 2px">${esc(numSay(n))} ban no takushii desu ka?</p>` : ''}`;
};
function taxiSheet(typed) {
  if (typed != null) TX.typed = typed; const r = TX.ride, n = TX.typed || r && r.num || '', row = (l, v) => v ? `<div class="row between small"><span class="muted">${l}</span><b>${esc(v)}</b></div>` : '';
  openSheet('Taxi number', `<div class="stack"><div id="taxibig" class="stack">${taxiBig(n)}</div>
    ${r ? `<div class="card stack" style="gap:6px">${row('Taxi app', r.app)}${row('Car', r.car)}${row('Number plate', r.plate)}${row('Reference', r.ref)}${r.num ? '' : `<p class="small" style="margin:0">${esc(r.app)} hasn’t told the number in a notification yet. Type it below, or add a screenshot.</p>`}
      ${r.text ? `<details class="small"><summary>What the notification says</summary><p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(r.text)}</p></details>` : ''}<button class="btn plain" data-taxiend>The ride is over</button></div>` : ''}
    <label class="fm">${n ? 'Another number' : 'Number on the taxi or in its app'}<input id="taxinum" inputmode="text" autocomplete="off" placeholder="520" maxlength="12" value="${esc(TX.typed)}"></label>
    ${NATIVE ? `<div class="btns"><label class="btn" tabindex="0">${ico('image', 's')}Screenshot of the taxi app<input type="file" accept="image/*" id="taxishot" hidden></label></div>${PM.s && PM.s.reader && !PM.s.taxi ? `<button class="btn plain" data-perm="taxi">${ico('bell', 's')}Find the number by itself</button>` : ''}` : ''}</div>`);
}
document.addEventListener('input', e => { if (e.target.id === 'taxinum') { TX.typed = e.target.value.trim(); $('#taxibig').innerHTML = taxiBig(TX.typed || TX.ride && TX.ride.num || ''); } });
document.addEventListener('change', e => { if (e.target.id === 'taxishot' && e.target.files[0]) taxiShot(e.target.files[0]); });
async function taxiShot(f) {
  taxiSheet(); toast('Reading the screenshot…');
  try { const t = await nOcr(await downscale(f, 2000)), r = t && await nPlug('Access').read({ text: t }); if (r && r.num) { if (!$('#taxinum')) return; toast(r.plate ? 'Found ' + r.plate : 'Found ' + r.num); return taxiSheet(r.num); } } catch {}
  toast('No taxi number found. Type it instead.');
}
function taxiAct(d) {
  if (d.taxishot != null) { if (pending) { TX.typed = ''; taxiShot(pending.file || pending.blob); } }
  else if (d.taxi != null) { TX.typed = ''; taxiSheet(); permSync(); rideSync(); }
  else if (d.taxiend != null) { TX.ride = null; TX.typed = ''; if (NATIVE) nPlug('Access').rideClear().catch(() => {}); $('#sheet').close(); render(true); }
  else if (d.permopen) nPlug('Access').open({ what: d.permopen }).catch(() => toast('Open Android’s settings and find Waypoko there'));
  else if (d.perm) permAsk(d.perm);
}
// ---- Permissions: one list, used after the first trip is made, when an update brings a new one (store `permSeen`), and in Settings.
// A new permission in a later version: add it here (and to Access.java); everyone is asked once.
const PERMS = [
  ['loc', 'locate', 'Location', 'Shows you on the map, sorts places by distance and finds directions from where you are.'],
  ['post', 'bell', 'Send notifications', 'Shows a ringing alarm with Stop and Snooze, and your taxi’s number while you’re in another app.'],
  ['full', 'bell', 'Alarms on the lock screen', 'Shows a ringing alarm over the lock screen, so you can stop it without unlocking.'],
  ['taxi', 'car', 'Read taxi notifications', 'Finds the number of a taxi you order with GO, S.RIDE, DiDi, Uber and others. Android’s switch covers all notifications, but Waypoko skips every app that isn’t a taxi app. Nothing leaves the phone.']
];
const PM = { s: null, on: false };
// The normal APK has no notification reader (Play Protect blocks installing it). The lock screen row only where Android asks for it (14 and up)
const permList = () => PERMS.filter(p => p[0] === 'full' ? PM.s && PM.s.full != null : p[0] === 'taxi' ? PM.s && PM.s.reader : true);
async function permSync() {
  if (!NATIVE) return; let s; try { s = await nPlug('Access').state(); } catch { return; }
  if (!s || typeof s.loc !== 'boolean') return; const old = JSON.stringify(PM.s); PM.s = s; if (JSON.stringify(s) === old) return;
  const l = $('#permlist'); if (l) l.innerHTML = permRows(l.dataset.ks.split(',')); const c = $('#permset'); if (c) c.innerHTML = permRows(PERMS.map(p => p[0])); if (view === 'settings' && (trip.alarms || []).length && (!old || JSON.parse(old).full !== s.full)) render(true); if ($('#sheet').open && $('#taxinum') && !$('#taxinum').value) taxiSheet();
}
const permRows = ks => permList().filter(p => ks.includes(p[0])).map(([k, i, l, why]) => `<div class="li permr"><span class="tone">${ico(i, 's')}</span><span><b>${l}</b><span>${why}</span></span>${PM.s && PM.s[k] ? `<span class="chip ok">${ico('check', 'xs')}On</span>` : `<button class="btn" data-perm="${k}">Allow</button>`}</div>`).join('');
const permSetHTML = () => { if (!NATIVE) return ''; setTimeout(permSync); return `<h2>Permissions</h2><div class="card"><div class="list" id="permset">${permRows(PERMS.map(p => p[0]))}</div><div class="btns"><button class="btn plain" data-permopen="app">${ico('gear', 's')}Waypoko in Android’s settings</button></div></div>`; };
async function permAsk(k) {
  if (!NATIVE) return;
  if (k === 'taxi') return openSheet('Read taxi notifications', `<div class="stack"><p style="margin:0">Android asks you to switch this on yourself.</p>
    <div class="card"><b>1. Turn on Waypoko</b><p class="small">Find Waypoko in the list if it isn’t shown straight away.</p><button class="btn fill" data-permopen="taxi">Open notification access</button></div>
    <div class="card"><b>2. Only if Android says “Restricted setting”</b><p class="small">Open app info, tap ⋮ at the top right, then “Allow restricted settings”. Go back to step 1. Android does this for apps that don’t come from Google Play; the ⋮ choice shows up only after you’ve tried step 1.</p><button class="btn" data-permopen="app">Open app info</button></div>
    <p class="fine">Waypoko reads notifications from these apps only: GO, S.RIDE, DiDi, newmo, Uber, Kakao T, k.ride, Grab, Gojek, Bolt, FREENOW and Lyft. Turn it off in the same place.</p></div>`);
  if (k === 'full') { nPlug('Access').open({ what: 'full' }).catch(() => toast('Open Android’s settings and find Waypoko there')); return; }
  const t = Date.now(); try { await nPlug('Access').ask({ k }); } catch {} await permSync();
  if (PM.s && !PM.s[k] && Date.now() - t < 600) { toast('Android won’t ask again. Turn it on in the app’s permissions.'); nPlug('Access').open({ what: 'app' }).catch(() => {}); } // said no twice before
  else if (k === 'loc' && PM.s && PM.s.loc) locate(true);
}
let permBlank = blank();
async function permCheck() {
  if (!NATIVE || PM.on || blank()) return; const first = permBlank; let seen = store.get('permSeen', null); if (seen && PM.s && permList().every(p => seen.includes(p[0]))) return;
  if (brQuiet() || Date.now() - nLinkAt < 6e4) return; PM.on = true;
  try {
    await permSync(); if (!PM.s || brQuiet()) return; if (!seen) seen = first ? [] : ['loc']; // already in use: location isn't new
    const all = permList().map(p => p[0]), ks = all.filter(k => !seen.includes(k) && !PM.s[k]); store.set('permSeen', [...new Set([...seen, ...all])]); permBlank = false; if (!ks.length) return;
    openSheet(first ? 'What Waypoko can use' : 'New in this update', `<p style="margin:0 2px 12px">${first ? 'All of these are optional.' : 'Waypoko can do more if you allow it. It’s up to you.'} You can change them in Settings → Permissions.</p><div class="list" id="permlist" data-ks="${ks}">${permRows(ks)}</div><div class="btns"><button class="btn fill" data-close>Done</button></div>`);
  } finally { PM.on = false; }
}
if (NATIVE) { setTimeout(() => { permSync(); rideSync(); }, 900); setTimeout(permCheck, 2500); setInterval(() => { if (!document.hidden) { rideSync(); permCheck(); } }, 5000); document.addEventListener('visibilitychange', () => { if (!document.hidden) { permSync(); rideSync(); } }); }
