// ============ ASSISTANT: swappable providers, shared trip actions ============
// Providers (all allowed by their terms):
//  claude     – only when Waypoko runs inside Claude (uses the viewer's own Claude plan)
//  openrouter – "Sign in with OpenRouter" (OAuth PKCE, user-owned key) for their free models
//  byok       – the user's own API key: any OpenAI-compatible endpoint, or Anthropic
const PROVIDERS = {
  claude: { l: 'Claude (inside Claude)', d: 'Uses your own Claude plan while Waypoko runs inside Claude.' },
  openrouter: { l: 'OpenRouter free models', d: 'Sign in with your OpenRouter account and pick a free model. Can look things up in your trip and suggest new entries.' },
  byok: { l: 'Your own API key', d: 'Any OpenAI-compatible API (OpenAI, Gemini, Groq, Mistral, a local Ollama) or Anthropic. Usage is billed to your key.' }
};
const AI = {
  prov: store.get('ai:prov', '') === 'local' ? '' : store.get('ai:prov', ''), msgs: store.get('ai:msgs', []), busy: false, pending: [], att: [],
  or: { key: store.get('ai:or:key', ''), model: store.get('ai:or:model', ''), models: [] },
  byok: store.get('ai:byok', { kind: 'openai', base: 'https://api.openai.com/v1', key: '', model: '' })
};
let claudeSample = null;
(async () => { try { claudeSample = window.claude && await window.claude.use('sample'); } catch { claudeSample = null; } if (claudeSample && !AI.prov) AI.prov = 'claude'; })();
const provReady = p => p === 'claude' ? !!claudeSample : p === 'openrouter' ? !!(AI.or.key && AI.or.model) : p === 'byok' ? !!(AI.byok.key && AI.byok.model && (AI.byok.kind === 'anthropic' || AI.byok.base)) : false;
const curProv = () => AI.prov || (claudeSample ? 'claude' : 'openrouter');
// The on-device model was removed (too weak and too slow on phones): free its downloaded files once
if (store.get('ai:localOk', false)) { store.set('ai:localOk', false); try { caches.keys().then(ks => ks.filter(k => /transformers/i.test(k)).forEach(k => caches.delete(k))); } catch {} }
// Attached file text is kept only for the last few messages, so stored chats stay small
const saveMsgs = () => store.set('ai:msgs', AI.msgs.slice(-30).map((m, i, a) => m.files && i < a.length - 6 ? { ...m, text: m.show } : m));

