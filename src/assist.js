// ============ ASSISTANT: swappable providers, shared trip actions ============
// Providers (all allowed by their terms):
//  local      – small open model (Apache 2.0) running on the phone via transformers.js; default, needs a one-time download
//  claude     – only when Waypoint runs inside Claude (uses the viewer's own Claude plan)
//  openrouter – "Sign in with OpenRouter" (OAuth PKCE, user-owned key) for their free models
//  byok       – the user's own API key: any OpenAI-compatible endpoint, or Anthropic
const LOCAL_MODEL = { id: 'onnx-community/Qwen2.5-0.5B-Instruct', label: 'Qwen2.5 0.5B Instruct', size: 'roughly 0.5 GB', license: 'Apache 2.0' };
const TJS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
const PROVIDERS = {
  local: { l: 'On this phone', d: 'Private and free. Answers about your trip and phrases; doesn’t take actions.' },
  claude: { l: 'Claude (inside Claude)', d: 'Uses your own Claude plan while Waypoint runs inside Claude.' },
  openrouter: { l: 'OpenRouter free models', d: 'Sign in with your OpenRouter account and pick a free model. Can look things up in your trip and suggest new entries.' },
  byok: { l: 'Your own API key', d: 'Any OpenAI-compatible API (OpenAI, Gemini, Groq, Mistral, a local Ollama) or Anthropic. Usage is billed to your key.' }
};
const AI = {
  prov: store.get('ai:prov', ''), msgs: store.get('ai:msgs', []), busy: false, pending: [],
  local: { state: store.get('ai:localOk', false) ? 'cached' : 'none', pct: 0, msg: '', device: '' },
  or: { key: store.get('ai:or:key', ''), model: store.get('ai:or:model', ''), models: [] },
  byok: store.get('ai:byok', { kind: 'openai', base: 'https://api.openai.com/v1', key: '', model: '' })
};
let claudeSample = null;
(async () => { try { claudeSample = window.claude && await window.claude.use('sample'); } catch { claudeSample = null; } if (claudeSample && !AI.prov) AI.prov = 'claude'; })();
const provReady = p => p === 'local' ? AI.local.state === 'ready' || AI.local.state === 'cached' : p === 'claude' ? !!claudeSample : p === 'openrouter' ? !!(AI.or.key && AI.or.model) : p === 'byok' ? !!(AI.byok.key && AI.byok.model && (AI.byok.kind === 'anthropic' || AI.byok.base)) : false;
const curProv = () => AI.prov || (claudeSample ? 'claude' : 'local');
const saveMsgs = () => store.set('ai:msgs', AI.msgs.slice(-30));

