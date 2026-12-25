// ============ ALARMS ============
// Alarms belong to a trip (trip.alarms: {id, hm 'HH:MM' in the trip's time zone, date 'YYYY-MM-DD' or '' = every day, label, on}) and ring
// with the trip's sound (trip.tone, Gentle when unset). The sounds are synthesized here into WAV files; the app hands them to
// Android (plugin Alarm: Alarms.java schedules the next ring with setAlarmClock, AlarmService plays it, AlarmActivity shows Stop / Snooze).
const ASR = 22050, TONE_VER = 1; // change TONE_VER when a sound changes, so the phone gets the new file
const TONES = [
  ['gentle', 'Gentle', 'Soft notes that rise slowly'],
  ['school', 'School bell', 'The chime Japanese schools ring between lessons'],
  ['marimba', 'Marimba', 'Bright and bouncy'],
  ['koto', 'Koto', 'Plucked strings in a Japanese scale'],
  ['birds', 'Birds', 'Chirps, like a morning outside'],
  ['classic', 'Classic', 'The usual alarm beeps']
];
const toneOf = t => TONES.find(x => x[0] === (t && t.tone)) || TONES[0];
// Scores: [start s, note, length s, loudness]; len = the loop's length (the rest is silence before it starts again)
const SCORES = {
  gentle: { v: 'soft', len: 7.2, n: [[0, 'C5', 2, .6], [.45, 'E5', 2, .6], [.9, 'G5', 2, .6], [1.35, 'C6', 2.4, .55], [2.9, 'A4', 2, .55], [3.35, 'D5', 2, .6], [3.8, 'G5', 2, .6], [4.25, 'B5', 2.6, .5], [5.2, 'C6', 2, .35]] },
  // Westminster Quarters, the tune of the Japanese school chime (キーンコーンカーンコーン), public domain
  school: { v: 'bell', len: 10.4, n: [[0, 'E5', 2.4, .8], [.8, 'C5', 2.4, .8], [1.6, 'D5', 2.4, .8], [2.4, 'G4', 3.4, .9], [4.6, 'G4', 2.4, .8], [5.4, 'D5', 2.4, .8], [6.2, 'E5', 2.4, .8], [7, 'C5', 3.4, .9]] },
  marimba: { v: 'mallet', len: 4, n: ['C5', 'E5', 'G5', 'E5', 'C6', 'G5', 'E5', 'G5', 'D5', 'F5', 'A5', 'F5', 'B5', 'G5', 'E5', 'C5'].map((x, i) => [i * .18, x, .9, i % 4 ? .6 : .85]) },
  // Miyako-bushi on E (E F A B C)
  koto: { v: 'pluck', len: 6.4, n: [[0, 'E5', 1.6, .8], [.3, 'C5', 1.6, .7], [.6, 'B4', 1.6, .7], [1.2, 'A4', 1.8, .75], [1.5, 'F4', 1.8, .7], [1.8, 'E4', 2.2, .8], [3, 'A4', 1.6, .7], [3.3, 'B4', 1.6, .7], [3.6, 'E5', 1.8, .8], [4.2, 'F5', 1.4, .6], [4.5, 'E5', 2, .75]] },
  birds: { v: 'chirp', len: 5, n: [[0, 2900, .09, .7], [.13, 3300, .08, .6], [.25, 3100, .1, .65], [1.1, 3600, .07, .5], [1.19, 3800, .07, .5], [1.28, 4000, .07, .5], [2.2, 2700, .12, .7], [2.38, 3000, .09, .6], [3.3, 3500, .08, .55], [3.42, 3300, .08, .55]] },
  classic: { v: 'beep', len: 2, n: [0, .2, .4, .6].map(t => [t, 'A5', .1, .7]) }
};
const noteHz = s => { if (typeof s === 'number') return s; const m = /^([A-G])(#?)(\d)$/.exec(s); return 440 * 2 ** ((12 * (+m[3] + 1) + 'C D EF G A B'.indexOf(m[1]) + (m[2] ? 1 : 0) - 69) / 12); };
// One note added into out at sample `at`
function toneVoice(v, f, d, vel, out, at, rnd) {
  const n = Math.min(out.length - at, Math.round(d * ASR)), w = 2 * Math.PI * f / ASR, S = Math.sin;
  if (v === 'pluck') { // Karplus-Strong
    const N = Math.max(2, Math.round(ASR / f)), b = new Float32Array(N); for (let i = 0; i < N; i++) b[i] = rnd() * 2 - 1; for (let i = 1; i < N; i++) b[i] = (b[i] + b[i - 1]) / 2;
    for (let i = 0, p = 0; i < n; i++) { const k = (p + 1) % N, s = b[p]; b[p] = (b[p] + b[k]) * .4985; p = k; out[at + i] += s * vel * Math.min(1, (n - i) / 400); }
    return;
  }
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / ASR, x = w * i, end = Math.min(1, (n - i) / 200); let s;
    if (v === 'soft') s = Math.min(1, t / .05) * Math.exp(-t * 2.2 / d) * (S(x) + .12 * S(2 * x) + .04 * S(3 * x));
    else if (v === 'bell') s = Math.min(1, t / .004) * (Math.exp(-t / 1.9) * S(x) + .4 * Math.exp(-t / 2.4) * S(1.004 * x) + .3 * Math.exp(-t / .9) * S(2 * x) + .12 * Math.exp(-t / .45) * S(3 * x) + .08 * Math.exp(-t / .22) * S(4.07 * x) + .1 * Math.exp(-t / .03) * S(6.8 * x)) * .6;
    else if (v === 'mallet') s = Math.min(1, t / .002) * (Math.exp(-t / .55) * S(x) + .3 * Math.exp(-t / .1) * S(3.93 * x) + .12 * Math.exp(-t / .03) * S(9.2 * x));
    else if (v === 'chirp') { ph += 2 * Math.PI * f * (1 + .6 * t / d) / ASR; s = S(Math.PI * t / d) ** 2 * S(ph) * .6; }
    else s = Math.min(1, t / .005, (d - t) / .005) * .55 * (S(x) + S(3 * x) / 3 + S(5 * x) / 5); // beep
    out[at + i] += s * vel * end;
  }
}
const TONE_PCM = {};
function tonePCM(id) {
  if (TONE_PCM[id]) return TONE_PCM[id];
  const sc = SCORES[id] || SCORES.gentle, out = new Float32Array(Math.round(sc.len * ASR)); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const [t, nt, d, vel] of sc.n) toneVoice(sc.v, noteHz(nt), d, vel, out, Math.round(t * ASR), rnd);
  let pk = 0; for (const s of out) pk = Math.max(pk, Math.abs(s)); if (pk) for (let i = 0; i < out.length; i++) out[i] *= .85 / pk;
  return TONE_PCM[id] = out;
}
// 16-bit mono WAV, base64 (what Android plays on a loop)
function toneB64(id) {
  const p = tonePCM(id), b = new DataView(new ArrayBuffer(44 + p.length * 2)), str = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); b.setUint32(4, 36 + p.length * 2, true); str(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, ASR, true); b.setUint32(28, ASR * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, 'data'); b.setUint32(40, p.length * 2, true);
  for (let i = 0; i < p.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, p[i])) * 32767, true);
  const u = new Uint8Array(b.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s);
}
let toneSrc = null, toneOn = '';
function tonePlay(id) {
  try {
    if (toneSrc) { toneSrc.stop(); toneSrc = null; if (toneOn === id) { toneOn = ''; return; } }
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume();
    const p = tonePCM(id), buf = actx.createBuffer(1, p.length, ASR), src = actx.createBufferSource(), g = actx.createGain(); buf.copyToChannel(p, 0);
    src.buffer = buf; g.gain.value = .8; src.connect(g).connect(actx.destination); src.onended = () => { if (toneSrc === src) { toneSrc = null; toneOn = ''; } }; src.start(); toneSrc = src; toneOn = id;
  } catch {}
}