// ---------- shared trip actions (tools) ----------
const ENTRY_LINE = x => {
  const n = norm(x);
  if (x.cat === 'flight') return `${x.no} ${x.from}→${x.to}, departs ${Number.isFinite(n.d) ? ymd(n.d, n.F.tz) + ' ' + hm(n.d, n.F.tz) : '?'} local${x.status === 'cancelled' ? ' (CANCELLED)' : ''}`;
  if (x.cat === 'stay') return `Stay: ${x.name}, ${Number.isFinite(n.i) ? ymd(n.i, itemTz(x)) : '?'} to ${Number.isFinite(n.o) ? ymd(n.o, itemTz(x)) : '?'}${x.addr ? ', ' + x.addr : ''}`;
  if (x.cat === 'plan') return `Booking: ${x.name}${x.date ? ', ' + x.date + (x.time ? ' ' + x.time : '') : ', no date'}${x.place ? ', ' + x.place : ''}`;
  if (x.cat === 'task') return `To-do: ${x.name}${x.due ? ', due ' + x.due : ''}${x.done ? ' (done)' : ''}`;
  if (x.cat === 'place') return `Place to visit: ${x.name}${x.area ? ', ' + x.area : ''}`;
  if (x.cat === 'expense') return `Expense: ${x.name || ''}, ${x.amount ?? '?'} ${x.cur || trip.cur}${x.date ? ', ' + x.date : ''}`;
  return `Note: ${x.name}`;
};
function findEntries({ query = '', from = '', to = '' } = {}) {
  const q = words(query);
  const list = items.filter(x => {
    if (q.size && overlap(words([x.name, x.no, x.place, x.addr, x.area, x.note, x.from, x.to].filter(Boolean).join(' ')), q) === 0) return false;
    const d = x.cat === 'plan' ? x.date : x.cat === 'task' ? x.due : x.cat === 'flight' ? String(x.dep || '').slice(0, 10) : x.cat === 'stay' ? String(x.in || '').slice(0, 10) : '';
    if (from && d && d < from) return false; if (to && d && d > to) return false; return true;
  });
  return list.slice(0, 25).map(x => `[${x.id}] ${ENTRY_LINE(x)}`);
}
function findPhrases(query) {
  const q = String(query || '').toLowerCase().split(/\W+/).filter(w => w.length > 2);
  if (!q.length) return [];
  return SPEAK.map(s => ({ s, n: q.filter(w => (s.m + ' ' + s.n + ' ' + s.toks.map(t => t.lit + ' ' + t.ro).join(' ')).toLowerCase().includes(w)).length })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 4)
    .map(({ s }) => `${s.m}: ${s.toks.map(t => t.jp).join('')} (${s.toks.map(t => t.ro).join(' ')}) — literally ${s.toks.map(t => t.lit).join(' + ')}`);
}
// Changes to existing entries also wait for the user: each becomes a card with a confirm button
const EDITABLE = { name: 'Name', date: 'Date', time: 'Time', place: 'Place', addr: 'Address', area: 'Area', due: 'Due', note: 'Note' };
function proposeAct(act, id, extra = {}) {
  const x = items.find(i => i.id === id); if (!x) return `No entry with id ${id}. Use find_entries to get ids.`;
  AI.pending.push({ act, ref: id, ...extra });
  return `Suggested. The user must tap the button to ${act === 'map' ? 'see it on the map' : 'apply it'}.`;
}
const CODES = { type: 'array', description: 'Booking references, ticket or confirmation numbers, copied exactly', items: { type: 'object', properties: { label: { type: 'string' }, code: { type: 'string' } }, required: ['code'] } };
const codesIn = c => { const l = (Array.isArray(c) ? c : []).filter(x => x && x.code).map(x => ({ l: String(x.label || ''), c: String(x.code) })); return l.length ? l : ''; };
function propose(it) { const p = { id: uid(), ...it }; Object.keys(p).forEach(k => (p[k] === '' || p[k] == null) && delete p[k]); AI.pending.push(p); return `Suggested ${CATS[it.cat].one} “${it.name || it.no}”. The user must tap Add to save it.`; }
const TOOLS = [
  { name: 'find_entries', description: 'Search the trip’s flights, stays, bookings, places, to-dos and notes. Returns one line per entry with dates and local times.', schema: { type: 'object', properties: { query: { type: 'string', description: 'Words to match; empty for everything' }, from: { type: 'string', description: 'Earliest date YYYY-MM-DD (optional)' }, to: { type: 'string', description: 'Latest date YYYY-MM-DD (optional)' } } }, run: a => findEntries(a) },
  { name: 'find_phrases', description: 'Look up Japanese words and phrases in the phrasebook, with romaji and literal word-by-word meaning.', schema: { type: 'object', properties: { query: { type: 'string', description: 'English words, e.g. "pharmacy painkiller"' } }, required: ['query'] }, run: a => findPhrases(a.query) },
  { name: 'convert_currency', description: `Convert between ${trip.cur} and ${trip.home} at the user’s saved rate.`, schema: { type: 'object', properties: { amount: { type: 'number' }, from: { type: 'string', enum: [trip.cur, trip.home] } }, required: ['amount', 'from'] }, run: a => { const r = rate(); return a.from === trip.home ? `${a.amount} ${trip.home} ≈ ${Math.round(a.amount / r)} ${trip.cur}` : `${a.amount} ${trip.cur} ≈ ${Math.round(a.amount * r)} ${trip.home}`; } },
  { name: 'propose_todo', description: 'Suggest a to-do. Nothing is saved until the user taps Add.', schema: { type: 'object', properties: { name: { type: 'string' }, due: { type: 'string', description: 'YYYY-MM-DD, optional' }, note: { type: 'string' } }, required: ['name'] }, run: a => propose({ cat: 'task', name: a.name, due: a.due, note: a.note }) },
  { name: 'propose_booking', description: 'Suggest a ticket, booking, tour, train or activity entry. Nothing is saved until the user taps Add.', schema: { type: 'object', properties: { name: { type: 'string' }, date: { type: 'string', description: 'YYYY-MM-DD' }, time: { type: 'string', description: 'HH:MM local' }, place: { type: 'string' }, price: { type: 'number', description: `In ${trip.cur}` }, codes: CODES, note: { type: 'string' } }, required: ['name'] }, run: a => propose({ cat: 'plan', name: a.name, date: a.date, time: a.time, place: a.place, price: +a.price || '', codes: codesIn(a.codes), note: a.note }) },
  { name: 'propose_stay', description: 'Suggest a hotel or other stay. Nothing is saved until the user taps Add.', schema: { type: 'object', properties: { name: { type: 'string' }, address: { type: 'string' }, checkin: { type: 'string', description: 'YYYY-MM-DD or YYYY-MM-DDTHH:MM local' }, checkout: { type: 'string', description: 'YYYY-MM-DD or YYYY-MM-DDTHH:MM local' }, codes: CODES, note: { type: 'string' } }, required: ['name'] },
    run: a => { const dt = (v, h) => /^\d{4}-\d\d-\d\d/.test(v || '') ? wallToIso(String(v).length > 10 ? String(v).slice(0, 16) : v + 'T' + h, trip.tz) : ''; return propose({ cat: 'stay', name: a.name, addr: a.address, in: dt(a.checkin, '15:00'), out: dt(a.checkout, '11:00'), datesOnly: !/T/.test(a.checkin || '') || undefined, codes: codesIn(a.codes), note: a.note }); } },
  { name: 'propose_flight', description: 'Suggest a flight. Nothing is saved until the user taps Add.', schema: { type: 'object', properties: { no: { type: 'string', description: 'Flight number, e.g. AB 123' }, from: { type: 'string', description: 'IATA code' }, to: { type: 'string', description: 'IATA code' }, dep: { type: 'string', description: 'YYYY-MM-DDTHH:MM local at departure airport' }, arr: { type: 'string', description: 'YYYY-MM-DDTHH:MM local at arrival airport' }, codes: CODES, note: { type: 'string' } }, required: ['no', 'from', 'to'] },
    run: a => { const f = String(a.from || '').toUpperCase(), t = String(a.to || '').toUpperCase(), dt = (v, ap) => /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v || '') ? wallToIso(String(v).slice(0, 16), AP(ap).tz) : ''; return propose({ cat: 'flight', no: String(a.no || '').toUpperCase(), from: f, to: t, dep: dt(a.dep, f), arr: dt(a.arr, t), codes: codesIn(a.codes), note: a.note }); } },
  { name: 'propose_edit', description: 'Suggest changes to an existing entry (get its id from find_entries). Only include fields that change. Nothing changes until the user taps Apply.', schema: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, date: { type: 'string', description: 'YYYY-MM-DD (bookings)' }, time: { type: 'string', description: 'HH:MM local (bookings)' }, place: { type: 'string', description: 'Where (bookings)' }, addr: { type: 'string', description: 'Address (stays, places)' }, area: { type: 'string' }, due: { type: 'string', description: 'YYYY-MM-DD (to-dos)' }, note: { type: 'string' } }, required: ['id'] },
    run: a => { const ch = {}; for (const k of Object.keys(EDITABLE)) if (a[k] != null && a[k] !== '') ch[k] = String(a[k]); return Object.keys(ch).length ? proposeAct('edit', a.id, { ch }) : 'Nothing to change.'; } },
  { name: 'mark_done', description: 'Suggest ticking off a to-do (or un-ticking it with done=false). Get its id from find_entries. Nothing changes until the user taps the button.', schema: { type: 'object', properties: { id: { type: 'string' }, done: { type: 'boolean' } }, required: ['id'] }, run: a => { const x = items.find(i => i.id === a.id); return x && x.cat !== 'task' ? 'Only to-dos can be marked done.' : proposeAct('done', a.id, { done: a.done !== false }); } },
  { name: 'show_on_map', description: 'Offer a button that shows an entry on the map (stays, bookings and places with a location).', schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, run: a => { const x = items.find(i => i.id === a.id); return x && !hasLL(x) ? 'That entry isn’t on the map yet; use set_location with its address.' : proposeAct('map', a.id); } },
  { name: 'set_location', description: 'Suggest putting an entry on the map at an address (or moving it there). Nothing changes until the user taps Apply.', schema: { type: 'object', properties: { id: { type: 'string' }, address: { type: 'string', description: 'Full address or place name with city' } }, required: ['id', 'address'] }, run: a => { const x = items.find(i => i.id === a.id); return x && !['stay', 'plan', 'place'].includes(x.cat) ? 'Only stays, bookings and places go on the map.' : proposeAct('loc', a.id, { addr: String(a.address || '') }); } },
  { name: 'propose_place', description: 'Suggest a place to visit. Nothing is saved until the user taps Add.', schema: { type: 'object', properties: { name: { type: 'string' }, area: { type: 'string' }, why: { type: 'string' } }, required: ['name'] }, run: a => propose({ cat: 'place', name: a.name, area: a.area, why: a.why }) }
];
function runTool(name, args) { const t = TOOLS.find(x => x.name === name); if (!t) return 'Unknown tool'; try { const r = t.run(args || {}); return typeof r === 'string' ? r : JSON.stringify(r); } catch (e) { return 'Tool failed: ' + (e.message || e); } }