// ---------- shared trip actions (tools) ----------
const ENTRY_LINE = x => {
  const n = norm(x);
  if (x.cat === 'flight') return `${x.no} ${x.from}→${x.to}, departs ${Number.isFinite(n.d) ? ymd(n.d, n.F.tz) + ' ' + hm(n.d, n.F.tz) : '?'} local${x.status === 'cancelled' ? ' (CANCELLED)' : ''}`;
  if (x.cat === 'stay') return `Stay: ${x.name}, ${Number.isFinite(n.i) ? ymd(n.i, itemTz(x)) : '?'} to ${Number.isFinite(n.o) ? ymd(n.o, itemTz(x)) : '?'}${x.addr ? ', ' + x.addr : ''}`;
  if (x.cat === 'plan') return `Booking: ${x.name}${x.date ? ', ' + x.date + (x.time ? ' ' + x.time : '') : ', no date'}${x.place ? ', ' + x.place : ''}`;
  if (x.cat === 'task') return `To-do: ${x.name}${x.due ? ', due ' + x.due : ''}${x.done ? ' (done)' : ''}`;
  if (x.cat === 'place') return `Place to visit: ${x.name}${x.area ? ', ' + x.area : ''}`;
  return `Note: ${x.name}`;
};
function findEntries({ query = '', from = '', to = '' } = {}) {
  const q = words(query);
  const list = items.filter(x => {
    if (q.size && overlap(words([x.name, x.no, x.place, x.addr, x.area, x.note, x.from, x.to].filter(Boolean).join(' ')), q) === 0) return false;
    const d = x.cat === 'plan' ? x.date : x.cat === 'task' ? x.due : x.cat === 'flight' ? String(x.dep || '').slice(0, 10) : x.cat === 'stay' ? String(x.in || '').slice(0, 10) : '';
    if (from && d && d < from) return false; if (to && d && d > to) return false; return true;
  });
  return list.slice(0, 25).map(ENTRY_LINE);
}
function findPhrases(query) {
  const q = String(query || '').toLowerCase().split(/\W+/).filter(w => w.length > 2);
  if (!q.length) return [];
  return SPEAK.map(s => ({ s, n: q.filter(w => (s.m + ' ' + s.n + ' ' + s.toks.map(t => t.lit + ' ' + t.ro).join(' ')).toLowerCase().includes(w)).length })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 4)
    .map(({ s }) => `${s.m}: ${s.toks.map(t => t.jp).join('')} (${s.toks.map(t => t.ro).join(' ')}) — literally ${s.toks.map(t => t.lit).join(' + ')}`);
}
function propose(it) { const p = { id: uid(), ...it }; Object.keys(p).forEach(k => (p[k] === '' || p[k] == null) && delete p[k]); AI.pending.push(p); return `Suggested ${CATS[it.cat].one} “${it.name}”. The user must tap Add to save it.`; }
const TOOLS = [
  { name: 'find_entries', description: 'Search the trip’s flights, stays, bookings, places, to-dos and notes. Returns one line per entry with dates and local times.', schema: { type: 'object', properties: { query: { type: 'string', description: 'Words to match; empty for everything' }, from: { type: 'string', description: 'Earliest date YYYY-MM-DD (optional)' }, to: { type: 'string', description: 'Latest date YYYY-MM-DD (optional)' } } }, run: a => findEntries(a) },
  { name: 'find_phrases', description: 'Look up Japanese words and phrases in the phrasebook, with romaji and literal word-by-word meaning.', schema: { type: 'object', properties: { query: { type: 'string', description: 'English words, e.g. "pharmacy painkiller"' } }, required: ['query'] }, run: a => findPhrases(a.query) },
  { name: 'convert_currency', description: `Convert between ${trip.cur} and ${trip.home} at the user’s saved rate.`, schema: { type: 'object', properties: { amount: { type: 'number' }, from: { type: 'string', enum: [trip.cur, trip.home] } }, required: ['amount', 'from'] }, run: a => { const r = rate(); return a.from === trip.home ? `${a.amount} ${trip.home} ≈ ${Math.round(a.amount / r)} ${trip.cur}` : `${a.amount} ${trip.cur} ≈ ${Math.round(a.amount * r)} ${trip.home}`; } },
  { name: 'propose_todo', description: 'Suggest a to-do. Nothing is saved until the user taps Add.', schema: { type: 'object', properties: { name: { type: 'string' }, due: { type: 'string', description: 'YYYY-MM-DD, optional' }, note: { type: 'string' } }, required: ['name'] }, run: a => propose({ cat: 'task', name: a.name, due: a.due, note: a.note }) },
  { name: 'propose_booking', description: 'Suggest a ticket, booking or activity entry. Nothing is saved until the user taps Add.', schema: { type: 'object', properties: { name: { type: 'string' }, date: { type: 'string', description: 'YYYY-MM-DD' }, time: { type: 'string', description: 'HH:MM local' }, place: { type: 'string' }, note: { type: 'string' } }, required: ['name'] }, run: a => propose({ cat: 'plan', name: a.name, date: a.date, time: a.time, place: a.place, note: a.note }) },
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
  return `You are the travel assistant inside Waypoint, a trip app used by ${names().join(' and ') || 'the travellers'} on a trip to ${trip.name}. Be brief, warm and practical; short paragraphs or a few bullets. Reply in the user’s language.
${withTools ? 'Use find_entries to check the itinerary before answering questions about it, and never invent bookings, times, codes or addresses. To add anything, use a propose_ tool: it only suggests, the user approves it.' : 'Only state trip facts that appear below. If something isn’t listed, say you don’t see it.'}
When teaching ${trip.lang && trip.lang.startsWith('ja') ? 'Japanese' : 'the local language'}, give the phrase, its romaji and the meaning.

Trip snapshot:
${snapshot(!withTools)}`;
}

