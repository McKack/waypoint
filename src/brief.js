// ============ HEADS-UPS FROM THE TRAVEL AGENT ============
// The avatar in the corner speaks up: a short brief once in the morning and once in the evening, and nudges when something is close or
// may go wrong (leave now, a flight, weather, entries that disagree, to-dos). All worked out on the phone from the trip. Only the
// brief's wording may come from the AI, when one is set up. Each is said once (store `brief`: key → when).
const BR = { q: [], now: null, t: 0, last: 0, list: [], fresh: false, card: false, busy: false };
const nWord = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const brItem = x => { const it = tdItem(x); return it ? { open: it.id } : { go: 'plan' }; };
// The trip's first and last day, from everything dated in it
function brSpan(M) { const l = M.items.filter(x => x.k !== 'gap'); return l.length ? [l[0].day, l.reduce((a, x) => x.day > a ? x.day : a, l[0].day)] : null; }
function brDaily(M) {
  const { now } = M, tz = trip.tz, today = ymd(now, tz), span = brSpan(M); if (!span || today > span[1]) return null;
  const h = +hm(now, tz).slice(0, 2), open = M.tasks.filter(t => !t.done).length;
  if (today < span[0]) {
    const n = Math.round((Date.parse(span[0]) - Date.parse(today)) / 864e5); if (n > 30) return null;
    return { k: 'day:' + today, i: 'plane', t: `${n === 1 ? 'Your trip starts tomorrow' : `${n} days until ${trip.name}`}.${open ? ` ${nWord(open, 'to-do')} left.` : ''}`, go: 'plan' };
  }
  const eve = h >= 18, day = eve ? addDays(today, 1) : today, its = M.items.filter(x => x.day === day && x.k !== 'gap' && (eve || x.allDay || x.ms > now)); if (eve && day > span[1]) return null;
  const first = its.find(x => !x.allDay) || its[0], hot = first && first.k === 'fl' ? first.f.F.tz : tz;
  const here = tdHere(M), a = eve ? Date.parse(wallToIso(day + 'T09:00', tz)) : now, w = here && wxAt(here, a, eve ? a + 9 * 36e5 : now + 9 * 36e5); if (here) wxNeed(here);
  const plan = its.length ? `${eve ? 'Tomorrow' : its.length === 1 ? 'Still to come today' : 'Today'}: ${its.length === 1 ? '' : nWord(its.length, 'thing') + ', first '}${itemTitle(first)}${first.allDay ? '' : ' at ' + hm(first.ms, hot)}.` : `Nothing planned ${eve ? 'for tomorrow' : 'for the rest of today'}.`;
  const sky = w ? ` ${wxDeg(w.lo) === wxDeg(w.hi) ? wxDeg(w.lo) : wxDeg(w.lo) + ' to ' + wxDeg(w.hi)}, ${w.bad.length ? w.bad.join(' and ') : w.mm >= .5 ? 'some rain' : wxSym(w.sym)[1].toLowerCase()}.` : '';
  return { k: (eve ? 'eve:' : 'day:') + today, i: eve ? 'moon' : 'sun', t: `${eve ? '' : h < 12 ? 'Good morning. ' : ''}${plan}${sky}`, ai: true, must: first ? itemTitle(first) : '', ...(its.length === 1 ? brItem(first) : { go: 'plan' }) };
}
function brNudges(M) {
  const { now } = M, tz = trip.tz, today = ymd(now, tz), out = [], min = m => m < 60 ? `${Math.max(1, Math.round(m))} min` : `${Math.floor(m / 60)} h${Math.round(m % 60) ? ` ${Math.round(m % 60)} min` : ''}`, put = o => out.push(o);
  if (TX.ride && TX.ride.num) put({ k: `tx:${TX.ride.id}:${TX.ride.num}`, i: 'car', hot: 1, t: `Your taxi is ${TX.ride.num}. Say “${numSay(TX.ride.num)}”.`, taxi: 1 });
  const near = M.items.filter(x => !x.allDay && x.ms > now && x.ms < now + 24 * 36e5 && !(x.k === 'fl' && x.f.cx)), tl = new Map(), legs = store.peek('tleg') || {};
  for (const d of new Set(near.map(x => x.day))) for (const l of tlegPairs({ items: M.items.filter(x => x.day === d && x.k !== 'gap') })) tl.set(l.after, l);
  for (const x of near) {
    const m = (x.ms - now) / 6e4, l = tl.get(x.id + x.k), c = l && legs[tlegKey(l)], a = brItem(x);
    if (x.k === 'fl') {
      if (m <= 240) put({ k: `fl:${x.id}:${x.ms}`, i: 'plane', hot: 1, t: `${x.f.no} to ${x.f.T.city || x.f.to} leaves in ${min(m)}, at ${hm(x.ms, x.f.F.tz)}.`, ...a });
      else put({ k: `chk:${x.id}:${x.ms}`, i: 'plane', t: `${x.f.no} leaves in ${min(m)}. Online check-in may be open now.`, ...a });
    } else if (x.k === 'act' && c && c.lb && c.lb - now < 30 * 6e4 && m > 0) put({ k: `lv:${x.id}:${x.ms}`, i: c.m === 'foot' ? 'walk' : 'train', hot: 1, t: `${c.lb > now ? `Leave by ${hm(c.lb, tz)}` : 'Time to leave'} for ${itemTitle(x)}, ${durTxt(c.s)} ${c.m === 'foot' ? 'on foot' : 'by ' + (c.v || 'transit')}.`, ...a });
    else if (x.k !== 'in' && m <= 60) put({ k: `st:${x.id}:${x.ms}`, i: x.k === 'out' ? 'bed' : 'ticket', hot: 1, t: `${itemTitle(x)} in ${min(m)}, at ${hm(x.ms, tz)}.`, ...a });
  }
  for (const p of M.plans.filter(p => p.date && p.date >= today && p.date <= addDays(today, 3)).sort((a, b) => a.date < b.date ? -1 : 1)) { const r = wxPlan(p); if (r && r.bad) put({ k: `wx:${p.id}:${p.date}:${r.bad}`, i: 'w-cloud', t: `${p.name}, ${p.date === today ? 'today' : p.date === addDays(today, 1) ? 'tomorrow' : labelYmd(p.date)}: ${r.bad.charAt(0).toLowerCase() + r.bad.slice(1)}.`, wxplan: p.id }); }
  const due = M.tasks.filter(t => !t.done && t.due && t.due.slice(0, 10) <= today); if (due.length) put({ k: `td:${today}`, i: 'check', t: `Due: ${due[0].name}${due.length > 1 ? ` and ${due.length - 1} more` : ''}.`, open: due[0].id });
  const cf = [...cfAll().keys()].filter(id => items.some(i => i.id === id)); // all of them in one go
  if (cf.length) { const x = items.find(i => i.id === cf[0]); put({ k: 'cf:' + cf.slice().sort().join(), i: 'alert', t: cf.length < 3 ? `Something doesn’t match for ${cfNm(x)}. Have a look?` : `${cf.length} entries don’t match up, starting with ${cfNm(x)}.`, ...(cf.length < 3 ? { open: cf[0] } : { go: 'plan' }) }); }
  return out;
}
// The AI may only reword the brief: every number in its answer must be in ours, and it has six seconds
async function brWord(b) {
  if (!b.ai || !store.get('headsAI', true) || !provReady(curProv()) || navigator.onLine === false) return b.t;
  try {
    const v = await Promise.race([textJSON(`Reword this note from a travel app as one or two short, warm, plain sentences in English (at most 160 characters). Keep every fact, name, time and number exactly; add nothing. Return only JSON: {"text": string}\n\n${b.t}`), wait(6000)]);
    const t = v && typeof v.text === 'string' ? v.text.replace(/\s+/g, ' ').trim() : '', nums = s => s.match(/\d+/g) || [];
    return t && t.length <= 220 && t.includes(b.must || '') && nums(t).every(n => nums(b.t).includes(n)) && nums(b.t).every(n => nums(t).includes(n)) ? t : b.t;
  } catch { return b.t; }
}
const brAttr = b => b.taxi ? 'data-taxi' : b.open ? `data-open="${esc(b.open)}"` : b.wxplan ? `data-wxplan="${esc(b.wxplan)}"` : `data-go="${esc(b.go || 'map')}"`;
const brQuiet = () => document.hidden || blank() || mOpen || mFor || editing() || dragging() || !!document.querySelector('dialog[open]');
async function briefTick() {
  if (BR.busy || document.hidden || blank()) return; BR.busy = true;
  try {
    const M = model(), d = brDaily(M), all = [...(d ? [d] : []), ...brNudges(M)]; BR.list = all; brDot();
    if (!store.get('heads', true) || BR.now || brQuiet()) return;
    const said = store.peek('brief', null) || {}, b = all.filter(x => !said[x.k]).sort((x, y) => (y.hot || 0) - (x.hot || 0))[0]; if (!b || Date.now() - BR.last < (b.hot ? 1e4 : 18e4)) return; // one at a time, with a pause
    const t = await brWord(b); if (brQuiet()) return; b.t = t;
    const keep = Object.fromEntries(Object.entries(store.get('brief', null) || {}).filter(([, at]) => Date.now() - at < 5 * 864e5)); keep[b.k] = Date.now(); store.set('brief', keep);
    brShow(b);
  } finally { BR.busy = false; }
}
function brShow(b) {
  BR.now = b; BR.fresh = true; brDot(); const el = $('#brief');
  el.innerHTML = `<button class="brt" ${brAttr(b)}>${ico(b.i, 's')}<span>${esc(b.t)}</span></button><button class="brx" data-brx aria-label="Dismiss">${ico('x', 'xs')}</button>`;
  el.classList.add('on'); $('#aib').classList.add('say'); clearTimeout(BR.t); BR.t = setTimeout(() => brHide(), b.hot ? 25e3 : 12e3);
}
// read = you tapped it or closed it, so the dot on the avatar goes too
function brHide(read) {
  clearTimeout(BR.t); $('#brief').classList.remove('on'); $('#aib').classList.remove('say'); if (!BR.now) return; BR.now = null; BR.last = Date.now(); if (read) BR.fresh = false; brDot();
}
function brDot() { const on = BR.fresh && BR.list.length > 0; $('#aib').classList.toggle('dot', on); }
$('#brief').addEventListener('click', () => setTimeout(() => brHide(true)));
// In the chat: what the avatar would tell you now
const briefCard = () => BR.card && BR.list.length ? `<div class="card brcard"><b>Right now</b><div class="list">${BR.list.slice(0, 3).map(b => `<button class="li" ${brAttr(b)}><span class="tone">${ico(b.i, 's')}</span><span>${esc(b.t)}</span>${ico('chev', 's')}</button>`).join('')}</div></div>` : '';
const briefSetHTML = () => `<h3 style="margin-top:8px">Heads-ups</h3><label class="li" style="grid-template-columns:minmax(0,1fr) auto"><span><b>Tell me what’s coming up</b><span>A brief each morning and evening, when to leave, flights, weather and to-dos, while the app is open</span></span><input type="checkbox" data-heads${store.get('heads', true) ? ' checked' : ''} style="width:22px;height:22px;accent-color:var(--pri)"></label>
  <label class="li" style="grid-template-columns:minmax(0,1fr) auto"><span><b>Let the AI word the brief</b><span>Sends the brief’s text to the provider above. Without one, the app writes it itself</span></span><input type="checkbox" data-headsai${store.get('headsAI', true) ? ' checked' : ''} style="width:22px;height:22px;accent-color:var(--pri)"></label>`;