function snapshot(short) {
  const M = model(), now = Date.now(), today = ymd(now, trip.tz);
  const up = M.items.filter(x => x.k !== 'gap' && x.k !== 'out' && (x.allDay ? x.day >= today : x.ms > now)).slice(0, short ? 4 : 8).map(x => x.k === 'fl' ? ENTRY_LINE(x.f) : x.k === 'in' ? ENTRY_LINE(x.s) : x.k === 'act' ? ENTRY_LINE(x.p) : `Calendar: ${x.e.title}, ${x.day}`);
  const stay = M.stays.find(s => s.i <= now && now < s.o);
  const todos = M.tasks.filter(t => !t.done).slice(0, 5).map(t => t.name + (t.due ? ' (due ' + t.due + ')' : ''));
  return [`Now: ${dayLabel(now, trip.tz)} ${hm(now, trip.tz)} in ${trip.place} (${trip.tz}).`, stay ? `Staying at: ${stay.name}${stay.addr ? ', ' + stay.addr : ''}${stay.near ? ' (' + stay.near + ')' : ''}.` : '', up.length ? 'Coming up:\n- ' + up.join('\n- ') : '', todos.length ? 'Open to-dos: ' + todos.join('; ') : '', `Money: ${trip.cur} local, ${trip.home} at home, 1 ${trip.cur} = ${rate()} ${trip.home}.`].filter(Boolean).join('\n');
}
function systemPrompt(withTools) {
  return `You are the Travel Agent inside Waypoko, a trip app used by ${names().join(' and ') || 'the travellers'} on a trip to ${trip.name}. Be brief, warm and practical; short paragraphs or a few bullets. Reply in the user’s language.
${withTools ? 'Use find_entries to check the itinerary before answering questions about it, and never invent bookings, times, codes or addresses. To add anything, use a propose_ tool (booking, stay, flight, place, todo). To change an entry use propose_edit, mark_done or set_location with the [id] from find_entries; to point at one use show_on_map. These only suggest: the user approves each one.' : 'Only state trip facts that appear below. If something isn’t listed, say you don’t see it.'}
Files the user attaches arrive in their message as [Attached file: name] and the file's text (often read from a photo, so it may contain misread characters). When they hold flights, stays, bookings or plans, first check find_entries, then propose each one that's missing (propose_booking and the like) with its exact dates, times, places and booking codes, and propose_edit for entries whose details differ. Never make up what the file doesn't say.
You can't open Google Drive or other apps yourself; the user can attach files with the paperclip (the file picker reaches Drive).
When teaching ${trip.lang && trip.lang.startsWith('ja') ? 'Japanese' : 'the local language'}, give the phrase, its romaji and the meaning.

Trip snapshot:
${snapshot(!withTools)}`;
}

