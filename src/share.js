// ============ SHARED TRIPS: a trip code, synced through public Nostr relays ============
// No server and no accounts. Sharing a trip gives it a code like 7KQ4-M9XD-2HF8-PRTA (80 random bits). Everything
// else comes from that code (PBKDF2, slow on purpose): a signing key (secp256k1, so relays accept the events),
// an AES-GCM key that encrypts every entry on the phone, and an HMAC key that hides entry ids.
// Each entry, traveller and the trip's settings is one addressable event (NIP-78, kind 30078) under the trip's key,
// so a relay keeps only its newest version. Every phone keeps the whole trip and, per relay, sends what the relay
// lacks or has older (by the entry's own `updated`), so relays that lose data are filled in again. Deletions are
// events with x:1. Photos on the phone, Google link fields and the code itself are never sent.
// Relays see the trip's public key, the number of entries, timing and IP addresses, never the contents.
const SH_RELAYS = ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net', 'wss://relay.nostr.net', 'wss://offchain.pub', 'wss://relay.snort.social'];
const SH = { pending: '', keys: null, socks: {}, have: {}, ready: {}, q: {}, at: store.get('sh:at', 0), quiet: false, t: 0, redraw: 0 };
const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const shNorm = c => String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1').replace(/U/g, 'V');
const shFmt = c => shNorm(c).match(/.{1,4}/g)?.join('-') || '';
const shValid = c => /^[0-9A-HJKMNP-TV-Z]{16}$/.test(shNorm(c));
function shNewCode() {
  let v = 0, bits = 0, s = '';
  for (const x of crypto.getRandomValues(new Uint8Array(10))) { v = (v << 8) | x; bits += 8; while (bits >= 5) { s += B32[(v >> (bits - 5)) & 31]; bits -= 5; } v &= (1 << bits) - 1; }
  return shFmt(s);
}
// Invite links open join.html on the website, which opens the app (io.github.mckack.waypoint://join?code=…) or offers the download
const shUrl = c => `https://mckack.github.io/waypoint/join.html#${shNorm(c)}`;
const enc = s => new TextEncoder().encode(s);
const hexOf = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const b64e = b => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function shKeys(code) {
  const n = shNorm(code); if (SH.keys && SH.keys.code === n) return SH.keys;
  const base = await crypto.subtle.importKey('raw', enc(n), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc('waypoint shared trip v1'), iterations: 210000 }, base, 768));
  await loadScript('vendor/secp256k1.js');
  const sk = bits.slice(0, 32), pub = hexOf(Secp.schnorr.getPublicKey(sk));
  const aes = await crypto.subtle.importKey('raw', bits.slice(32, 64), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const mac = await crypto.subtle.importKey('raw', bits.slice(64, 96), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return { code: n, sk, pub, aes, mac, d: {} };
}
async function shSeal(k, o) { const iv = crypto.getRandomValues(new Uint8Array(12)); return b64e(iv) + '.' + b64e(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k.aes, enc(JSON.stringify(o)))); }
async function shOpen(k, s) { const [a, b] = String(s).split('.'); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(a) }, k.aes, b64d(b)))); }
async function shTag(k, key) { return k.d[key] || (k.d[key] = 'wp' + hexOf(await crypto.subtle.sign('HMAC', k.mac, enc(key))).slice(0, 32)); }
async function shSign(k, kind, tags, content) {
  const ev = { pubkey: k.pub, created_at: Math.floor(Date.now() / 1000), kind, tags, content };
  ev.id = hexOf(await crypto.subtle.digest('SHA-256', enc(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]))));
  ev.sig = hexOf(await Secp.schnorr.signAsync(Secp.etc.hexToBytes(ev.id), k.sk));
  return ev;
}

// ---- what this phone has: key → { u, d } (or { u, x:1 } for a deletion)
const shStrip = x => { const o = { ...x }; for (const f of G_LINK) delete o[f]; if (o.photos) { o.photos = o.photos.filter(p => !p.local); if (!o.photos.length) delete o.photos; } return o; };
function shLocal() {
  const m = new Map(), { share, ...t } = trip;
  m.set('t', { u: +trip.updated || 0, d: t });
  for (const x of items) m.set('i:' + x.id, { u: +x.updated || 0, d: shStrip(x) });
  for (const p of people) m.set('p:' + p.id, { u: +p.updated || 0, d: p });
  for (const [k, v] of Object.entries(store.get('tomb', {}))) { const key = k.startsWith('p:') ? k : k.startsWith('trip:') ? '' : 'i:' + k; if (key && !m.has(key)) m.set(key, { u: v.t, x: 1 }); }
  return m;
}

