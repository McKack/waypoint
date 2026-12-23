// ============ TODAY ============
// The home tab: the day at a glance over the map. Weather where you are and where the day (and the next one) goes, what's next and
// when to leave, warnings, then the trip's stay, to-dos and tickets.
const CATK = { fl: 'plane', in: 'bed', out: 'bed', act: 'ticket', cal: 'cal' };
const tdItem = x => x.k === 'fl' ? x.f : x.k === 'in' || x.k === 'out' ? x.s : x.k === 'act' ? x.p : null;
// Where you are: your position if it's recent, else the stay you're in, else the next one
function tdHere(M) {
  if (userPos && Date.now() - (userPos.at || 0) < 2 * 36e5) return { n: 'Where you are', lat: userPos.lat, lng: userPos.lng };
  const s = M.stays.find(x => x.i <= M.now && M.now < x.o && hasLL(x)); return s ? { n: 'Where you’re staying', lat: +s.lat, lng: +s.lng } : null;
}
function tdRow(x, now) {
  const it = tdItem(x), tz = x.k === 'fl' ? x.f.F.tz : it ? itemTz(it) : trip.tz, past = isPast(x, now, ymd(now, trip.tz)), raw = it && items.find(i => i.id === it.id);
  const w = raw && raw.cat === 'plan' ? (r => r && r.rows[0].w)(wxPlan(raw)) : null;
  return `${x.k === 'out' ? '' : cfHTML(it && it.id)}${raw && !past ? wxWarn(raw) : ''}<button class="li tdr${past ? ' past' : ''}" ${it ? `data-open="${esc(it.id)}"` : 'data-go="plan"'}><span class="tone${x.k === 'act' ? ' t' : ''}">${ico(CATK[x.k] || 'cal', 's')}</span><span><b>${esc(itemTitle(x))}</b><span>${esc([x.allDay ? 'No time set' : hm(x.ms, tz), x.k === 'act' ? x.p.place : ''].filter(Boolean).join(' · '))}</span></span>${w ? wxTag(w) : raw && raw.qr ? ico('qr', 's') : ico('chev', 's')}</button>`;
}
function tdDay(M, day, title) {
  const its = M.items.filter(x => x.day === day && x.k !== 'gap'); if (!its.length) return '';
  const tl = new Map(tlegPairs({ items: its }).map(l => [l.after, l]));
  return `<h2>${esc(title)}</h2><div class="stack tds">${its.map(x => { const l = tl.get(x.id + x.k); return (l && x.ms > M.now ? tlegHTML(l) : '') + tdRow(x, M.now); }).join('')}</div>`;
}
// The weather card: here now and the hours ahead, then the next stay when it's somewhere else
function tdWeather(M) {
  const here = tdHere(M), now = M.now, day = ymd(now, trip.tz), rows = []; if (!here) return '';
  wxNeed(here); const w = wxAt(here, now, now + 36e5); if (!w) return '';
  const ss = sunAt(here, day), hs = [3, 6, 9].map(h => [now + h * 36e5, wxAt(here, now + h * 36e5, now + (h + 1) * 36e5)]).filter(h => h[1]);
  const wet = wxAt(here, now, now + 8 * 36e5), tip = wet && wet.bad.length ? cap(wet.bad.join(', ')) + ' in the coming hours' : wet && wet.mm >= .5 ? 'Some rain in the coming hours' : '';
  const ns = M.stays.find(s => s.i > now && s.i < now + 9 * 864e5 && hasLL(s) && distM(here, { lat: +s.lat, lng: +s.lng }) > 15e3);
  if (ns) { const p = { lat: +ns.lat, lng: +ns.lng }; wxNeed(p); const nw = wxAt(p, ns.i, ns.i + 6 * 36e5); if (nw) rows.push(`<div class="wxr">${ico(wxSym(nw.sym)[0], 's')}<span><b>${esc(ns.name)}</b><span>${esc('When you arrive, ' + dayLabel(ns.i, itemTz(ns)))}</span></span><span class="wxc"><b>${wxDeg(nw.c)}</b><span>feels ${wxDeg(nw.feels)}</span></span></div>`); }
  return `<article class="card tdw"><div class="tdn">${ico(wxSym(w.sym)[0])}<b>${wxDeg(w.c)}</b><span><b>${esc(wxSym(w.sym)[1])}</b><span class="small muted">${esc([here.n, 'feels like ' + wxDeg(w.feels), ss && ss > now && 'sunset ' + hm(ss, trip.tz)].filter(Boolean).join(' · '))}</span></span></div>
    ${hs.length ? `<div class="wxh">${hs.map(([t, x]) => `<span><span class="muted">${hm(t, trip.tz).slice(0, 2)}:00</span>${ico(wxSym(x.sym)[0], 's')}${wxDeg(x.c)}</span>`).join('')}</div>` : ''}
    ${tip ? `<p class="small" style="margin:6px 2px 0">${esc(tip)}.</p>` : ''}${rows.join('')}<p class="fine" style="margin:8px 2px 0">MET Norway (yr.no)</p></article>`;
}
// Plans later this week that the weather may spoil, while there's still time to move or cancel them
function tdAhead(M, shown) {
  const l = M.plans.filter(p => p.date && !shown.has(p.date)).sort((a, b) => a.date < b.date ? -1 : 1).map(p => [p, wxWarn(p)]).filter(r => r[1]).slice(0, 3);
  const cf = [...new Set([...cfAll().keys()])].map(id => items.find(i => i.id === id)).filter(x => x && !shown.has(x.date || (x.in || x.dep || '').slice(0, 10))), seen = new Set();
  const cs = cf.filter(x => { const ids = cfAll().get(x.id).map(c => c.id); if (ids.every(i => seen.has(i))) return false; ids.forEach(i => seen.add(i)); return true; }).slice(0, 3);
  const nm = x => `<div class="small muted tdc">${esc(cfNm(x))} · ${esc(cfWhen(x))}</div>`;
  return l.length || cs.length ? `<h2>Worth a look</h2>${l.map(([p, h]) => nm(p) + h).join('')}${cs.map(x => nm(x) + cfHTML(x.id)).join('')}` : '';
}
function tdNext(M) {
  const { now } = M, tz = trip.tz, today = ymd(now, tz), x = M.items.find(y => isUpcoming(y, now, today)); if (!x) return '';
  const it = tdItem(x), raw = it && items.find(i => i.id === it.id), ttz = x.k === 'fl' ? x.f.F.tz : tz;
  const when = x.allDay ? `${labelYmd(x.day)} · ${inDays(x.day, tz)}` : `${dayLabel(x.ms, ttz)}, ${hm(x.ms, ttz)} · ${until(x.ms)}`;
  const ticket = raw && (raw.qr || raw.codes && raw.codes.length), b = [];
  if (raw && hasLL(raw)) b.push(`<a class="btn" href="${esc(dirUrl({ lat: +raw.lat, lng: +raw.lng }, null, 'transit'))}" target="_blank" rel="noopener">${ico('route', 's')}Directions</a>`);
  if (ticket) b.push(`<button class="btn" data-open="${esc(raw.id)}">${ico(raw.qr ? 'qr' : 'ticket', 's')}Ticket</button>`);
  if (raw && hasAddr(raw)) b.push(`<button class="btn" data-driver="${esc(raw.id)}">${ico('car', 's')}Show driver</button>`);
  return `<article class="card tdx"><div class="next tap" ${raw ? (hasLL(raw) ? `data-mapgo="${esc(raw.id)}"` : `data-open="${esc(raw.id)}"`) : 'data-go="plan"'} tabindex="0"><div class="tone t">${ico(CATK[x.k] || 'cal')}</div><div><span class="small muted">Up next · ${esc(when)}</span><b>${esc(itemTitle(x))}</b></div></div>${b.length ? `<div class="btns">${b.join('')}</div>` : ''}</article>`;
}
// The day's sections: today, then the next day that has something in it
function tdDays(M) {
  const today = ymd(M.now, trip.tz), next = M.items.find(x => x.day > today && x.k !== 'gap'), during = M.flights.length ? M.now >= M.start && M.now <= M.end : M.stays.some(s => s.i <= M.now && M.now < s.o);
  const a = tdDay(M, today, 'Today'), nd = next && next.day, t = nd && (nd === addDays(today, 1) ? 'Tomorrow' : labelYmd(nd));
  return { days: new Set([today, nd].filter(Boolean)), html: (a || (during ? `<h2>Today</h2><div class="card row between"><span class="small">Nothing planned today.</span><button class="btn plain" data-go="discover">${ico('compass', 's')}Find something</button></div>` : '')) + (nd ? tdDay(M, nd, t) : '') };
}