// ---------- no model: answers from the trip itself ----------
// Used when every model fails or none is set up. Same tools as the agent, picked by simple rules.
async function localAnswer(text) {
  const t = String(text || '').split('\n\n[Attached file:')[0].trim(), lo = t.toLowerCase(), now = Date.now(), today = ymd(now, trip.tz);
  const strip = l => l.replace(/^\[[^\]]+\]\s*/, '');
  if (/\[Attached file:/.test(text)) return 'I can’t read files without a model. Try again in a minute, or copy the text into + → Paste text, which reads codes, dates and addresses on the phone.';
  const intent = SENSE.st === 'ready' ? await senseIntent(t).catch(() => null) : null;
  const num = t.replace(/(\d)[ ,.](?=\d{3}\b)/g, '$1').match(/(\d+(?:\.\d+)?)\s*(k\b)?/i);
  const cur = String(trip.cur || '').toLowerCase(), home = String(trip.home || '').toLowerCase();
  const money = num && (new RegExp(`\\b(${cur}|${home}|yen|¥|円|kr|nok|sek|dkk|eur|€|usd|\\$|how much|convert|worth|cost)`, 'i').test(lo) || /[¥€$円]/.test(t));
  if (money || (intent === 'money' && num)) {
    const amt = +num[1] * (num[2] ? 1000 : 1), near = (lo.slice(0, num.index).slice(-3) + ' ' + lo.slice(num.index + num[0].length).trim().split(/\s+/)[0]);
    const fromHome = new RegExp(`(${home}|kr|nok|sek|dkk)`).test(near) || (!new RegExp(`(${cur}|yen|¥|円)`).test(near) && new RegExp(`^(${home}|kr)`).test(lo.trim()));
    return runTool('convert_currency', { amount: amt, from: fromHome ? trip.home : trip.cur }) + ' (today’s saved rate).';
  }
  if (intent === 'phrase' || /how (do|to|would) (i |you )?say|in (japanese|nihongo)|translate|phrase for|what('| i)s .* in japanese|hvordan sier|på japansk|oversett/.test(lo)) {
    const q = lo.replace(/how (do|to|would) (i |you )?say|in (japanese|nihongo)|translate|phrase for|what('| i)s|please|hvordan sier (jeg|man|du)|på japansk|oversett|\?/g, ' ').replace(/\s+/g, ' ').trim();
    const sem = q ? await senseSpeak(q).catch(() => null) : null;
    if (sem && sem.length) return 'From the phrasebook:\n- ' + sem.map(({ s0: p, pct }) => `${p.m}: ${p.toks.map(x => x.jp).join('')} (${p.toks.map(x => x.ro).join(' ')}) · ${pct}% match`).join('\n- ');
    const r = findPhrases(q); return r.length ? 'From the phrasebook:\n- ' + r.join('\n- ') : 'That isn’t in the phrasebook. Try other words, or look in Local → Speak.';
  }
  let from = '', to = '';
  const nbTomorrow = /\bi morgen\b/.test(lo), nbToday = /\bi (dag|kveld)\b/.test(lo);
  if (nbToday || (!nbTomorrow && (intent === 'today' || /\btoday|tonight\b/.test(lo)))) from = to = today;
  else if (nbTomorrow || intent === 'tomorrow' || /\btomorrow\b/.test(lo)) from = to = ymd(now + 864e5, trip.tz);
  const kind = /\bflight|fly|plane|airport\b/.test(lo) ? 'flight' : /\bhotel|stay|staying|sleep|check.?in|check.?out\b/.test(lo) ? 'stay' : /\bto.?do|task\b/.test(lo) ? 'task' : ['flight', 'stay', 'task'].includes(intent) ? intent : '';
  const q = [...words(t)].filter(w => !/^(when|where|what|which|today|tonight|tomorrow|flight|flights|hotel|stay|staying|next|time|there|have|does|our|trip)$/.test(w)).join(' ');
  let hits = findEntries({ query: q, from, to }); if (from && !hits.length) hits = findEntries({ from, to }); // "what's on today": the date is enough
  if (kind) {
    const when = x => String(x.cat === 'flight' ? x.dep : x.cat === 'stay' ? x.out : x.due || '').slice(0, 10), all = items.filter(x => x.cat === kind && x.status !== 'cancelled');
    const ahead = all.filter(x => !when(x) || when(x) >= today);
    hits = (ahead.length ? ahead : all).sort((a, b) => when(a).localeCompare(when(b))).map(x => `[${x.id}] ${ENTRY_LINE(x)}`).filter(l => !q || hits.includes(l) || !hits.length);
  }
  if (from) { hits = hits.filter(l => l.includes(from)); if (!hits.length) return `Nothing in the trip for ${from === today ? 'today' : 'tomorrow'} (${from}).`; }
  if (!kind && !from && SENSE.st === 'ready') { // by meaning, with how sure it is: the trip's entries or the phrasebook, whichever fits better
    const [en, ph] = await Promise.all([senseEntries(t).catch(() => null), senseSpeak(t).catch(() => null)]);
    if (ph && ph.length && (!en || !en.length || ph[0].s > en[0].s + .01)) return 'From the phrasebook:\n- ' + ph.map(({ s0: p, pct }) => `${p.m}: ${p.toks.map(x => x.jp).join('')} (${p.toks.map(x => x.ro).join(' ')}) · ${pct}% match`).join('\n- ');
    if (en && en.length) return 'Closest in your trip:\n- ' + en.map(({ x, pct }) => `${ENTRY_LINE(x)} · ${pct}% match`).join('\n- ');
  }
  if (hits.length && (q || from || kind)) return (hits.length > 6 ? `${hits.length} entries match. The first 6:` : 'From your trip:') + '\n- ' + hits.slice(0, 6).map(strip).join('\n- ');
  return 'Here’s where things stand:\n' + snapshot(true);
}

// ---------- providers ----------
async function* sseLines(res) {
  const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '';
  for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line.startsWith('data:')) yield line.slice(5).trim(); } }
}
// Free models are often busy (429) or drop the connection. A request that fails before any text arrives is tried again,
// a moment later, on the next model in `alt` (OpenRouter's free models); OpenRouter also gets the list in `models`,
// so it can switch on its side. The model that answered is remembered and asked first next time (store ai:or:ok).
const RETRY = new Set([408, 425, 429, 500, 502, 503, 504, 520, 522, 524]);
async function openaiChat({ base, key, model, headers = {}, alt = [] }, history, onText) {
  const tools = TOOLS.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } }));
  const msgs = [{ role: 'system', content: systemPrompt(true) }, ...history.map(m => ({ role: m.role, content: m.text }))];
  let text = '';
  for (let round = 0; round < 4; round++) {
    const order = [model, ...alt.filter(m => m && m !== model)];
    let calls = [], part = '', last = null;
    for (let a = 0; a < Math.min(4, order.length + 1); a++) {
      const m = order[a % order.length]; calls = []; part = '';
      if (a) { onText((text ? text + '\n' : '') + (order.length > 1 ? 'Busy. Trying another free model…' : 'Busy. Trying again…')); await new Promise(z => setTimeout(z, 700 * a)); }
      try {
        const res = await fetch(base.replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, ...headers },
          body: JSON.stringify({ model: m, ...(alt.length ? { models: order.slice(a % order.length, a % order.length + 3) } : {}), messages: msgs, tools, stream: true }) });
        if (!res.ok) { last = new Error(httpMsg(res.status, await res.text().catch(() => ''))); if (RETRY.has(res.status)) continue; throw last; }
        for await (const d of sseLines(res)) {
          if (d === '[DONE]') break; let j; try { j = JSON.parse(d); } catch { continue; }
          if (j.error && !part && !calls.length) throw Object.assign(new Error(httpMsg(+j.error.code || 502, j.error.message || '')), { retry: true });
          const dl = j.choices && j.choices[0] && j.choices[0].delta; if (!dl) continue;
          if (dl.content) { part += dl.content; onText(text + part); }
          (dl.tool_calls || []).forEach(tc => { const c = calls[tc.index ?? 0] ||= { id: tc.id, name: '', args: '' }; if (tc.id) c.id = tc.id; if (tc.function?.name) c.name += tc.function.name; if (tc.function?.arguments) c.args += tc.function.arguments; });
        }
        if (alt.length) store.set('ai:or:ok', m);
        last = null; break;
      } catch (e) {
        if (part || calls.length) throw e.name === 'TypeError' ? new Error('The connection dropped. Try again.') : e; // text already shown: don't repeat it
        last = e.name === 'TypeError' ? new Error('Couldn’t reach the model. Check the connection.') : e;
        if (!(e.name === 'TypeError' || e.retry)) throw last;
      }
    }
    if (last) throw last;
    text += part;
    if (!calls.length) return text;
    msgs.push({ role: 'assistant', content: part || null, tool_calls: calls.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args || '{}' } })) });
    for (const c of calls) { let a = {}; try { a = JSON.parse(c.args || '{}'); } catch {} msgs.push({ role: 'tool', tool_call_id: c.id, content: runTool(c.name, a) }); }
    onText(text + (text ? '\n' : '') + '…');
  }
  return text;
}
async function anthropicChat({ key, model }, history, onText) {
  const tools = TOOLS.map(t => ({ name: t.name, description: t.description, input_schema: t.schema }));
  const msgs = history.map(m => ({ role: m.role, content: m.text })); let text = '';
  for (let round = 0; round < 4; round++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model, max_tokens: 1024, system: systemPrompt(true), messages: msgs, tools }) });
    if (!res.ok) throw new Error(httpMsg(res.status, await res.text().catch(() => '')));
    const j = await res.json(); const uses = (j.content || []).filter(b => b.type === 'tool_use');
    text += (j.content || []).filter(b => b.type === 'text').map(b => b.text).join(''); onText(text);
    if (!uses.length) return text;
    msgs.push({ role: 'assistant', content: j.content });
    msgs.push({ role: 'user', content: uses.map(u => ({ type: 'tool_result', tool_use_id: u.id, content: runTool(u.name, u.input) })) });
  }
  return text;
}
async function claudeChat(history, onText) {
  const tools = TOOLS.map(t => ({ name: t.name, description: t.description, inputSchema: t.schema, execute: a => runTool(t.name, a) }));
  const input = [{ role: 'user', content: systemPrompt(true) + '\n\n(Conversation follows.)' }, { role: 'assistant', content: 'Understood.' }, ...history.map(m => ({ role: m.role, content: m.text }))];
  const r = await claudeSample(input, { tools, onText: ({ text }) => onText(text), cache: false, modelTier: 'default' });
  return r.text;
}
const httpMsg = (s, body) => s === 401 || s === 403 ? 'The key was refused. Check it in Settings → Travel Agent.' : s === 429 ? 'All the free models tried are busy right now. Try again in a minute.' : s === 402 ? 'The provider says this needs credits on your account.' : `The provider answered with an error (${s}). ${String(body).slice(0, 140)}`;