// ---------- providers ----------
async function* sseLines(res) {
  const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '';
  for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line.startsWith('data:')) yield line.slice(5).trim(); } }
}
async function openaiChat({ base, key, model, headers = {} }, history, onText) {
  const tools = TOOLS.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } }));
  const msgs = [{ role: 'system', content: systemPrompt(true) }, ...history.map(m => ({ role: m.role, content: m.text }))];
  let text = '';
  for (let round = 0; round < 4; round++) {
    const res = await fetch(base.replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, ...headers }, body: JSON.stringify({ model, messages: msgs, tools, stream: true }) });
    if (!res.ok) throw new Error(httpMsg(res.status, await res.text().catch(() => '')));
    const calls = []; let part = '';
    for await (const d of sseLines(res)) {
      if (d === '[DONE]') break; let j; try { j = JSON.parse(d); } catch { continue; }
      const dl = j.choices && j.choices[0] && j.choices[0].delta; if (!dl) continue;
      if (dl.content) { part += dl.content; onText(text + part); }
      (dl.tool_calls || []).forEach(tc => { const c = calls[tc.index ?? 0] ||= { id: tc.id, name: '', args: '' }; if (tc.id) c.id = tc.id; if (tc.function?.name) c.name += tc.function.name; if (tc.function?.arguments) c.args += tc.function.arguments; });
    }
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
const httpMsg = (s, body) => s === 401 || s === 403 ? 'The key was refused. Check it in Settings → Assistant.' : s === 429 ? 'The provider is rate-limiting requests right now (common on free models). Try again in a minute or pick another model.' : s === 402 ? 'The provider says this needs credits on your account.' : `The provider answered with an error (${s}). ${String(body).slice(0, 140)}`;

// ---------- on-device model (Web Worker + transformers.js) ----------
let worker = null, workerWait = null;
const WORKER_SRC = `import { pipeline, TextStreamer, env } from '${TJS_URL}';
env.allowLocalModels = false;
let gen = null, dev = 'wasm';
async function load(id) {
  try { const a = self.navigator && navigator.gpu ? await navigator.gpu.requestAdapter() : null; if (a) dev = 'webgpu'; } catch {}
  gen = await pipeline('text-generation', id, { device: dev, dtype: dev === 'webgpu' ? 'q4f16' : 'q4', progress_callback: p => postMessage({ t: 'progress', p }) });
  postMessage({ t: 'ready', device: dev });
}
onmessage = async e => {
  const m = e.data;
  try {
    if (m.t === 'load') await load(m.id);
    if (m.t === 'gen') {
      const streamer = new TextStreamer(gen.tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: s => postMessage({ t: 'tok', s }) });
      await gen(m.messages, { max_new_tokens: m.max || 320, do_sample: false, repetition_penalty: 1.1, streamer });
      postMessage({ t: 'done' });
    }
  } catch (err) { postMessage({ t: 'error', msg: String(err && err.message || err) }); }
};`;
function localLoad() {
  if (worker && AI.local.state === 'ready') return Promise.resolve();
  if (workerWait) return workerWait;
  if (framed) { AI.local.state = 'error'; AI.local.msg = 'Pages inside Claude can’t download models. The on-device assistant works in the installed Waypoint app.'; return Promise.reject(new Error(AI.local.msg)); }
  AI.local.state = 'loading'; AI.local.pct = 0; aiRefresh();
  const files = {};
  workerWait = new Promise((res, rej) => {
    try { worker = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })), { type: 'module' }); } catch (e) { rej(e); return; }
    worker.onmessage = e => {
      const m = e.data;
      if (m.t === 'progress' && m.p && m.p.file && m.p.total) { files[m.p.file] = [m.p.loaded || 0, m.p.total]; const v = Object.values(files); AI.local.pct = Math.round(v.reduce((s, x) => s + x[0], 0) / v.reduce((s, x) => s + x[1], 0) * 100); aiRefresh(true); }
      if (m.t === 'ready') { AI.local.state = 'ready'; AI.local.device = m.device; store.set('ai:localOk', true); aiRefresh(); res(); }
      if (m.t === 'error' && AI.local.state === 'loading') { AI.local.state = 'error'; AI.local.msg = 'The model couldn’t load: ' + m.msg; worker.terminate(); worker = null; aiRefresh(); rej(new Error(m.msg)); }
    };
    worker.onerror = e => { AI.local.state = 'error'; AI.local.msg = navigator.onLine === false ? 'You’re offline. Connect to Wi-Fi and try again.' : 'The model engine couldn’t start. Check your connection and try again.'; worker = null; aiRefresh(); rej(e); };
    worker.postMessage({ t: 'load', id: LOCAL_MODEL.id });
  }).finally(() => { workerWait = null; });
  return workerWait;
}
async function localChat(history, onText) {
  await localLoad();
  const last = history[history.length - 1]?.text || '';
  const extra = [...findPhrases(last).map(x => 'Phrase: ' + x), ...findEntries({ query: last }).slice(0, 6).map(x => 'Entry: ' + x)];
  const msgs = [{ role: 'system', content: systemPrompt(false) + (extra.length ? '\n\nRelevant:\n' + extra.join('\n') : '') }, ...history.slice(-6).map(m => ({ role: m.role, content: m.text }))];
  return new Promise((res, rej) => {
    let out = '';
    worker.onmessage = e => { const m = e.data; if (m.t === 'tok') { out += m.s; onText(out); } if (m.t === 'done') res(out); if (m.t === 'error') rej(new Error(m.msg)); };
    worker.postMessage({ t: 'gen', messages: msgs });
  });
}
async function removeLocalModel() {
  try { if (worker) worker.terminate(); worker = null; const ks = await caches.keys(); await Promise.all(ks.filter(k => /transformers/i.test(k)).map(k => caches.delete(k))); } catch {}
  store.set('ai:localOk', false); AI.local.state = 'none'; toast('On-device model removed'); render(true);
}

