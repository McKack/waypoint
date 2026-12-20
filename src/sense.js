// ============ SENSE: on-device understanding (multilingual-e5-small) ============
// The same setup as the owner's HMS assistant and Pubbi: Transformers.js 3.5.1 (vendor/transformers, with its ONNX
// Runtime engine, Apache-2.0) and Xenova/multilingual-e5-small, 8-bit (about 118 MB, MIT). It reads text in ~100
// languages and turns it into a vector; two texts that mean the same thing have vectors close together, which gives
// a similarity score (shown as a % match). It writes nothing itself: it picks the closest phrase, entry or intent.
// Opt-in (Settings → Travel Agent): the model downloads once from Hugging Face, then works offline from the cache.
const SENSE = { st: 'off', pct: 0, pipe: null, memo: new Map(), err: '' }; // st: off | loading | ready | failed
const senseOn = () => store.get('sense', false);
async function senseLoad() {
  if (SENSE.st === 'ready' || SENSE.st === 'loading') return SENSE.ready;
  SENSE.st = 'loading'; SENSE.err = ''; senseUi();
  return SENSE.ready = (async () => {
    try {
      const T = await import(new URL('vendor/transformers/transformers.min.js', location.href).href);
      T.env.allowLocalModels = false; T.env.useBrowserCache = true;
      if (self.wpHfHost) T.env.remoteHost = self.wpHfHost; // browser tests: the model from a local server
      T.env.backends.onnx.wasm.wasmPaths = new URL('vendor/transformers/', location.href).href; // bundled engine, no CDN
      T.env.backends.onnx.wasm.numThreads = 1;
      const seen = {};
      SENSE.pipe = await T.pipeline('feature-extraction', 'Xenova/multilingual-e5-small', { dtype: 'q8', progress_callback: p => {
        if (p.status !== 'progress' || !p.total) return; seen[p.file] = [p.loaded, p.total];
        const v = Object.values(seen), done = v.reduce((s, x) => s + x[0], 0), all = v.reduce((s, x) => s + x[1], 0);
        const pct = Math.round(done / Math.max(all, 1.3e8) * 100); if (pct !== SENSE.pct) { SENSE.pct = pct; senseUi(); }
      } });
      SENSE.st = 'ready'; senseUi(); return true;
    } catch (e) { SENSE.st = 'failed'; SENSE.err = String(e && e.message || e).slice(0, 140); senseUi(); return false; }
  })();
}
// e5 wants "query: " in front; vectors come back normalised, so the dot product is the cosine
async function senseVec(texts) {
  const need = texts.filter(t => !SENSE.memo.has(t));
  if (need.length) {
    const out = (await SENSE.pipe(need.map(t => 'query: ' + t), { pooling: 'mean', normalize: true })).tolist();
    need.forEach((t, i) => SENSE.memo.set(t, out[i]));
    if (SENSE.memo.size > 3000) SENSE.memo = new Map([...SENSE.memo].slice(-1500));
  }
  return texts.map(t => SENSE.memo.get(t));
}
const senseDot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
// e5 scores sit between about .80 (unrelated) and .97 (the same); shown as 0 to 100%
const sensePct = s => Math.max(0, Math.min(100, Math.round((s - .80) / (.97 - .80) * 100)));
// docs: [{ t: text, ...anything }] → the same objects with s (score) and pct, best first. null when the model isn't ready.
async function senseRank(query, docs) {
  if (SENSE.st !== 'ready' || !query.trim() || !docs.length) return null;
  const [q, ...d] = await senseVec([query.trim(), ...docs.map(x => x.t)]);
  return docs.map((x, i) => ({ ...x, s: senseDot(q, d[i]) })).sort((a, b) => b.s - a.s).map(x => ({ ...x, pct: sensePct(x.s) }));
}
// What a question to the Travel Agent is about, when no model answers (English and Norwegian lines, tuned like Pubbi's)
const SENSE_INTENTS = [
  ['money', 'how much is this price in my money, convert currency'], ['money', 'hvor mye er dette i kroner, regn om valuta'],
  ['phrase', 'how do I say this in Japanese, translate a phrase'], ['phrase', 'hvordan sier jeg dette på japansk, oversett'],
  ['flight', 'when does our flight leave, flight times and airport'], ['flight', 'når går flyet vårt, flytider'],
  ['stay', 'where are we staying, our hotel and its address, check in'], ['stay', 'hvor bor vi, hotellet vårt, innsjekking'],
  ['today', 'what are we doing today, plans for today'], ['today', 'hva skal vi gjøre i dag'],
  ['tomorrow', 'what is planned for tomorrow'], ['tomorrow', 'hva skjer i morgen'],
  ['task', 'what is left on my to-do list'], ['task', 'hva gjenstår på huskelisten'],
];
async function senseIntent(text) {
  const r = await senseRank(text, SENSE_INTENTS.map(([k, t]) => ({ k, t }))); if (!r) return null;
  const second = r.find(x => x.k !== r[0].k);
  return r[0].s >= .86 && (!second || r[0].s - second.s >= .01) ? r[0].k : null;
}
// Phrasebook by meaning: "takk", "where is the toilet", "jeg er allergisk mot nøtter"
const senseSpeakDocs = () => SPEAK.map(s => ({ t: s.m, s0: s }));
// only clear matches: good ones score .86+, and anything far below the best is noise
const senseTop = (r, min, span, n) => r ? r.filter(x => x.s >= min && x.s >= r[0].s - span).slice(0, n) : null;
// The small model is weak on single words outside English, so common one-word asks in Norwegian are put in English first
const SENSE_NB = { takk: 'thank you', tusen: 'thank you very much', unnskyld: 'excuse me sorry', beklager: 'sorry', hei: 'hello', 'god morgen': 'good morning', ja: 'yes', nei: 'no',
  vann: 'water', do: 'toilet', toalett: 'toilet', lege: 'doctor', apotek: 'pharmacy', sykehus: 'hospital', hjelp: 'help', billett: 'ticket', tog: 'train', regningen: 'the bill please', regning: 'the bill',
  meny: 'menu', øl: 'beer', kaffe: 'coffee', politi: 'police', taxi: 'taxi', hvor: 'where', hvor_mye: 'how much', venstre: 'left', høyre: 'right', rett_frem: 'straight ahead' };