// ---------- OpenRouter sign-in (OAuth PKCE, no secret) ----------
const b64url = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function orSignIn() {
  if (framed) return toast('Sign in from the installed Waypoko app');
  const v = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const ch = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))));
  store.set('ai:or:v', v);
  // The app's pages aren't a real web address, so OpenRouter returns to or.html on the website, which hands the code to the app
  const cb = NATIVE ? OR_RELAY : location.origin + location.pathname;
  location.href = `https://openrouter.ai/auth?callback_url=${encodeURIComponent(cb)}&code_challenge=${ch}&code_challenge_method=S256`;
}
const OR_RELAY = 'https://mckack.github.io/waypoint/or.html';
async function orFinish(fromApp) {
  let code = fromApp || ''; if (!code) try { code = new URLSearchParams(location.search).get('code') || ''; } catch {}
  const v = store.get('ai:or:v', ''); if (!code || !v) return;
  if (!fromApp) try { history.replaceState(null, '', location.pathname + location.hash); } catch {}
  try {
    const r = await fetch('https://openrouter.ai/api/v1/auth/keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, code_verifier: v, code_challenge_method: 'S256' }) });
    const j = await r.json(); if (!j.key) throw new Error();
    AI.or.key = j.key; store.set('ai:or:key', j.key); store.set('ai:or:v', ''); AI.prov = 'openrouter'; store.set('ai:prov', 'openrouter'); toast('Signed in to OpenRouter'); orModels();
  } catch { toast('OpenRouter sign-in didn’t finish. Try again from Settings.'); }
}
async function orModels() {
  try {
    const j = await (await fetch('https://openrouter.ai/api/v1/models')).json();
    AI.or.models = (j.data || []).filter(m => m.pricing && +m.pricing.prompt === 0 && +m.pricing.completion === 0 && (m.supported_parameters || []).includes('tools')).map(m => ({ id: m.id, name: m.name })).slice(0, 40);
    if (!AI.or.model && AI.or.models[0]) { AI.or.model = AI.or.models[0].id; store.set('ai:or:model', AI.or.model); }
    render(true);
  } catch { /* offline: keep saved model */ }
}
// ---------- reading photos (tickets, receipts) with a model that sees images ----------
// Inside Claude: the viewer's Claude. OpenRouter: free models that take images (tried in turn, the one that worked first).
// Own key: the chosen model, which must see images. Returns the parsed JSON object, or {err}.
const blobB64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(b); });
const jsonIn = t => { const m = /\{[\s\S]*\}/.exec(String(t || '')); if (!m) throw new Error('no json'); return JSON.parse(m[0]); };
async function orVisionModels() {
  const c = store.get('ai:or:vis', null); if (c && Date.now() - c.at < 864e5) return c.ids;
  const j = await (await fetch('https://openrouter.ai/api/v1/models')).json();
  const ids = (j.data || []).filter(m => m.pricing && +m.pricing.prompt === 0 && +m.pricing.completion === 0 && /:free$/.test(m.id)
    && (m.architecture?.input_modalities || []).includes('image') && (m.architecture?.output_modalities || ['text']).includes('text'))
    .sort((a, b) => /gemma/.test(b.id) - /gemma/.test(a.id)).map(m => m.id);
  store.set('ai:or:vis', { at: Date.now(), ids }); return ids;
}
async function visionJSON(prompt, blob) {
  if (claudeSample) {
    try { return claudeSample.json ? await claudeSample.json(prompt, { images: [blob], modelTier: 'default' }) : jsonIn((await claudeSample(prompt, { images: [blob] })).text); }
    catch (e) { return { err: e && e.code === 'not_granted' ? 'Photo reading needs your permission in Claude.' : 'Couldn’t read the photo this time.' }; }
  }
  const url = await blobB64(blob);
  const ask = async (base, key, model, headers = {}) => {
    const r = await fetch(base + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, ...headers },
      body: JSON.stringify({ model, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url } }] }], temperature: 0 }) });
    if (!r.ok) throw new Error(httpMsg(r.status, await r.text().catch(() => '')));
    const j = await r.json(); return jsonIn(j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content);
  };
  const p = curProv();
  if (p === 'byok' && provReady('byok')) {
    try {
      if (AI.byok.kind !== 'anthropic') return await ask(AI.byok.base.replace(/\/$/, ''), AI.byok.key, AI.byok.model);
      const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': AI.byok.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: AI.byok.model, max_tokens: 1024, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: blob.type || 'image/jpeg', data: url.split(',')[1] } }, { type: 'text', text: prompt }] }] }) });
      if (!r.ok) throw new Error(httpMsg(r.status, await r.text().catch(() => '')));
      return jsonIn(((await r.json()).content || []).filter(b => b.type === 'text').map(b => b.text).join(''));
    } catch (e) { return { err: e && e.message && e.message.length > 12 ? e.message : 'Your model couldn’t read the photo. It may not take images.' }; }
  }
  if (!AI.or.key) return { err: 'To read photos, sign in to OpenRouter in Settings → Travel Agent (free).' };
  let ids = []; try { ids = await orVisionModels(); } catch {}
  const pref = store.get('ai:or:visok', ''); if (pref && ids.includes(pref)) ids = [pref, ...ids.filter(i => i !== pref)];
  let last = '';
  for (const m of ids.slice(0, 3)) {
    try { const v = await ask('https://openrouter.ai/api/v1', AI.or.key, m, { 'X-Title': 'Waypoko' }); store.set('ai:or:visok', m); return v; }
    catch (e) { last = e && e.message || ''; }
  }
  return { err: ids.length ? (/rate-limiting/.test(last) ? 'The free photo models are busy. Try again in a minute.' : 'Couldn’t read the photo this time.') : 'No free model that reads photos is available right now.' };
}
// ---------- reading documents as text (far more reliable than free photo models) ----------
// One plain completion with the chat provider; OpenRouter tries its free models in turn like the chat does.
async function textJSON(prompt) {
  if (claudeSample) {
    try { return claudeSample.json ? await claudeSample.json(prompt, { modelTier: 'default' }) : jsonIn((await claudeSample(prompt)).text); }
    catch { return { err: 'Couldn’t read it this time.' }; }
  }
  const ask = async (base, key, model, extra = {}, headers = {}) => {
    const r = await fetch(base + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, ...headers },
      body: JSON.stringify({ model, ...extra, messages: [{ role: 'user', content: prompt }], temperature: 0 }) });
    if (!r.ok) throw Object.assign(new Error(httpMsg(r.status, await r.text().catch(() => ''))), { status: r.status });
    const j = await r.json(); if (j.error) throw Object.assign(new Error(j.error.message || 'error'), { status: 502 });
    return jsonIn(j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content);
  };
  const p = curProv();
  try {
    if (p === 'byok' && provReady('byok')) {
      if (AI.byok.kind !== 'anthropic') return await ask(AI.byok.base.replace(/\/$/, ''), AI.byok.key, AI.byok.model);
      const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': AI.byok.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: AI.byok.model, max_tokens: 2048, messages: [{ role: 'user', content: prompt }] }) });
      if (!r.ok) throw new Error(httpMsg(r.status, await r.text().catch(() => '')));
      return jsonIn(((await r.json()).content || []).filter(b => b.type === 'text').map(b => b.text).join(''));
    }
  } catch (e) { return { err: e && e.message || 'Couldn’t read it this time.' }; }
  if (!AI.or.key) return { err: 'To read documents, sign in to OpenRouter in Settings → Travel Agent (free).' };
  if (!AI.or.models.length) await orModels();
  const ok = store.get('ai:or:txtok', '') || store.get('ai:or:ok', '');
  const order = [ok, AI.or.model, ...AI.or.models.map(m => m.id)].filter((m, i, a) => m && a.indexOf(m) === i).slice(0, 6);
  let last = null;
  for (let a = 0; a < Math.min(4, order.length); a++) {
    if (a) await new Promise(z => setTimeout(z, 600 * a));
    try { const v = await ask('https://openrouter.ai/api/v1', AI.or.key, order[a], { models: order.slice(a, a + 3) }, { 'X-Title': 'Waypoko' }); store.set('ai:or:txtok', order[a]); return v; }
    catch (e) { last = e; if (e.status && !RETRY.has(e.status) && e.status !== 404 && e.status !== 400) break; }
  }
  return { err: last && /busy|rate/.test(last.message) ? 'The free models are busy. Try again in a minute.' : 'Couldn’t read it this time.' };
}
// A document for `prompt`: its text when there is some (PDF text, or read on the phone), else the picture itself
async function readDoc(prompt, blob, text) {
  text = String(text || '').trim();
  if (text.replace(/\s/g, '').length >= 20) {
    const v = await textJSON(`${prompt}\n\nThe document's text (read automatically, so expect odd line breaks and the odd misread character):\n"""\n${text.slice(0, 14000)}\n"""`);
    if (v && typeof v === 'object' && !v.err) return v;
    if (!blob) return v;
  }
  return blob ? visionJSON(prompt, blob) : { err: 'Nothing readable found.' };
}
orFinish();
nOnAppUrl(u => { const m = /^io\.github\.mckack\.waypoint:\/\/openrouter\b.*[?&]code=([^&#]+)/.exec(u || ''); if (m) orFinish(decodeURIComponent(m[1])); });

// ---------- chat UI ----------
function md(t) { return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^[-•] (.*)$/gm, '<span class="li2">• $1</span>').replace(/\n/g, '<br>'); }
function aiLogHTML() {
  const p = curProv(), ready = provReady(p);
  const intro = !AI.msgs.length ? `<div class="aiintro">${mascot('big')}<b>Your Travel Agent</b><span class="small">Ask about the trip, or attach tickets and booking PDFs to add them.</span><span class="small muted">${esc(PROVIDERS[p].l)} · ${esc(PROVIDERS[p].d)}</span>
    ${!ready ? `<button class="btn" data-go="settings" data-aiset>${ico('gear', 's')}Set up the Travel Agent</button>` : ''}
    ${briefCard()}<div class="chips" style="justify-content:center;flex-wrap:wrap">${['What’s next today?', 'How do I say “I’m allergic to buckwheat”?', 'What do I need for the airport on Jan 15?', 'Add a to-do to buy Ghibli tickets'].map(s => `<button data-aiq="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>` : '';
  return intro + AI.msgs.map((m, i) => `<div class="bub ${m.role}">${m.role === 'assistant' ? md(m.text) : esc(m.show ?? m.text)}${m.files && m.files.length ? `<div class="files">${m.files.map(n => `<span>${ico('clip', 'xs')} ${esc(n)}</span>`).join('')}</div>` : ''}</div>`).join('') +
    AI.pending.map((x, i) => x.act ? actCardHTML(x, i) : `<div class="propose card"><span class="chip pri">${ico(CATS[x.cat].icon, 'xs')}New ${esc(CATS[x.cat].one)}</span><b>${esc(x.name || (x.no + ' ' + x.from + '→' + x.to))}</b><span class="small muted">${esc([x.date || x.due, x.time, x.in && isoToWall(x.in, trip.tz).replace('T', ' ') + (x.out ? ' → ' + isoToWall(x.out, trip.tz).slice(0, 10) : ''), x.dep && isoToWall(x.dep, AP(x.from).tz).replace('T', ' '), x.place || x.area || x.addr, x.codes && x.codes.map(c => c.c).join(', ')].filter(Boolean).join(' · '))}</span><div class="btns" style="margin-top:6px"><button class="btn fill" data-aiadd="${i}">${ico('plus', 's')}Add</button><button class="btn" data-aiskip="${i}">Discard</button></div></div>`).join('') +
    (AI.msgs.length ? briefCard() : '');
}
function actCardHTML(a, i) {
  const x = items.find(e => e.id === a.ref); if (!x) return '';
  const nm = esc(x.no || x.name || 'Entry'), skip = `<button class="btn" data-aiskip="${i}">Discard</button>`;
  if (a.act === 'map') return `<div class="propose card"><span class="chip pri">${ico('map', 'xs')}On the map</span><b>${nm}</b><div class="btns" style="margin-top:6px"><button class="btn fill" data-aiadd="${i}">${ico('map', 's')}Show on map</button></div></div>`;
  const what = a.act === 'done' ? (a.done ? 'Mark as done' : 'Mark as not done') : a.act === 'loc' ? 'Put on the map' : 'Change';
  const rows = a.act === 'edit' ? Object.entries(a.ch).map(([k, v]) => `<span class="small"><span class="muted">${esc(EDITABLE[k])}:</span> ${x[k] ? `<s class="muted">${esc(x[k])}</s> → ` : ''}<b>${esc(v)}</b></span>`).join('')
    : a.act === 'loc' ? `<span class="small muted">${esc(a.addr)}</span>` : '';
  return `<div class="propose card"><span class="chip pri">${ico(a.act === 'done' ? 'check' : a.act === 'loc' ? 'pin' : 'edit', 'xs')}${what}</span><b>${nm}</b>${rows}<div class="btns" style="margin-top:6px"><button class="btn fill" data-aiadd="${i}">${ico('check', 's')}Apply</button>${skip}</div></div>`;
}
// Apply a confirmed card: a new entry, or a change to an existing one
async function aiApply(i) {
  const a = AI.pending.splice(i, 1)[0]; if (!a) return aiRefresh();
  if (!a.act) { await saveItem(a, true); toast(`Added ${CATS[a.cat].one}`); return aiRefresh(); }
  const x = clone(items.find(e => e.id === a.ref)); if (!x) return aiRefresh();
  if (a.act === 'map') { $('#ai').close(); document.documentElement.classList.remove('lock'); return mapGo(x.id); }
  if (a.act === 'done') { x.done = a.done; await saveItem(x, true); toast(a.done ? 'Marked as done' : 'Marked as not done'); }
  if (a.act === 'edit') { Object.assign(x, a.ch); await saveItem(x, true); toast('Changed'); }
  if (a.act === 'loc') {
    x[x.cat === 'plan' ? 'place' : 'addr'] = a.addr; delete x.addrLocal; delete x.lat; delete x.lng; delete x.geo;
    await saveItem(x, true); autoRan = false; toast('Finding it on the map…'); autoLocate();
  }
  aiRefresh();
}
function aiRefresh(progressOnly) {
  const log = $('#ai-log'); if (!log || !$('#ai').open) { if (view === 'settings' && !progressOnly) safeRender(); return; }
  log.innerHTML = aiLogHTML(); log.scrollTop = AI.msgs.length ? log.scrollHeight : 0;
  $('#ai-prov').textContent = PROVIDERS[curProv()].l;
}
function openAI() { brHide(true); BR.fresh = false; BR.card = true; brDot(); if (AI.or.key && !AI.or.models.length) orModels(); const d = $('#ai'); if (!d.open) { d.showModal(); document.documentElement.classList.add('lock'); } aiRefresh(); setTimeout(() => $('#ai-in')?.focus({ preventScroll: true }), 250); }
// ---------- attachments: files become text in the message (PDF text, text files, or text read on the phone) ----------
function aiAttRender() {
  const el = $('#ai-att'); if (!el) return;
  el.innerHTML = AI.att.map((a, i) => `<span class="attc${a.err ? ' err' : ''}">${a.busy ? '<span class="spin"></span>' : ico(a.err ? 'alert' : 'clip', 'xs')}<span>${esc(a.err ? a.name + ': ' + a.err : a.name)}</span><button type="button" data-aiattx="${i}" aria-label="Remove ${esc(a.name)}">${ico('x', 'xs')}</button></span>`).join('');
}
async function aiAttach(files) {
  for (const f of files.slice(0, 3)) {
    const a = { name: f.name || 'File', busy: true, text: '' }; AI.att.push(a); aiAttRender();
    let t = await docText(f);
    if (!t && /^image\/|pdf/.test(f.type || '') || !t && isPdf(f)) {
      // No text on the phone (browser, or the reader isn't ready): ask a model that sees pictures to copy it out
      try { const v = await visionJSON('Copy out all the text in this document or picture, keeping dates, times, names, addresses and codes exactly. Return only JSON: {"text": string}', await downscale(f, 2000)); t = v && v.text ? String(v.text) : ''; } catch {}
    }
    a.busy = false; a.text = t.slice(0, 20000); if (!a.text) a.err = 'no text found'; aiAttRender();
  }
}
async function aiSend(text) {
  text = String(text || '').trim();
  const att = AI.att.filter(a => !a.busy && a.text);
  if ((!text && !att.length) || AI.busy) return; BR.card = false;
  if (AI.att.some(a => a.busy)) return toast('Still reading the files…');
  let show = null, files = null;
  if (att.length) {
    show = text || 'Add what’s in these files to the trip.'; files = att.map(a => a.name);
    text = show + '\n\n' + att.map(a => `[Attached file: ${a.name}]\n${a.text}`).join('\n\n');
    AI.att = []; aiAttRender();
  }
  const p = curProv();
  if (framed && p !== 'claude') { AI.msgs.push({ role: 'user', text }); AI.msgs.push({ role: 'assistant', text: claudeSample ? 'Inside Claude, pages can’t reach other AI services. Pick “Claude (inside Claude)” in Settings → Travel Agent, or use this one in the installed app.' : 'The Travel Agent only works in the installed Waypoko app.' }); saveMsgs(); return aiRefresh(); }
  if (!provReady(p)) { AI.msgs.push({ role: 'user', text }); AI.msgs.push({ role: 'assistant', text: await localAnswer(text) + '\n\n(No AI model is set up, so this comes straight from your trip. Set one up in Settings → Travel Agent.)' }); saveMsgs(); return aiRefresh(); }
  AI.msgs.push(files ? { role: 'user', text, show, files } : { role: 'user', text }); AI.busy = true; document.documentElement.classList.add('aibusy'); aiRefresh();
  const log = $('#ai-log'); const b = document.createElement('div'); b.className = 'bub assistant'; b.innerHTML = '<span class="spin"></span>'; log.append(b); log.scrollTop = log.scrollHeight;
  const onText = t => { b.textContent = t; log.scrollTop = log.scrollHeight; };
  const hist = AI.msgs.slice(-12);
  try {
    let out = '';
    if (p === 'claude') out = await claudeChat(hist, onText);
    else if (p === 'openrouter') { if (!AI.or.models.length) await orModels(); const ok = store.get('ai:or:ok', ''), alt = [ok, ...AI.or.models.map(m => m.id)].filter((m, i, a) => m && a.indexOf(m) === i).slice(0, 5);
      out = await openaiChat({ base: 'https://openrouter.ai/api/v1', key: AI.or.key, model: AI.or.model, alt, headers: { 'HTTP-Referer': 'https://mckack.github.io/waypoint/', 'X-Title': 'Waypoko' } }, hist, onText); }
    else if (p === 'byok') out = AI.byok.kind === 'anthropic' ? await anthropicChat(AI.byok, hist, onText) : await openaiChat(AI.byok, hist, onText);
    AI.msgs.push({ role: 'assistant', text: out.trim() || 'I don’t have an answer for that.' });
  } catch (e) {
    const why = e && e.code === 'not_granted' ? 'Claude needs your permission for this page.' : e.message || 'unknown error';
    if (b.textContent && b.textContent.length > 40 && !/^Busy\./.test(b.textContent)) AI.msgs.push({ role: 'assistant', text: b.textContent + '\n\n(' + why + ')' }); // keep what already arrived
    else AI.msgs.push({ role: 'assistant', text: await localAnswer(text) + '\n\n(' + why + ' This answer comes straight from your trip, without the AI.)' });
  }
  AI.busy = false; document.documentElement.classList.remove('aibusy'); saveMsgs(); aiRefresh();
}
function aiSettingsHTML() {
  const p = curProv(), opt = (k) => `<label class="li" style="grid-template-columns:auto minmax(0,1fr) auto"><input type="radio" name="aiprov" value="${k}"${p === k ? ' checked' : ''} style="width:20px;height:20px;accent-color:var(--pri)"><span><b>${esc(PROVIDERS[k].l)}</b><span>${esc(PROVIDERS[k].d)}</span></span>${framed && k !== 'claude' ? '<span class="chip warn">Installed app only</span>' : provReady(k) ? '<span class="chip ok">Ready</span>' : '<span class="chip">Not set up</span>'}</label>`;
  const keys = Object.keys(PROVIDERS).filter(k => k !== 'claude' || claudeSample);
  return `<div class="card fm" id="ai-settings"><div class="list">${keys.map(opt).join('')}</div>
    <h3 style="margin-top:8px">OpenRouter</h3>
    ${AI.or.key ? `<label>Free model<select data-ormodel>${(AI.or.models.length ? AI.or.models : [{ id: AI.or.model, name: AI.or.model }]).filter(m => m.id).map(m => `<option value="${esc(m.id)}"${m.id === AI.or.model ? ' selected' : ''}>${esc(m.name || m.id)}</option>`).join('')}</select></label><div class="row between"><span class="small muted">Signed in. Free models are rate-limited, and some providers may log prompts; see openrouter.ai.</span><button class="btn plain" data-orout>Sign out</button></div>`
      : `<button class="btn" data-orin>${ico('user', 's')}Sign in with OpenRouter</button><p class="fine" style="margin-top:0">${framed ? 'Works in the installed app, not inside Claude.' : 'Free account. Waypoko gets a key tied to your account, which you can revoke on openrouter.ai.'}</p>`}
    <h3 style="margin-top:8px">Your own API key</h3>
    <label>Type<select data-byok="kind"><option value="openai"${AI.byok.kind === 'openai' ? ' selected' : ''}>OpenAI-compatible</option><option value="anthropic"${AI.byok.kind === 'anthropic' ? ' selected' : ''}>Anthropic (Claude API)</option></select></label>
    ${AI.byok.kind === 'openai' ? `<label>Base URL<input data-byok="base" value="${esc(AI.byok.base)}" placeholder="https://api.openai.com/v1"></label>` : ''}
    <div class="two"><label>Model<input data-byok="model" value="${esc(AI.byok.model)}" placeholder="${AI.byok.kind === 'anthropic' ? 'claude-haiku-5-5' : 'gpt-5-mini'}"></label><label>API key<input data-byok="key" type="password" value="${esc(AI.byok.key)}" autocomplete="off"></label></div>
    <p class="fine" style="margin-top:0">Keys and chats stay on this device only and are never synced. Google Gemini, Groq and Mistral offer OpenAI-compatible URLs; a local Ollama works at http://localhost:11434/v1.</p>
    ${briefSetHTML()}
    ${senseSetHTML()}
    <div class="btns" style="margin-top:8px"><button class="btn plain" data-aiclear>Clear chat history</button></div></div>`;
}
self.wpDebug = { senseLoad, localAnswer, senseRank, senseIntent, senseSpeak, SPEAK, readText: (...a) => readText(...a) }; // for browser tests