// ---- relays
function shStart() {
  const code = trip.share && shValid(trip.share) ? shNorm(trip.share) : '';
  if (SH.keys && SH.keys.code === code) { for (const r of SH_RELAYS) if (!SH.socks[r]) shConnect(r); return; }
  if (SH.pending === code && code) return;
  shStop(); if (!code) return;
  SH.pending = code;
  shKeys(code).then(k => { SH.pending = ''; if (!trip.share || shNorm(trip.share) !== k.code || SH.keys) return; SH.keys = k; for (const r of SH_RELAYS) shConnect(r); }).catch(() => { SH.pending = ''; });
}
function shStop() {
  for (const ws of Object.values(SH.socks)) try { ws.onclose = null; ws.close(); } catch {}
  SH.socks = {}; SH.have = {}; SH.ready = {}; SH.q = {}; SH.keys = null;
}
function shConnect(r, tries = 0) {
  const k = SH.keys; if (!k) return;
  let ws; try { ws = new WebSocket(r); } catch { return; }
  SH.socks[r] = ws; SH.have[r] = new Map(); SH.ready[r] = false;
  ws.onopen = () => { tries = 0; ws.send(JSON.stringify(['REQ', 'wp', { kinds: [30078], authors: [k.pub] }])); };
  ws.onmessage = async m => {
    let a; try { a = JSON.parse(m.data); } catch { return; }
    if (a[0] === 'EVENT' && a[2] && a[2].pubkey === k.pub) { try { const o = await shOpen(k, a[2].content); const h = SH.have[r]; if (!h.has(o.k) || h.get(o.k) < o.u) h.set(o.k, o.u); shApply([o]); } catch {} }
    else if (a[0] === 'EOSE') { SH.ready[r] = true; shDiff(r); }
    else if (a[0] === 'OK') { const w = ws.wait; if (w && a[1] === ws.waitId) { ws.wait = null; w(a[2], String(a[3] || '')); } }
    else if (a[0] === 'AUTH' && a[1]) shSign(k, 22242, [['relay', r], ['challenge', String(a[1])]], '').then(ev => ws.readyState === 1 && ws.send(JSON.stringify(['AUTH', ev]))).catch(() => {});
  };
  ws.onclose = () => {
    if (SH.socks[r] !== ws) return; delete SH.socks[r]; SH.ready[r] = false; if (ws.wait) { ws.wait(false, 'closed'); ws.wait = null; }
    setTimeout(() => { if (SH.keys === k && !SH.socks[r] && document.visibilityState === 'visible') shConnect(r, tries + 1); }, [3e3, 15e3, 6e4, 3e5][Math.min(tries, 3)]);
  };
  ws.onerror = () => {};
}
// Send what this relay lacks or has older. One event at a time per relay, so public relays' rate limits hold.
function shDiff(r) {
  if (!SH.ready[r]) return; const h = SH.have[r], q = SH.q[r] || (SH.q[r] = { keys: new Set(), busy: false });
  for (const [key, v] of shLocal()) { const ru = h.get(key); if (v.x ? ru != null && ru < v.u : ru == null || ru < v.u) q.keys.add(key); }
  if (!q.busy) shPump(r);
}
async function shPump(r) {
  const q = SH.q[r], k = SH.keys; if (!q || !k) return; q.busy = true;
  try {
    while (q.keys.size && SH.socks[r] && SH.socks[r].readyState === 1 && SH.keys === k) {
      const key = q.keys.values().next().value; q.keys.delete(key);
      const v = shLocal().get(key); if (!v) continue;
      const h = SH.have[r]; if (h.has(key) && h.get(key) >= v.u) continue;
      const content = await shSeal(k, v.x ? { k: key, u: v.u, x: 1 } : { k: key, u: v.u, d: v.d });
      if (content.length > 6e4) continue; // far bigger than any entry; relays refuse large events
      const ev = await shSign(k, 30078, [['d', await shTag(k, key)]], content), ws = SH.socks[r]; if (!ws || ws.readyState !== 1) { q.keys.add(key); break; }
      const [ok, why] = await new Promise(res => { ws.wait = (a, b) => res([a, b]); ws.waitId = ev.id; ws.send(JSON.stringify(['EVENT', ev])); setTimeout(() => { if (ws.wait) { ws.wait = null; res([false, 'timeout']); } }, 8000); });
      if (ok) { h.set(key, v.u); SH.at = Date.now(); store.set('sh:at', SH.at); }
      else if (/rate|timeout/.test(why)) { q.keys.add(key); await new Promise(z => setTimeout(z, 8000)); }
      await new Promise(z => setTimeout(z, 350));
    }
  } finally { q.busy = false; }
}
function shDiffAll() { for (const r of Object.keys(SH.socks)) shDiff(r); }