// ---------- OpenRouter sign-in (OAuth PKCE, no secret) ----------
const b64url = b => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function orSignIn() {
  if (framed) return toast('Sign in from the installed Waypoint app');
  const v = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const ch = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))));
  store.set('ai:or:v', v);
  location.href = `https://openrouter.ai/auth?callback_url=${encodeURIComponent(location.origin + location.pathname)}&code_challenge=${ch}&code_challenge_method=S256`;
}
async function orFinish() {
  let code = ''; try { code = new URLSearchParams(location.search).get('code') || ''; } catch {}
  const v = store.get('ai:or:v', ''); if (!code || !v) return;
  try { history.replaceState(null, '', location.pathname + location.hash); } catch {}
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
orFinish();

// ---------- chat UI ----------
function md(t) { return esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^[-•] (.*)$/gm, '<span class="li2">• $1</span>').replace(/\n/g, '<br>'); }
function aiLogHTML() {
  const p = curProv(), ready = provReady(p);
  const intro = !AI.msgs.length ? `<div class="aiintro"><div class="tone">${ico('spark')}</div><b>Ask about your trip</b><span class="small muted">${esc(PROVIDERS[p].l)} · ${esc(PROVIDERS[p].d)}</span>
    ${p === 'local' && !ready ? localConsentHTML() : !ready ? `<button class="btn" data-go="settings" data-aiset>${ico('gear', 's')}Set up the assistant</button>` : ''}
    <div class="chips" style="justify-content:center;flex-wrap:wrap">${['What’s next today?', 'How do I say “I’m allergic to buckwheat”?', 'What do I need for the airport on Jan 15?', 'Add a to-do to buy Ghibli tickets'].map(s => `<button data-aiq="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>` : '';
  return intro + AI.msgs.map((m, i) => `<div class="bub ${m.role}">${m.role === 'assistant' ? md(m.text) : esc(m.text)}</div>`).join('') +
    AI.pending.map((x, i) => `<div class="propose card"><span class="chip pri">${ico(CATS[x.cat].icon, 'xs')}New ${esc(CATS[x.cat].one)}</span><b>${esc(x.name)}</b><span class="small muted">${esc([x.date || x.due, x.time, x.place || x.area].filter(Boolean).join(' · '))}</span><div class="btns" style="margin-top:6px"><button class="btn fill" data-aiadd="${i}">${ico('plus', 's')}Add</button><button class="btn" data-aiskip="${i}">Discard</button></div></div>`).join('') +
    (AI.busy ? '' : '');
}
function localConsentHTML() {
  const s = AI.local;
  if (s.state === 'loading') return `<div class="dl"><div class="row"><div class="spin"></div><span class="small">${s.pct ? `Downloading the model… ${s.pct}%` : 'Starting…'}</span></div><div class="prog"><i style="width:${s.pct}%"></i></div></div>`;
  if (s.state === 'error') return `<div class="warnbox">${ico('alert', 's')}<span style="flex:1">${esc(s.msg)}</span>${framed ? '' : '<button class="btn" data-aidl>Try again</button>'}</div>`;
  return `<div class="card dl" style="text-align:start"><b>Download the on-device assistant?</b>
    <p class="small muted" style="margin:6px 0">Waypoint can run a small language model (${esc(LOCAL_MODEL.label)}, ${esc(LOCAL_MODEL.license)}) right on this phone. It answers questions about your trip and helps with phrases. Nothing you ask leaves the device, and it works offline after the first download.</p>
    <p class="small muted" style="margin:0 0 10px">One-time download of ${esc(LOCAL_MODEL.size)}. Use Wi-Fi. It’s small, so it can be wrong; it can’t take actions. You can remove it in Settings.</p>
    <button class="btn fill" data-aidl>${ico('down', 's')}Download</button></div>`;
}
function aiRefresh(progressOnly) {
  const log = $('#ai-log'); if (!log || !$('#ai').open) { if (view === 'settings' && !progressOnly) safeRender(); return; }
  if (progressOnly && AI.local.state === 'loading') { const p = log.querySelector('.dl'); if (p) { p.outerHTML = localConsentHTML(); return; } }
  log.innerHTML = aiLogHTML(); log.scrollTop = log.scrollHeight;
  $('#ai-prov').textContent = PROVIDERS[curProv()].l;
}
function openAI() { const d = $('#ai'); if (!d.open) { d.showModal(); document.documentElement.classList.add('lock'); } aiRefresh(); setTimeout(() => $('#ai-in')?.focus({ preventScroll: true }), 250); }
async function aiSend(text) {
  text = String(text || '').trim(); if (!text || AI.busy) return;
  const p = curProv();
  if (framed && p !== 'claude') { AI.msgs.push({ role: 'user', text }); AI.msgs.push({ role: 'assistant', text: claudeSample ? 'Inside Claude, pages can’t reach other AI services. Pick “Claude (inside Claude)” in Settings → Assistant, or use this one in the installed app.' : 'This assistant only works in the installed Waypoint app.' }); saveMsgs(); return aiRefresh(); }
  if (!provReady(p) && !(p === 'local' && store.get('ai:localOk', false))) { AI.msgs.push({ role: 'user', text }); AI.msgs.push({ role: 'assistant', text: p === 'local' ? 'Download the on-device model first (above), or pick another assistant in Settings.' : 'This assistant isn’t set up yet. Open Settings → Assistant.' }); saveMsgs(); return aiRefresh(); }
  AI.msgs.push({ role: 'user', text }); AI.busy = true; aiRefresh();
  const log = $('#ai-log'); const b = document.createElement('div'); b.className = 'bub assistant'; b.innerHTML = '<span class="spin"></span>'; log.append(b); log.scrollTop = log.scrollHeight;
  const onText = t => { b.textContent = t; log.scrollTop = log.scrollHeight; };
  const hist = AI.msgs.slice(-12);
  try {
    let out = '';
    if (p === 'local') out = await localChat(hist, onText);
    else if (p === 'claude') out = await claudeChat(hist, onText);
    else if (p === 'openrouter') out = await openaiChat({ base: 'https://openrouter.ai/api/v1', key: AI.or.key, model: AI.or.model, headers: { 'HTTP-Referer': location.origin, 'X-Title': 'Waypoint' } }, hist, onText);
    else if (p === 'byok') out = AI.byok.kind === 'anthropic' ? await anthropicChat(AI.byok, hist, onText) : await openaiChat(AI.byok, hist, onText);
    AI.msgs.push({ role: 'assistant', text: out.trim() || 'I don’t have an answer for that.' });
  } catch (e) { AI.msgs.push({ role: 'assistant', text: 'Something went wrong: ' + (e && e.code === 'not_granted' ? 'Claude needs your permission for this page.' : e.message || 'unknown error') }); }
  AI.busy = false; saveMsgs(); aiRefresh();
}
function aiSettingsHTML() {
  const p = curProv(), opt = (k) => `<label class="li" style="grid-template-columns:auto minmax(0,1fr) auto"><input type="radio" name="aiprov" value="${k}"${p === k ? ' checked' : ''} style="width:20px;height:20px;accent-color:var(--pri)"><span><b>${esc(PROVIDERS[k].l)}</b><span>${esc(PROVIDERS[k].d)}</span></span>${framed && k !== 'claude' ? '<span class="chip warn">Installed app only</span>' : provReady(k) ? '<span class="chip ok">Ready</span>' : '<span class="chip">Not set up</span>'}</label>`;
  const keys = Object.keys(PROVIDERS).filter(k => k !== 'claude' || claudeSample);
  return `<div class="card fm" id="ai-settings"><div class="list">${keys.map(opt).join('')}</div>
    <h3 style="margin-top:8px">On this phone</h3>
    ${AI.local.state === 'ready' || AI.local.state === 'cached' ? `<div class="row between"><span class="small muted">${esc(LOCAL_MODEL.label)} is downloaded${AI.local.device ? ' · ' + esc(AI.local.device === 'webgpu' ? 'GPU' : 'CPU') : ''}.</span><button class="btn plain" data-airm>Remove</button></div>` : localConsentHTML()}
    <h3 style="margin-top:8px">OpenRouter</h3>
    ${AI.or.key ? `<label>Free model<select data-ormodel>${(AI.or.models.length ? AI.or.models : [{ id: AI.or.model, name: AI.or.model }]).filter(m => m.id).map(m => `<option value="${esc(m.id)}"${m.id === AI.or.model ? ' selected' : ''}>${esc(m.name || m.id)}</option>`).join('')}</select></label><div class="row between"><span class="small muted">Signed in. Free models are rate-limited, and some providers may log prompts; see openrouter.ai.</span><button class="btn plain" data-orout>Sign out</button></div>`
      : `<button class="btn" data-orin>${ico('user', 's')}Sign in with OpenRouter</button><p class="fine" style="margin-top:0">${framed ? 'Works in the installed app, not inside Claude.' : 'Free account. Waypoint gets a key tied to your account, which you can revoke on openrouter.ai.'}</p>`}
    <h3 style="margin-top:8px">Your own API key</h3>
    <label>Type<select data-byok="kind"><option value="openai"${AI.byok.kind === 'openai' ? ' selected' : ''}>OpenAI-compatible</option><option value="anthropic"${AI.byok.kind === 'anthropic' ? ' selected' : ''}>Anthropic (Claude API)</option></select></label>
    ${AI.byok.kind === 'openai' ? `<label>Base URL<input data-byok="base" value="${esc(AI.byok.base)}" placeholder="https://api.openai.com/v1"></label>` : ''}
    <div class="two"><label>Model<input data-byok="model" value="${esc(AI.byok.model)}" placeholder="${AI.byok.kind === 'anthropic' ? 'claude-haiku-5-5' : 'gpt-5-mini'}"></label><label>API key<input data-byok="key" type="password" value="${esc(AI.byok.key)}" autocomplete="off"></label></div>
    <p class="fine" style="margin-top:0">Keys and chats stay on this device only and are never synced. Google Gemini, Groq and Mistral offer OpenAI-compatible URLs; a local Ollama works at http://localhost:11434/v1.</p>
    <div class="btns" style="margin-top:0"><button class="btn plain" data-aiclear>Clear chat history</button></div></div>`;
}