const senseNb = q => { const k = q.trim().toLowerCase().replace(/[?!.]/g, '').replace(/\s+/g, '_'); return SENSE_NB[k] || SENSE_NB[k.replace(/_/g, ' ')] || q; };
async function senseSpeak(q, n = 4) { return senseTop(await senseRank(senseNb(q), senseSpeakDocs()), .865, .03, n); }
// Trip entries by meaning: "somewhere for noodles" finds the ramen place
const senseEntryText = x => [CATS[x.cat] ? CATS[x.cat].one : '', x.name, x.area, x.place || x.addr, x.note, x.why, x.from && x.to ? x.from + ' to ' + x.to : ''].filter(Boolean).join(', ').slice(0, 400);
async function senseEntries(q, n = 6) { return senseTop(await senseRank(q, items.filter(x => x.cat !== 'expense').map(x => ({ t: senseEntryText(x), x }))), .84, .04, n); }

function senseUi() { const el = $('#sense-set'); if (el) el.outerHTML = senseSetHTML(); }
function senseSetHTML() {
  const on = senseOn(), st = SENSE.st;
  const line = !on ? 'Off. Answers without the AI use simple rules.'
    : st === 'loading' ? `Getting it ready… ${SENSE.pct ? SENSE.pct + '%' : ''}`
    : st === 'ready' ? 'On. Works offline on this phone.'
    : st === 'failed' ? `Couldn’t start: ${SENSE.err || 'unknown error'}` : 'On. Starts when needed.';
  return `<div id="sense-set"><h3 style="margin-top:8px">On-device understanding ${info('A small language model (multilingual-e5-small) runs on this phone. It understands questions in many languages, finds phrases and entries by meaning and shows how sure it is as a % match. It doesn’t write answers itself. The first time it downloads about 120 MB from Hugging Face, so use Wi-Fi. Nothing you type leaves the phone.')}</h3>
    <label class="li" style="grid-template-columns:minmax(0,1fr) auto"><span><b>Understand questions on the phone</b><span>${esc(line)}</span></span><input type="checkbox" data-senseon${on ? ' checked' : ''} style="width:22px;height:22px;accent-color:var(--pri)"></label>
    ${st === 'loading' ? `<progress max="100" value="${SENSE.pct}" style="width:100%"></progress>` : ''}${st === 'failed' && on ? '<div class="btns" style="margin-top:6px"><button class="btn tonal" data-senseretry>Try again</button></div>' : ''}</div>`;
}
async function senseToggle(on) {
  store.set('sense', on);
  if (on) senseLoad(); else { SENSE.st = 'off'; SENSE.pipe = null; SENSE.ready = null; SENSE.memo.clear(); senseUi(); }
}
// Start it in the background some seconds after opening, once it has been turned on (the files come from the cache then)
if (senseOn()) setTimeout(() => (window.requestIdleCallback || (f => f()))(() => senseLoad()), 8000);