// ---- changes from relays: newest `updated` wins, per entry, the same way Google sync merges
function shApply(list) {
  let ch = false, ti = false, tp = false, tt = false;
  for (const o of list) {
    if (!o || !o.k || !(o.u >= 0)) continue;
    if (o.k === 't') { if (!o.x && o.d && o.d.id === trip.id && o.u > (+trip.updated || 0)) { trip = { ...DEFAULT_TRIP, ...o.d, share: trip.share, updated: o.u }; tt = ch = true; } continue; }
    const isP = o.k.startsWith('p:'), id = o.k.slice(2), arr = isP ? people : items, i = arr.findIndex(x => x.id === id), cur = i >= 0 ? arr[i] : null;
    if (o.x) { if (cur && (+cur.updated || 0) <= o.u) { arr.splice(i, 1); tombAdd(isP ? 'p:' + id : id, cur); isP ? tp = true : ti = true; ch = true; } continue; }
    if (!o.d || o.d.id !== id) continue;
    if (cur && (+cur.updated || 0) >= o.u) continue;
    const tomb = store.get('tomb', {})[isP ? 'p:' + id : id]; if (!cur && tomb && tomb.t >= o.u) continue;
    const nx = cur ? mergeOne(cur, { ...o.d, updated: o.u }) : { ...o.d, updated: o.u };
    if (i >= 0) arr[i] = nx; else arr.push(nx); isP ? tp = true : ti = true; ch = true;
  }
  if (!ch) return;
  SH.quiet = true; try { if (tt) { store.set('trip', trip); applyHue(); } if (ti) store.set('items', items); if (tp) store.set('people', people); } finally { SH.quiet = false; }
  SH.at = Date.now(); store.set('sh:at', SH.at);
  clearTimeout(SH.t); SH.t = setTimeout(shDiffAll, 1500); // pass it on to relays that don't have it yet
  clearTimeout(SH.redraw); SH.redraw = setTimeout(() => { if (!document.querySelector('#sheet[open] form')) render(true); }, 300);
}

// Local changes (and trip switches) reach the relays a moment later
{ const set = store.set, W = new Set(['trip', 'items', 'people', 'tomb']); store.set = (k, v) => { set(k, v); if (W.has(k) && !SH.quiet) { clearTimeout(SH.t); SH.t = setTimeout(() => { if (((SH.keys && SH.keys.code) || '') !== (trip.share ? shNorm(trip.share) : '')) shStart(); else shDiffAll(); }, 800); } }; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && trip.share) shStart(); });
addEventListener('online', () => { if (trip.share) shStart(); });

// ---- join: read the whole trip from the relays once, then open it
async function shFetch(code, wait = 9000) {
  const k = await shKeys(code), got = new Map();
  await new Promise(done => {
    let left = SH_RELAYS.length, eose = 0, fin = false; const end = () => { if (!fin) { fin = true; socks.forEach(w => { try { w.close(); } catch {} }); done(); } };
    const socks = SH_RELAYS.map(r => { let w; try { w = new WebSocket(r); } catch { if (!--left) end(); return null; }
      w.onopen = () => w.send(JSON.stringify(['REQ', 'j', { kinds: [30078], authors: [k.pub] }]));
      w.onmessage = async m => { let a; try { a = JSON.parse(m.data); } catch { return; }
        if (a[0] === 'EVENT' && a[2]) { try { const o = await shOpen(k, a[2].content); const p = got.get(o.k); if (!p || p.u < o.u) got.set(o.k, o); } catch {} }
        else if (a[0] === 'EOSE') { eose++; if (eose >= 3 || eose >= left) setTimeout(end, 600); }
        else if (a[0] === 'AUTH' && a[1]) shSign(k, 22242, [['relay', r], ['challenge', String(a[1])]], '').then(ev => w.send(JSON.stringify(['AUTH', ev]))).catch(() => {}); };
      w.onerror = w.onclose = () => { if (!--left) end(); }; return w; }).filter(Boolean);
    setTimeout(end, wait);
  });
  return { k, got };
}
async function shJoin(code) {
  if (!shValid(code)) return toast('That code doesn’t look right. It has 16 letters and numbers.');
  const n = shNorm(code);
  if (trip.share && shNorm(trip.share) === n) { closeSheet(); return toast('You’re already in this trip'); }
  const btn = $('#sheet-b [type=submit]'); if (btn) btn.disabled = true;
  toast('Looking for the trip…', 12000);
  let r; try { r = await shFetch(n); } catch { if (btn) btn.disabled = false; return toast('Couldn’t reach the sharing service. Check the connection and try again.'); }
  const t = r.got.get('t');
  if (!t || !t.d || !t.d.id) { if (btn) btn.disabled = false; return toast('No trip found for that code. Check it and try again.', 4000); }
  const live = [...r.got.values()].filter(o => !o.x && o.d);
  const bundle = { trip: { ...t.d, share: shFmt(n), updated: t.u }, items: live.filter(o => o.k.startsWith('i:')).map(o => ({ ...o.d, updated: o.u })), people: live.filter(o => o.k.startsWith('p:')).map(o => ({ ...o.d, updated: o.u })) };
  untomb(bundle); closeSheet();
  const l = lib();
  if (bundle.trip.id === trip.id) { trip.share = shFmt(n); saveTrip(); shApply([...r.got.values()]); }
  else {
    if (l[bundle.trip.id]) delete l[bundle.trip.id];
    if (!blank()) l[trip.id] = { trip, people, items };
    setLib(l); if (!swapIn(bundle)) return;
  }
  shStop(); shStart(); location.hash = 'map'; render(); toast(`Joined ${trip.name}`, 3500);
}