// ---- when an alarm rings next (ms), shown in Settings; Android works it out the same way (Alarms.next)
const ymdIn = (ms, tz) => dtf('en-CA', tz, O_YMD).format(ms);
function alarmAt(a, tz) {
  const now = Date.now(), at = d => Date.parse(wallToIso(`${d}T${a.hm}`, tz));
  if (a.date) { const x = at(a.date); return x > now ? x : 0; }
  const x = at(ymdIn(now, tz)); return x > now ? x : at(ymdIn(now + 864e5, tz));
}
const tzCity = tz => String(tz || '').split('/').pop().replace(/_/g, ' ');
const myTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return trip.tz; } };
function alarmRow(a) {
  const tz = trip.tz || 'UTC', nx = a.on === false ? 0 : alarmAt(a, tz), left = nx ? nx - Date.now() : 0;
  const day = a.date ? new Date(a.date + 'T12:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'Every day';
  const when = a.on === false ? 'Off' : !nx ? 'Done' : left < 864e5 ? `in ${durTxt(left / 1000)}` : '';
  const mine = nx && myTz() !== tz && hm(nx, myTz()) !== a.hm ? `${hm(nx, myTz())} your time` : '';
  return `<div class="li alr${a.on === false || !nx ? ' off' : ''}"><button class="alt" data-alarm="${esc(a.id)}"><b class="alh">${esc(a.hm)}</b><span>${esc([day, a.label, when, mine].filter(Boolean).join(' · '))}</span></button><input type="checkbox" class="alon" data-alarmon="${esc(a.id)}" aria-label="On"${a.on === false ? '' : ' checked'}></div>`;
}
function alarmHTML() {
  const al = [...(trip.alarms || [])].sort((a, b) => (a.date || '0') + a.hm < (b.date || '0') + b.hm ? -1 : 1), t = toneOf(trip);
  const needFull = NATIVE && al.length && PM.s && PM.s.full === false;
  return `<h2>Alarms ${info(`They ring in ${esc(tzCity(trip.tz) || 'the trip’s')} time${NATIVE ? ', also with Waypoko closed' : ''}. Every trip has its own alarms and its own sound.`)}</h2><div class="card"><div class="list" id="alarms">${al.map(alarmRow).join('')}
    <button class="li" data-alarmtone><span class="tone">${ico('vol', 's')}</span><span><b>Sound</b><span>${esc(t[1])}</span></span>${ico('chev', 's')}</button></div>
    ${needFull ? `<div class="warnbox">${ico('alert', 's')}<span>Android won’t show a ringing alarm over the lock screen yet. <button class="btn plain" data-perm="full">Allow it</button></span></div>` : ''}
    <div class="btns"><button class="btn" data-alarm="new">${ico('plus', 's')}Add alarm</button></div>${NATIVE ? '' : '<p class="fine">Alarms ring in the Android app.</p>'}</div>`;
}
function alarmSheet(id) {
  const a = id === 'new' ? { id: uid(), hm: '07:00', date: '', label: '', on: true } : (trip.alarms || []).find(x => x.id === id); if (!a) return;
  const zone = myTz() !== trip.tz ? ` <span class="small muted" style="font-weight:500">(${esc(tzCity(trip.tz))} time)</span>` : '';
  openSheet(id === 'new' ? 'New alarm' : 'Alarm', `<form class="fm" id="alarmform" data-id="${esc(a.id)}">
    <label>Time${zone}<input type="time" name="hm" required value="${esc(a.hm)}"></label>
    <label>Rings<select name="rep"><option value="">Every day</option><option value="date"${a.date ? ' selected' : ''}>On one day</option></select></label>
    <label id="alday"${a.date ? '' : ' style="display:none"'}>Day<input type="date" name="date" value="${esc(a.date || ymdIn(Date.now(), trip.tz))}"></label>
    <label>Name<input name="label" value="${esc(a.label || '')}" placeholder="Wake up"></label>
    <div class="row between small"><span class="muted">Sound: ${esc(toneOf(trip)[1])}</span><button type="button" class="btn plain" data-alarmtone>Change</button></div>
    <div class="btns"><button class="btn fill" type="submit">${ico('check', 's')}Save</button><button class="btn" type="button" data-close>Cancel</button>${id === 'new' ? '' : `<button class="btn danger" type="button" data-alarmdel="${esc(a.id)}">${ico('trash', 's')}Delete</button>`}</div></form>`);
}
function toneSheet() {
  const cur = toneOf(trip)[0];
  openSheet('Alarm sound', `<p class="small" style="margin:0 2px 10px">For ${esc(trip.name || 'this trip')}. Every trip has its own; new trips start with Gentle.</p><div class="list">${TONES.map(([k, l, why]) => `<div class="li tonr"><button class="alt" data-tonepick="${k}"><span class="tone">${ico(k === cur ? 'check' : 'bell', 's')}</span><span><b>${l}</b><span>${why}</span></span></button><button class="ib" data-toneplay="${k}" aria-label="Play ${l}">${ico('vol', 's')}</button></div>`).join('')}</div>`);
}
function alarmSave(al) { trip.alarms = al; saveTrip(); if (view === 'settings') render(true); }
function alarmAct(d) {
  if (d.alarm) { alarmSheet(d.alarm); if (NATIVE && PM.s && !PM.s.post) permAsk('post'); }
  else if (d.alarmtone != null) toneSheet();
  else if (d.toneplay) tonePlay(d.toneplay);
  else if (d.tonepick) { trip.tone = d.tonepick; saveTrip(); toneSheet(); if (toneOn !== d.tonepick) tonePlay(d.tonepick); if (view === 'settings') render(true); }
  else if (d.alarmdel) { alarmSave((trip.alarms || []).filter(x => x.id !== d.alarmdel)); $('#sheet').close(); toast('Alarm deleted'); }
}
document.addEventListener('change', e => {
  const t = e.target;
  if (t.matches('[data-alarmon]')) { alarmSave((trip.alarms || []).map(x => x.id === t.dataset.alarmon ? { ...x, on: t.checked } : x)); if (t.checked) alarmToast((trip.alarms || []).find(x => x.id === t.dataset.alarmon)); }
  else if (t.name === 'rep' && t.closest('#alarmform')) $('#alday').style.display = t.value ? '' : 'none';
});
const alarmToast = a => { const nx = a && alarmAt(a, trip.tz || 'UTC'); toast(nx ? `Rings in ${durTxt((nx - Date.now()) / 1000)}` : 'That time has passed'); };
document.addEventListener('submit', e => {
  const f = e.target; if (f.id !== 'alarmform') return; e.preventDefault();
  const fd = new FormData(f), a = { id: f.dataset.id, hm: String(fd.get('hm') || '07:00'), date: fd.get('rep') ? String(fd.get('date') || '') : '', label: String(fd.get('label') || '').trim(), on: true };
  const al = trip.alarms || [], i = al.findIndex(x => x.id === a.id); alarmSave(i >= 0 ? al.map(x => x.id === a.id ? a : x) : [...al, a]); $('#sheet').close(); alarmToast(a);
});
// ---- hand every trip's alarms to Android (after a change, and when the app opens)
let alT;
function alarmSync() { if (!NATIVE) return; clearTimeout(alT); alT = setTimeout(alarmPush, 400); }
async function alarmPush(tones = {}) {
  const p = nPlug('Alarm'); if (!p) return;
  const list = [trip, ...Object.values(lib()).map(b => b && b.trip).filter(Boolean)].flatMap(t => (t.alarms || []).filter(a => a.on !== false && a.hm)
    .map(a => ({ id: `${t.id}:${a.id}`, hm: a.hm, date: a.date || '', tz: t.tz || 'UTC', label: a.label || 'Alarm', trip: t.name || '', tone: `${toneOf(t)[0]}-${TONE_VER}` })));
  let r; try { r = await p.set({ alarms: list, tones }); } catch { return; }
  const miss = (r && r.missing || []).filter(k => !tones[k]); if (miss.length) alarmPush(Object.fromEntries(miss.map(k => [k, toneB64(k.replace(/-\d+$/, ''))])));
}
if (NATIVE) setTimeout(alarmSync, 1500);
