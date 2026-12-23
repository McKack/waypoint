// ============ ENTRIES IN AND OUT: share one entry as readable text, paste or share text in, merge into an entry ============
// An entry is sent as plain lines anyone can read, followed by a link (e.html on the website) that carries the entry itself:
// JSON, deflated and base64url'd, after the # so it never reaches the web server. Waypoko spots that link in anything
// pasted or shared to it. Anything else pasted or shared is read (simple patterns here, then the Travel Agent's model when
// it is set up) into the "Check what Waypoko found" form, which can save a new entry or fill in one that is already there.
const E_BASE = 'https://mckack.github.io/waypoint/e.html#';
const E_KEYS = ['cat', 'name', 'no', 'by', 'from', 'to', 'dep', 'arr', 'fromT', 'toT', 'fromTz', 'toTz', 'local', 'addr', 'addrLocal', 'near', 'stops', 'tel', 'in', 'out', 'datesOnly',
  'date', 'time', 'place', 'area', 'why', 'when', 'price', 'amount', 'cur', 'kind', 'due', 'text', 'note', 'codes', 'qr', 'lat', 'lng', 'osm', 'tz', 'status', 'tag'];
const E_ICON = { flight: '✈️', stay: '🏨', plan: '🎫', place: '📍', task: '✅', note: '📝', expense: '💳' };
const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function squeeze(str, how) {
  const st = new Blob([str]).stream().pipeThrough(how === 'in' ? new CompressionStream('deflate-raw') : new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(st).arrayBuffer());
}
async function entryLink(x) {
  const o = {}; E_KEYS.forEach(k => { if (x[k] != null && x[k] !== '' && !(Array.isArray(x[k]) && !x[k].length)) o[k] = x[k]; });
  const json = JSON.stringify(o);
  try { return E_BASE + '1' + b64u(await squeeze(json, 'in')); } catch { return E_BASE + '0' + b64u(new TextEncoder().encode(json)); }
}
async function entryFrom(data) {
  data = String(data || '').trim();
  try {
    const raw = data[0] === '1' ? new TextDecoder().decode(await squeeze(unb64u(data.slice(1)), 'out')) : data[0] === '0' ? new TextDecoder().decode(unb64u(data.slice(1))) : '';
    const o = JSON.parse(raw); if (!o || !CATS[o.cat]) return null;
    const it = {}; E_KEYS.forEach(k => { if (o[k] != null) it[k] = o[k]; });
    if (it.codes && !Array.isArray(it.codes)) delete it.codes;
    return it;
  } catch { return null; }
}
// Any text with a Waypoko entry link (the website link or the app's own ://entry?d=)
async function entryInText(t) {
  const m = /waypoint\/e\.html#([01][A-Za-z0-9_-]+)/.exec(t || '') || /mckack\.waypoint:\/\/entry\?d=([01][A-Za-z0-9_-]+)/.exec(t || '');
  return m ? entryFrom(m[1]) : null;
}
// The readable part
function whenLines(x) {
  const d = (iso, tz) => iso ? `${fmt(new Date(iso), tz, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${hm(new Date(iso), tz)}` : '';
  if (x.cat === 'flight') { const a = AP(x.from, x.fromTz), b = AP(x.to, x.toTz); return [x.dep && `Departs ${d(x.dep, a.tz)} (${a.city} time)${x.fromT ? `, terminal ${x.fromT}` : ''}`, x.arr && `Arrives ${d(x.arr, b.tz)} (${b.city} time)${x.toT ? `, terminal ${x.toT}` : ''}`]; }
  if (x.cat === 'stay') { const tz = itemTz(x), dd = iso => x.datesOnly ? fmt(new Date(iso), tz, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : d(iso, tz); return [x.in && `Check-in ${dd(x.in)}`, x.out && `Check-out ${dd(x.out)}`]; }
  if (x.date) return [labelYmd(x.date) + (x.time ? ', ' + x.time : '')];
  if (x.due) return ['Due ' + labelYmd(x.due)];
  return [];
}
function entryText(x, link) {
  const title = x.cat === 'flight' ? [x.no, x.from && x.to ? `${x.from} → ${x.to}` : ''].filter(Boolean).join(' · ') : (x.name || CATS[x.cat].one);
  const lines = [`${E_ICON[x.cat] || '•'} ${title}`, x.cat === 'flight' && x.by, x.local && x.local !== x.name && x.local, ...whenLines(x),
    x.addr || x.place || x.area, x.addrLocal, x.near && `Nearest station: ${x.near}`, x.tel && `Phone: ${x.tel}`,
    x.cat === 'expense' && x.amount != null && `Amount: ${x.amount} ${x.cur || trip.cur}`, x.price && `Price: ${x.price} ${trip.cur}`,
    ...(x.codes || []).map(c => `${c.l || 'Code'}: ${c.c}`), x.status === 'cancelled' && 'Cancelled',
    x.why, x.text, x.note, Number.isFinite(+x.lat) && x.lat != null && `Map: https://maps.google.com/?q=${(+x.lat).toFixed(6)},${(+x.lng).toFixed(6)}`];
  return lines.filter(Boolean).join('\n') + (link ? `\n\nOpen in Waypoko: ${link}` : '');
}
async function shareEntry(id) {
  const x = items.find(i => i.id === id); if (!x) return;
  const text = entryText(x, await entryLink(x)), title = x.no || x.name || CATS[x.cat].one;
  try {
    if (NATIVE) await NP.share.share({ title, text, dialogTitle: 'Send this entry' });
    else if (navigator.share) await navigator.share({ title, text });
    else { await navigator.clipboard.writeText(text); toast('Copied. Paste it in any message.'); }
  } catch (e) { if (!/cancel|abort/i.test(String(e && (e.message || e.name)))) { try { await navigator.clipboard.writeText(text); toast('Copied. Paste it in any message.'); } catch { toast('Couldn’t share it'); } } }
}

// ---- text in: the (+) "Paste" tile, text shared from another app, or "Add info" on an entry
function pasteSheet(targetId) {
  const t = targetId && items.find(i => i.id === targetId);
  openSheet(t ? `Add info to “${t.no || t.name}”` : 'Paste text', `<form class="fm" id="pasteform" data-target="${esc(targetId || '')}">
    <p class="small muted" style="margin:0">A confirmation email, a booking page, an address, or an entry someone sent you from Waypoko.</p>
    <textarea name="t" rows="8" placeholder="Paste here" required></textarea>
    <div class="btns"><button class="btn fill" type="submit">${ico('search', 's')}Read it</button><button class="btn" type="button" data-epastecb>${ico('doc', 's')}Paste from clipboard</button></div></form>`);
}
const mapsText = t => t.length < 600 && /(maps\.app\.goo\.gl|goo\.gl\/maps|google\.[a-z.]+\/maps|maps\.google\.|openstreetmap\.org|maps\.apple\.com)/i.test(t);
async function readText(text, targetId) {
  text = String(text || '').trim(); if (!text) return;
  const many = [...text.matchAll(/(?:waypoint\/e\.html#|mckack\.waypoint:\/\/entry\?d=)([01][A-Za-z0-9_-]+)/g)];
  if (many.length > 1 && !targetId) return bulkSheet((await Promise.all(many.map(m => entryFrom(m[1])))).filter(Boolean));
  const e = await entryInText(text); if (e) return importSheet(e, targetId);
  if (!targetId && mapsText(text)) { closeSheet(); return sharedPlace(text); }
  const legs = targetId ? [] : flightLegs(text);
  if (legs.length >= 2) { const codes = quickParse(text).codes.map(c => ({ l: c.label, c: c.code })); return bulkSheet(legs.map(l => ({ ...l, codes })), `${legs.length} flights found`); }
  pending = { text, target: targetId || '' }; scanNew();
}
// Patterns that need no model: booking references, flight numbers, addresses, phone numbers, dates, the first line as a name
const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
function quickParse(t) {
  t = String(t || ''); const o = { codes: [] }, seen = new Set(), lines = t.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const stop = /^(NUMBER|CONFIRMED|CONFIRMATION|DETAILS|BOOKING|REFERENCE|STATUS|TICKET|ORDER|VOUCHER|PENDING|CODE)$/;
  for (const m of t.matchAll(/\b(booking|confirmation|reservation|reference|order|ticket|voucher|pnr|record locator|e-?ticket|pin)\s*(?:number|no\.?|nr\.?|code|ref(?:erence)?|id|#)?\s*[:#]?\s*([A-Z0-9][A-Z0-9-]{4,24})\b/gi)) {
    const c = m[2]; if (c !== c.toUpperCase() || stop.test(c) || seen.has(c) || !(/\d/.test(c) || c.length <= 8)) continue;
    seen.add(c); o.codes.push({ label: m[1].replace(/^./, s => s.toUpperCase()), code: c });
  }
  const fl = /\bflight\s*(?:no\.?|number)?\s*:?\s*([A-Z0-9]{2})\s?(\d{1,4})\b/i.exec(t); if (fl) { o.flight = { no: (fl[1] + ' ' + fl[2]).toUpperCase() }; o.category = 'flight'; }
  const ad = /(?:^|\n)\s*(?:address|adresse|dirección|indirizzo|住所)\s*[:：]?\s*(.+)/i.exec(t) || /(〒\s?\d{3}-?\d{4}.*)/.exec(t);
  if (ad) o.address = ad[1].trim().slice(0, 200);
  const tel = /(?:tel|phone|telephone|電話)\.?\s*[:：]?\s*(\+?[\d][\d ()-]{6,})/i.exec(t); if (tel) o.tel = tel[1].trim();
  const iso = /\b(20\d\d)-(\d\d)-(\d\d)\b/.exec(t), wd = new RegExp(`\\b(\\d{1,2})\\.?\\s+(${MONTHS})[a-z]*\\.?,?\\s+(20\\d\\d)\\b|\\b(${MONTHS})[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(20\\d\\d)\\b`, 'i').exec(t);
  const mi = s => MONTHS.split('|').indexOf(s.slice(0, 3).toLowerCase()) + 1, p2 = n => String(n).padStart(2, '0');
  if (iso) o.date = `${iso[1]}-${iso[2]}-${iso[3]}`; else if (wd) o.date = wd[1] ? `${wd[3]}-${p2(mi(wd[2]))}-${p2(wd[1])}` : `${wd[6]}-${p2(mi(wd[4]))}-${p2(wd[5])}`;
  const tm = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(t); if (tm && o.date) o.time = p2(tm[1]) + ':' + tm[2];
  const first = lines.find(l => !/https?:\/\//.test(l) && l.length >= 3 && !/\b(confirm|thank|receipt|your (booking|order|reservation|trip)|booking (details|summary)|e-?ticket|itinerary)\b/i.test(l) && !/^[^:]{2,24}:/.test(l)); if (first && first.length <= 80) o.title = first.replace(/^(re|fwd?):\s*/i, '');
  const url = /https?:\/\/[^\s<>"]+/.exec(t); if (url) o.notes = url[0];
  return o;
}
// A confirmation with several flights (out and home, or connections): one flight per leg, when each has a flight number,
// two airports, a date and a departure time. Used before the model, so a whole KLM or SAS email becomes its legs.
const NOT_AP = /^(JPY|NOK|SEK|DKK|EUR|USD|GBP|PNR|REF|TAX|FEE|VAT|THE|AND|FOR|SAT|SUN|MON|TUE|WED|THU|FRI|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|KLM|SAS|ANA|JAL)$/;
function dateIn(s, pick = 'last') {
  const p2 = n => String(n).padStart(2, '0'), mi = x => MONTHS.split('|').indexOf(x.slice(0, 3).toLowerCase()) + 1, out = [];
  for (const m of s.matchAll(new RegExp(`\\b(20\\d\\d)-(\\d\\d)-(\\d\\d)\\b|\\b(\\d{1,2})\\.?\\s+(${MONTHS})[a-z]*\\.?,?(?:\\s+(20\\d\\d))?\\b|\\b(${MONTHS})[a-z]*\\.?\\s+(\\d{1,2})(?:,?\\s+(20\\d\\d))?\\b|\\b(\\d{1,2})\\.(\\d{1,2})\\.(20\\d\\d)\\b`, 'gi'))) {
    let y, mo, d;
    if (m[1]) [y, mo, d] = [m[1], m[2], m[3]]; else if (m[4]) [y, mo, d] = [m[6], mi(m[5]), m[4]]; else if (m[7]) [y, mo, d] = [m[9], mi(m[7]), m[8]]; else [y, mo, d] = [m[12], m[11], m[10]];
    if (!y) { const now = new Date(), cand = new Date(now.getFullYear(), mo - 1, +d); y = cand < new Date(now - 60 * 864e5) ? now.getFullYear() + 1 : now.getFullYear(); } // no year: the next one
    if (+mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31) out.push(`${y}-${p2(mo)}-${p2(d)}`);
  }
  return pick === 'last' ? out[out.length - 1] || '' : out[0] || '';
}
function flightLegs(t) {
  t = String(t || ''); const ms = [...t.matchAll(/\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{1,4})\b(?!\s*(?:kg|km|min|%|:))/g)], legs = []; let lastDate = '';
  ms.forEach((m, i) => {
    const after = t.slice(m.index + m[0].length, ms[i + 1] ? ms[i + 1].index : m.index + 400), before = t.slice(Math.max(0, m.index - 160), m.index);
    const pair = /\b([A-Z]{3})\b\s*(?:→|->|–|—|-|to)\s*\b([A-Z]{3})\b/.exec(after);
    const aps = pair ? [pair[1], pair[2]] : [...after.matchAll(/\(([A-Z]{3})\)|\b([A-Z]{3})\b/g)].map(x => x[1] || (AIRPORTS[x[2]] ? x[2] : '')).filter(c => c && !NOT_AP.test(c));
    const times = [...after.matchAll(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g)].map(x => x[1].padStart(2, '0') + ':' + x[2]);
    const date = dateIn(before) || dateIn(after.split(/\b([01]?\d|2[0-3])[:.][0-5]\d\b/)[0], 'first') || lastDate;
    if (aps.length < 2 || aps[0] === aps[1] || !times.length || !date) return;
    lastDate = date;
    const from = aps[0], to = aps[1], no = m[1] + ' ' + m[2];
    if (legs.some(l => l.no === no && l.dep.startsWith(date))) return;
    const dep = wallToIso(date + 'T' + times[0], AP(from).tz);
    let arr = ''; if (times[1]) { const plus = /\+\s?([12])\b/.exec(after); let ad = date; if (plus || times[1] < times[0]) { const d = new Date(date + 'T12:00Z'); d.setUTCDate(d.getUTCDate() + (plus ? +plus[1] : 1)); ad = d.toISOString().slice(0, 10); } arr = wallToIso(ad + 'T' + times[1], AP(to).tz); }
    legs.push({ cat: 'flight', no, from, to, dep, arr });
  });
  return legs;
}
// The model's answer, with gaps filled from the patterns (and every code either of them found)
function mergeFound(ai, q) {
  const e = ai && !ai.err ? { ...ai } : {}; if (ai && ai.err) e.err = ai.err;
  for (const k of ['title', 'date', 'time', 'address', 'category']) if (!e[k] && q[k]) e[k] = q[k];
  if (q.flight && !(e.flight && e.flight.no)) e.flight = { ...(e.flight || {}), ...q.flight };
  const have = new Set((e.codes || []).map(c => c && String(c.code).replace(/\s/g, '')));
  e.codes = [...(e.codes || []), ...q.codes.filter(c => !have.has(c.code))];
  if (q.tel) e.tel = e.tel || q.tel;
  if (q.notes && !String(e.notes || '').includes(q.notes)) e.notes = [e.notes, q.notes].filter(Boolean).join('\n');
  return e;
}

// ---- an entry someone sent: add it to a trip, or fill in an entry that's already there
let incoming = null;
function importSheet(it, targetId) {
  incoming = { it: { ...it, id: uid() } };
  if (targetId) return mergeSheet(targetId);
  const c = CATS[it.cat], trips = tripList();
  openSheet(`Shared ${c.one}`, `<form class="fm" id="eimpform">
    <div class="card" style="white-space:pre-wrap;margin:0">${esc(entryText(it))}</div>
    ${it.qr ? `<div class="small muted">${ico('qr', 'xs')} With its QR code</div>` : ''}
    ${trips.length > 1 ? `<label>Trip<select name="trip">${trips.map(t => `<option value="${esc(t.id)}"${t.current ? ' selected' : ''}>${esc(t.name)}${t.current ? ' (open now)' : ''}</option>`).join('')}</select></label>` : ''}
    <div class="btns"><button class="btn fill" type="submit">${ico('plus', 's')}Add to trip</button><button class="btn" type="button" data-emerge>${ico('edit', 's')}Add to an entry already there</button></div></form>`);
}
// Several entries at once (a whole list pasted in): tick which to add; ones that look like an entry already there start unticked
let bulk = [];
// What merging `inc` into x would do, without asking: fill empty fields, add codes, add to notes, put it on the map
function fillPlan(x, inc) {
  const a = adapt(inc, x.cat), set = {}; let codes = [], n = 0;
  for (const [k, v] of Object.entries(a)) {
    if (['lat', 'lng', 'osm', 'datesOnly', 'fromTz', 'toTz', '_photo'].includes(k)) continue;
    if (k === 'codes') { const have = new Set((x.codes || []).map(c => c.c.replace(/\s/g, ''))); codes = v.filter(c => c.c && !have.has(c.c.replace(/\s/g, ''))); continue; }
    if (['note', 'why', 'text'].includes(k)) { if (!String(x[k] || '').includes(v)) { set[k] = [x[k], v].filter(Boolean).join('\n'); n++; } continue; }
    if (x[k] == null || x[k] === '') { set[k] = v; n++; if (k === 'in' && a.datesOnly != null) set.datesOnly = a.datesOnly; if (k === 'from' && a.fromTz) set.fromTz = a.fromTz; if (k === 'to' && a.toTz) set.toTz = a.toTz; }
  }
  if (a.lat != null && !hasLL(x)) { set.lat = a.lat; set.lng = a.lng; set.geo = 'set'; if (a.osm) set.osm = a.osm; n++; }
  if (codes.length) set.codes = [...(x.codes || []), ...codes];
  return { set, n, codes: codes.length };
}
const planWords = f => [f.n && `fills ${f.n} ${f.n === 1 ? 'detail' : 'details'}`, f.codes && `adds ${f.codes} ${f.codes === 1 ? 'code' : 'codes'}`].filter(Boolean).join(', ') || 'nothing new';
function bulkSheet(list, title) {
  const taken = new Map();
  bulk = list.map((it, i) => {
    const ms = items.filter(x => x.cat !== 'expense').map(x => ({ x, s: likeness(x, it) })).sort((a, b) => b.s - a.s).filter(r => matchPct(r.s) >= 35).slice(0, 3);
    const b = { it: { ...it, id: uid() }, ms, act: 'new' };
    if (ms[0] && matchPct(ms[0].s) >= 60) { const o = taken.get(ms[0].x.id); if (!o || o.s < ms[0].s) { if (o) bulk_[o.i].act = 'new'; taken.set(ms[0].x.id, { i, s: ms[0].s }); b.act = 'm:' + ms[0].x.id; } }
    return (bulk_[i] = b);
  });
  bulk_ = [];
  if (!bulk.length) return toast('Those shared entries couldn’t be read');
  const nm = x => x.no || x.name || CATS[x.cat].one, upd = bulk.filter(b => b.act !== 'new').length;
  openSheet(title || `${bulk.length} shared entries`, `<form class="fm" id="bulkform">
    <p class="small muted" style="margin:0">${upd ? `${upd} look like entries already in the trip: they’re added to those (empty details filled, codes and notes added, nothing replaced). ` : ''}Change any row, or untick it.</p>
    ${bulk.map((b, i) => { const f = b.ms.map(m => [m, fillPlan(m.x, b.it)]); return `<div class="mrow brow"><input type="checkbox" name="b" value="${i}" checked aria-label="Include"><span><b>${E_ICON[b.it.cat] || ''} ${esc(nm(b.it))}</b><span>${esc([...whenLines(b.it)].filter(Boolean)[0] || CATS[b.it.cat].one)}</span>${f.length ? `<select name="a${i}">
      <option value="new"${b.act === 'new' ? ' selected' : ''}>Add as new</option>${f.map(([m, p]) => `<option value="m:${esc(m.x.id)}"${b.act === 'm:' + m.x.id ? ' selected' : ''}>${matchPct(m.s)}% match · add to “${esc(nm(m.x))}” (${planWords(p)})</option>`).join('')}</select>` : ''}</span></div>`; }).join('')}
    <div class="btns"><button class="btn fill" type="submit">${ico('check', 's')}Save</button><button class="btn" type="button" data-close>Cancel</button></div></form>`);
}
let bulk_ = [];
async function saveBulk(f) {
  const fd = new FormData(f), pick = fd.getAll('b').map(Number); closeSheet();
  const now = Date.now(), done = []; let added = 0, merged = 0;
  for (const i of pick) {
    const b = bulk[i]; if (!b) continue; const act = String(fd.get('a' + i) || 'new');
    if (act.startsWith('m:')) {
      const j = items.findIndex(x => x.id === act.slice(2)); if (j < 0) continue;
      const p = fillPlan(items[j], b.it); merged++; if (!p.n && !p.codes) continue;
      items[j] = { ...items[j], ...p.set, updated: now }; done.push(items[j]);
    } else { const it = clean(b.it); it.updated = now; items.push(it); done.push(it); added++; }
  }
  store.set('items', items); render(true); if (db) for (const it of done) try { await db.doc(`${base()}/items/${it.id}`).set(strip(it)); } catch {}
  toast([added && `Added ${added}`, merged && `updated ${merged}`].filter(Boolean).join(', ').replace(/^u/, 'U') || 'Nothing to add'); bulk = [];
}
async function saveImport(f) {
  if (!incoming) return; const tid = String(new FormData(f).get('trip') || trip.id), it = clean({ ...incoming.it });
  closeSheet(); await addToTrip(tid, it); incoming = null;
  toast(tid === trip.id ? 'Added to your trip' : `Added to ${(tripById(tid) || {}).name || 'the trip'}`);
  if (tid === trip.id) openDetail(it.id);
}

// ---- merge: pick the entry (best guesses first), then choose which details to take
const wordSet = s => new Set(String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2));
const dayOf = x => x.date || x.due || (x.dep && ymd(new Date(x.dep), AP(x.from, x.fromTz).tz)) || (x.in && ymd(new Date(x.in), itemTz(x))) || '';
// How sure a match is, as a percentage: half way at a score of 11 (same kind + the same words)
const matchPct = s => Math.round(100 / (1 + Math.exp(-(s - 11) / 2.5)));
function likeness(x, inc) {
  let s = x.cat === inc.cat ? 3 : 0;
  const a = wordSet([x.name, x.no, x.local, x.addr, x.place].join(' ')), b = wordSet([inc.name, inc.no, inc.local, inc.addr, inc.place].join(' '));
  if (a.size && b.size) { let n = 0; b.forEach(w => a.has(w) && n++); s += 8 * n / Math.min(a.size, b.size); }
  const cs = new Set((x.codes || []).map(c => c.c)); if ((inc.codes || []).some(c => cs.has(c.c))) s += 10;
  if (inc.no && x.no && inc.no.replace(/\s/g, '') === x.no.replace(/\s/g, '')) s += 10;
  const norm = v => String(v || '').toLowerCase().normalize('NFKC').replace(/[\s\p{P}]+/gu, '');
  if (norm(inc.name) && norm(inc.name) === norm(x.name)) s += 6;
  if (norm(inc.addrLocal) && norm(inc.addrLocal) === norm(x.addrLocal)) s += 6;
  const d = dayOf(inc), dx = dayOf(x); if (d && d === dx) s += 4; else if (d && dx) s -= 6;
  if (hasLL(x) && Number.isFinite(+inc.lat) && inc.lat != null && distM({ lat: +x.lat, lng: +x.lng }, { lat: +inc.lat, lng: +inc.lng }) < 250) s += 6;
  return s;
}
function pickMerge() {
  if (!incoming) return; const inc = incoming.it;
  const list = items.filter(x => x.cat !== 'expense').map(x => ({ x, s: likeness(x, inc) })).sort((a, b) => b.s - a.s);
  const top = list.filter(r => matchPct(r.s) >= 35).slice(0, 4), rest = list.filter(r => !top.includes(r));
  const row = ({ x, s }) => `<button class="li" data-emergeto="${esc(x.id)}"><span class="tone">${ico(CATS[x.cat].icon, 's')}</span><span><b>${esc(x.no || x.name || CATS[x.cat].one)}</b><span>${esc([CATS[x.cat].one, dayOf(x) && labelYmd(dayOf(x)), top.some(r => r.x === x) && matchPct(s) + '% match'].filter(Boolean).join(' · '))}</span></span>${ico('chev', 's')}</button>`;
  openSheet('Add to which entry?', `${top.length ? `<h3 style="margin-top:0">Likely matches</h3><div class="list">${top.map(row).join('')}</div><h3>Everything else</h3>` : ''}<div class="list">${rest.map(row).join('') || '<p class="muted">No entries yet.</p>'}</div>`);
}
// The shared details in the words of the target's kind of entry
function adapt(inc, cat) {
  const o = {}, put = (k, v) => { if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) o[k] = v; };
  const addr = inc.addr || inc.place || (inc.cat === 'place' ? inc.area : '');
  put(cat === 'plan' ? 'place' : cat === 'stay' || cat === 'place' ? 'addr' : '', addr); delete o[''];
  if (['plan', 'stay', 'place'].includes(cat)) ['addrLocal', 'near'].forEach(k => put(k, inc[k]));
  if (['stay', 'place'].includes(cat)) put('local', inc.local);
  if (cat === 'stay') put('tel', inc.tel);
  put('qr', inc.qr);
  if (cat === 'plan' || cat === 'place') put('price', inc.price);
  if (cat === 'plan') { put('date', inc.date || (inc.in && ymd(new Date(inc.in), itemTz(inc)))); put('time', inc.time); }
  if (cat === 'stay') { put('in', inc.in); put('out', inc.out); if (inc.in) put('datesOnly', inc.datesOnly); }
  if (cat === 'flight') ['no', 'by', 'from', 'to', 'dep', 'arr', 'fromT', 'toT', 'fromTz', 'toTz'].forEach(k => put(k, inc[k]));
  if (cat === 'task') put('due', inc.due || inc.date);
  if (['flight', 'stay', 'plan', 'note'].includes(cat)) put('codes', inc.codes);
  else if (inc.codes && inc.codes.length) put('_codesNote', inc.codes.map(c => `${c.l || 'Code'}: ${c.c}`).join('\n'));
  const note = [inc.note, inc.why, inc.text, o._codesNote, cat !== 'stay' && inc.tel && `Phone: ${inc.tel}`].filter(Boolean).join('\n'); delete o._codesNote;
  put(cat === 'place' ? 'why' : cat === 'note' ? 'text' : 'note', note);
  if (inc.lat != null && Number.isFinite(+inc.lat) && cat !== 'flight') { o.lat = +inc.lat; o.lng = +inc.lng; if (inc.osm) o.osm = inc.osm; }
  if (incoming && incoming.photo) o._photo = true;
  return o;
}
const LABEL = { place: 'Place or address', addr: 'Address', local: 'Name in local script', addrLocal: 'Address in local script', near: 'Nearest station', tel: 'Phone', qr: 'QR code',
  price: 'Price', date: 'Date', time: 'Time', in: 'Check-in', out: 'Check-out', no: 'Flight number', by: 'Airline', from: 'From', to: 'To', dep: 'Departure', arr: 'Arrival',
  fromT: 'Departure terminal', toT: 'Arrival terminal', due: 'Due', note: 'Note', why: 'Why go', text: 'Text' };
const shortV = (k, v, x) => k === 'qr' ? 'a QR code' : ['in', 'out', 'dep', 'arr'].includes(k) ? isoToWall(v, k === 'dep' ? AP(x.from, x.fromTz).tz : k === 'arr' ? AP(x.to, x.toTz).tz : itemTz(x)).replace('T', ' ') : String(v).length > 70 ? String(v).slice(0, 70) + '…' : String(v);
function mergeSheet(id) {
  const x = items.find(i => i.id === id); if (!x || !incoming) return;
  const a = adapt(incoming.it, x.cat), rows = [];
  for (const [k, v] of Object.entries(a)) {
    if (['lat', 'lng', 'osm', 'datesOnly', 'fromTz', 'toTz', '_photo'].includes(k)) continue;
    if (k === 'codes') { const have = new Set((x.codes || []).map(c => c.c.replace(/\s/g, ''))), add = v.filter(c => c.c && !have.has(c.c.replace(/\s/g, ''))); if (add.length) rows.push([k, true, `Add ${add.length === 1 ? 'code' : 'codes'}`, add.map(c => (c.l ? c.l + ' ' : '') + c.c).join(', ')]); continue; }
    if (['note', 'why', 'text'].includes(k)) { if (!String(x[k] || '').includes(v)) rows.push([k, true, x[k] ? `Add to ${LABEL[k].toLowerCase()}` : LABEL[k], shortV(k, v, x)]); continue; }
    if (x[k] == null || x[k] === '') rows.push([k, true, LABEL[k] || k, shortV(k, v, { ...x, ...a })]);
    else if (String(x[k]) !== String(v)) rows.push([k, false, `Replace ${(LABEL[k] || k).toLowerCase()}`, `${shortV(k, x[k], x)} → ${shortV(k, v, { ...x, ...a })}`]);
  }
  if (a.lat != null) { const has = hasLL(x); if (!has || distM({ lat: +x.lat, lng: +x.lng }, { lat: a.lat, lng: a.lng }) > 30) rows.push(['ll', !has, has ? 'Move the pin' : 'Put it on the map', `${a.lat.toFixed(5)}, ${a.lng.toFixed(5)}`]); }
  if (a._photo) rows.push(['photo', true, 'Keep the photo with it', '']);
  incoming.to = id; incoming.a = a;
  openSheet(`Add to “${x.no || x.name}”`, rows.length ? `<form class="fm" id="mergeform">
    <p class="small muted" style="margin:0">Untick anything you don’t want.</p>
    ${rows.map(([k, on, l, v]) => `<label class="mrow"><input type="checkbox" name="m" value="${esc(k)}"${on ? ' checked' : ''}><span><b>${esc(l)}</b>${v ? `<span>${esc(v)}</span>` : ''}</span></label>`).join('')}
    <div class="btns"><button class="btn fill" type="submit">${ico('check', 's')}Save</button><button class="btn" type="button" data-emerge>Pick another entry</button></div></form>`
    : `<p>“${esc(x.no || x.name)}” already has everything that was shared.</p><div class="btns"><button class="btn" data-emerge>Pick another entry</button><button class="btn" data-close>Close</button></div>`);
}
async function saveMerge(f) {
  if (!incoming || !incoming.to) return; const x = clone(items.find(i => i.id === incoming.to) || {}); if (!x.id) return;
  const pick = new Set(new FormData(f).getAll('m')), a = incoming.a;
  for (const k of pick) {
    if (k === 'codes') { const have = new Set((x.codes || []).map(c => c.c.replace(/\s/g, ''))); x.codes = [...(x.codes || []), ...a.codes.filter(c => c.c && !have.has(c.c.replace(/\s/g, '')))]; }
    else if (['note', 'why', 'text'].includes(k)) x[k] = [x[k], a[k]].filter(Boolean).join('\n');
    else if (k === 'll') { x.lat = a.lat; x.lng = a.lng; x.geo = 'set'; if (a.osm) x.osm = a.osm; }
    else if (k !== 'photo') { x[k] = a[k]; if (k === 'in' && a.datesOnly != null) x.datesOnly = a.datesOnly; if (k === 'from' && a.fromTz) x.fromTz = a.fromTz; if (k === 'to' && a.toTz) x.toTz = a.toTz; }
  }
  openSheet('Saving', '<div class="row"><div class="spin"></div><span>Saving…</span></div>');
  if (pick.has('photo') && incoming.photo) { const ph = await uploadPhoto(incoming.photo, pending && pending.blob === incoming.photo ? pending.file : null); if (ph) x.photos = [...(x.photos || []), ph]; }
  await saveItem(x, true); incoming = null; pending = null; toast('Entry updated'); openDetail(x.id);
}
// A place on the map (searched, tapped or shared from Google Maps) as details for an entry
async function placeToEntry() {
  const pl = mSel; if (!pl) return;
  if (pl.details && !pl.done) { openSheet('Getting the details', '<div class="row"><div class="spin"></div><span>One moment…</span></div>'); await pl.details; }
  incoming = { it: clean({ cat: 'place', name: pl.name, addr: pl.addr, local: pl.local, addrLocal: pl.addrLocal, lat: +(+pl.lat).toFixed(6), lng: +(+pl.lng).toFixed(6), osm: pl.osm, tel: pl.tags && (pl.tags.phone || pl.tags['contact:phone']) }) };
  pickMerge();
}
// Files shared from another app (an e-ticket PDF from an email): copied to the app's cache by MainActivity
async function sharedFile(q) {
  try {
    const r = await NP.fs.readFile({ path: q.get('path'), directory: 'CACHE' });
    const bin = Uint8Array.from(atob(r.data), c => c.charCodeAt(0)), f = new File([bin], q.get('name') || 'shared', { type: q.get('type') || '' });
    setTimeout(() => handlePhoto(f, ''), 300);
  } catch { toast('Couldn’t open the shared file'); }
}
// Click actions (wired from the main handler)
function entryAct(d) {
  if (d.eshare) shareEntry(d.eshare);
  else if (d.epaste != null) pasteSheet(d.epaste || '');
  else if (d.epastecb != null) navigator.clipboard.readText().then(t => { const a = $('#pasteform textarea'); if (a) a.value = t; if (!t) toast('The clipboard is empty'); }).catch(() => toast('Long-press the box and choose Paste'));
  else if (d.emerge != null) pickMerge();
  else if (d.emergeto) mergeSheet(d.emergeto);
  else if (d.scanmerge != null) scanToMerge();
  else if (d.pmerge != null) placeToEntry();
  else if (d.typesheet) typeSheet(d.typesheet);
  else if (d.retype) retype(d.retype, d.to);
  else return false;
  return true;
}

// ---- change an entry's type (a suggestion imported as a booking → a place of interest, and back)
const TYPES = [['plan', 'Ticket or booking'], ['place', 'Place of interest'], ['stay', 'Stay'], ['flight', 'Flight'], ['task', 'To-do'], ['note', 'Note'], ['expense', 'Expense']];
const WHEN_KEYS = ['date', 'time', 'in', 'out', 'dep', 'arr', 'due', 'tz', 'datesOnly', 'fromTz', 'toTz'];
const typeOf = x => x.cat;
function convertEntry(x, type) {
  const cat = type;
  if (cat === x.cat) return { ...x };
  const keep = ['id', 'qr', 'photos', 'local', 'osm', 'geo', 'src', 'done', 'who', 'cal', ...G_LINK];
  const o = { cat }; keep.forEach(k => { if (x[k] != null && x[k] !== '') o[k] = x[k]; });
  o.name = x.name || (x.cat === 'flight' ? [x.no, x.from && x.to ? `${x.from} → ${x.to}` : ''].filter(Boolean).join(' ') : '') || CATS[x.cat].one;
  const a = adapt(x, cat); delete a._photo; Object.assign(o, a);
  // dates the new type has no field for stay on the entry, unseen, so changing back brings them back
  WHEN_KEYS.forEach(k => { if (o[k] == null && x[k] != null && x[k] !== '') o[k] = x[k]; });
  if (cat === 'expense') { if (x.price && o.amount == null) o.amount = +x.price; o.cur = o.cur || trip.cur; if (x.date || x.due) o.date = x.date || x.due; }
  if (cat === 'place' && x.place && !o.addr) o.addr = x.place;
  if (cat === 'place' && x.area) o.area = x.area;
  return clean(o);
}
function typeSheet(id) {
  const x = items.find(i => i.id === id); if (!x) return; const cur = typeOf(x);
  openSheet('Change type', `<div class="list">${TYPES.map(([k, l]) => `<button class="li" data-retype="${esc(id)}" data-to="${k}"${k === cur ? ' aria-current="true"' : ''}><span class="tone">${ico(CATS[k].icon, 's')}</span><span><b>${esc(l)}</b>${k === cur ? '<span>Now</span>' : ''}</span>${k === cur ? ico('check', 's') : ''}</button>`).join('')}</div>`);
}
async function retype(id, type) {
  const x = items.find(i => i.id === id); if (!x) return;
  if (typeOf(x) === type) return openDetail(id);
  const o = convertEntry(x, type); await saveItem(o, true);
  toast(`Now a ${CATS[o.cat].one}`); openDetail(id);
}
// The editor's Type box: turn what's typed so far into the other type and redraw the form
function edRetype(sel) {
  const f = sel.form, cat = f.dataset.cat, id = f.dataset.id, base = id ? clone(items.find(i => i.id === id) || {}) : { cat };
  const now = readForm(f, CATS[cat].fields, { ...base, cat });
  const o = convertEntry(now, sel.value);
  openEditor(o.cat, id, o, o);
}

// ---- Google Maps saved places: a Takeout zip, one list's CSV or "Saved Places.json"
// Zip: read the central directory, inflate with DecompressionStream (no library)
async function unzip(blob, want) {
  const b = new Uint8Array(await blob.arrayBuffer()), dv = new DataView(b.buffer), out = [];
  let e = b.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true), td = new TextDecoder();
  for (let i = 0; i < n && dv.getUint32(p, true) === 0x02014b50; i++) {
    const meth = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = td.decode(b.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (!want(name)) continue;
    const s = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = b.subarray(s, s + csz);
    const data = meth === 0 ? raw : new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    out.push({ name, text: td.decode(data) });
  }
  return out;
}
function csvRows(t) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(Boolean));
}
// One list of {name, addr, note, url, lat, lng}
function gmList(file, text) {
  const list = (file.split('/').pop() || '').replace(/\.(csv|json)$/i, '').trim(), out = [];
  if (/\.json$/i.test(file)) {
    let j; try { j = JSON.parse(text); } catch { return null; }
    for (const f of (j && j.features) || []) {
      const pr = f.properties || {}, loc = pr.location || {}, c = (f.geometry || {}).coordinates || [];
      const ll = (c[0] || c[1]) ? { lat: +c[1], lng: +c[0] } : gmapsLL(pr.google_maps_url);
      out.push({ name: loc.name || pr.Title || '', addr: loc.address || '', note: pr.Comment || '', url: pr.google_maps_url || '', ...(ll || {}) });
    }
  } else {
    const rows = csvRows(text.replace(/^\uFEFF/, '')), h = (rows.shift() || []).map(x => x.trim().toLowerCase()), col = k => h.indexOf(k);
    if (col('title') < 0 || col('url') < 0) return null;
    for (const r of rows) {
      const url = r[col('url')] || '', ll = gmapsLL(url);
      out.push({ name: r[col('title')] || '', note: [r[col('note')], r[col('comment')]].filter(Boolean).join('\n'), url, ...(ll || {}) });
    }
  }
  return { list: list || 'Saved', places: out.filter(p => p.name || p.lat != null) };
}
let gmLists = [];
async function gmImport(file) {
  toast('Reading your saved places…'); let files;
  try {
    if (/\.zip$/i.test(file.name) || file.type.includes('zip')) files = await unzip(file, n => /maps|saved/i.test(n) && /\.(csv|json)$/i.test(n));
    else files = [{ name: file.name, text: await file.text() }];
  } catch { return toast('That file couldn’t be read'); }
  gmLists = files.map(f => gmList(f.name, f.text)).filter(l => l && l.places.length);
  if (!gmLists.length) return toast('No saved places in that file');
  const c = tripCentre(), near = p => !c || p.lat == null || distM(c, p) < 1e6;
  openSheet('Saved places', `<form class="fm" id="gmform">
    <p class="small muted" style="margin:0">Pick the lists to add to this trip. Places far from the trip are left out.</p>
    ${gmLists.map((l, i) => { const n = l.places.filter(near).length; return `<label class="mrow"><input type="checkbox" name="l" value="${i}"${n && gmLists.length < 4 ? ' checked' : ''}><span><b>${esc(l.list)}</b><span>${n} of ${l.places.length} near the trip</span></span></label>`; }).join('')}
    <div class="btns"><button class="btn fill" type="submit">${ico('check', 's')}Next</button><button class="btn" type="button" data-close>Cancel</button></div></form>`);
}
async function gmPick(f) {
  const pick = new FormData(f).getAll('l').map(Number), c = tripCentre(); closeSheet();
  const seen = new Set(), todo = [];
  for (const i of pick) for (const p of gmLists[i].places) { const k = (p.name + '|' + (p.url || p.addr)).toLowerCase(); if (!seen.has(k)) { seen.add(k); todo.push({ ...p, list: gmLists[i].list }); } }
  if (!todo.length) return;
  const out = []; let done = 0;
  for (const p of todo) {
    if (p.lat == null) {
      toast(`Finding places… ${++done} of ${todo.filter(x => x.lat == null).length}`);
      try { const h = await photon1([p.name, p.addr].filter(Boolean).join(', '), c); if (h && (!c || distM(c, { lat: h.lat, lng: h.lon }) < 1e6)) Object.assign(p, { lat: h.lat, lng: h.lon, geo: 'approx' }); } catch {}
    }
    if (c && p.lat != null && distM(c, p) >= 1e6) continue;
    out.push({ cat: 'place', name: p.name || 'Saved place', addr: p.addr || '', why: p.note || '', note: p.url ? `From Google Maps (${p.list}): ${p.url}` : '', src: 'gmaps',
      ...(p.lat != null ? { lat: +p.lat, lng: +p.lng, geo: p.geo || 'set' } : {}) });
  }
  if (!out.length) return toast('None of those places are near this trip');
  bulkSheet(out, `${out.length} saved ${out.length === 1 ? 'place' : 'places'}`);
}