// ---- UI
const shCount = () => Object.values(SH.socks).filter(w => w.readyState === 1).length;
function shareSheet() {
  if (!trip.share) { trip.share = shNewCode(); saveTrip(); shStart(); }
  const c = shFmt(trip.share);
  openSheet('Share this trip', `<p style="margin-top:0">Anyone with this code can see and change ${esc(trip.name)} in their own Waypoint. Changes reach everyone within seconds when online.</p>
    <div class="shcode">${esc(c)}</div>
    <div class="shqr" data-qr="${esc(shUrl(c))}"></div>
    <div class="btns"><button class="btn fill" data-shsend>${ico('share', 's')}Send the code</button><button class="btn" data-copy="${esc(c)}">${ico('copy', 's')}Copy</button></div>
    <p class="fine">Entries and travellers are encrypted on this phone and passed on through public Nostr relays, which can’t read them. Photos stay on each phone. To stop sharing with everyone, make a new code and send it only to the people you still want.</p>
    <div class="btns"><button class="btn" data-shnew>${ico('sync', 's')}Make a new code</button><button class="btn plain" data-shoff>Stop sharing on this phone</button></div>`);
  renderQRs($('#sheet-b'));
}
function joinSheet(code = '') {
  openSheet('Join a shared trip', `<form class="fm" id="tripjoin"><label>Trip code<input name="code" required autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="7KQ4-M9XD-2HF8-PRTA" value="${esc(code ? shFmt(code) : '')}" style="font:600 20px/1.3 ui-monospace,monospace;letter-spacing:.06em"></label>
    <p class="fine" style="margin:0">Ask someone on the trip for the code: Settings → Share this trip.</p>
    <div class="btns"><button class="btn fill" type="submit">${ico('check', 's')}Join</button><button class="btn" type="button" data-close>Cancel</button></div></form>`);
}
function shareHTML() {
  if (!trip.share) return `<div class="btns"><button class="btn" data-shshare>${ico('share', 's')}Share this trip</button><button class="btn" data-shjoin>${ico('users', 's')}Join a trip</button></div>`;
  const n = shCount();
  return `<div class="row wrap" style="margin-top:10px"><span class="chip ${n ? 'ok' : 'warn'}">${ico('users', 'xs')}${n ? `Shared · up to date ${esc(gWhen(SH.at))}` : 'Shared · offline'}</span></div>
    <div class="btns"><button class="btn" data-shshare>${ico('share', 's')}Trip code</button><button class="btn" data-shjoin>${ico('users', 's')}Join a trip</button></div>`;
}
async function shSend() {
  const c = shFmt(trip.share), text = `Join “${trip.name}” in Waypoint. Trip code: ${c}\n${shUrl(c)}`;
  try { if (NATIVE && NP.share) return await NP.share.share({ title: trip.name, text }); if (navigator.share) return await navigator.share({ title: trip.name, text }); } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('Copied the invitation'); } catch { toast('Copy the code above'); }
}
// A link with #join=CODE (from a shared invitation) opens the join sheet
function shFromHash() { const m = /^#join=([0-9A-Za-z-]+)/.exec(location.hash); if (!m) return false; history.replaceState(null, '', '#map'); setTimeout(() => joinSheet(m[1]), 300); return true; }
shFromHash(); addEventListener('hashchange', shFromHash);
if (trip.share) setTimeout(shStart, 1500);
