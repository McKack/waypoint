// ============ TAP: one popover for Japanese words, prices and (i) notes ============
// Japanese text and amounts in the trip currency are wrapped into tappable words (tapEnhance, run by a MutationObserver).
// Tapping one opens a small popover next to it, so the page itself never changes size.
// Words: phrasebook and kanji deck first (offline), then Jotoba (jotoba.de, free, no key; JMdict/KANJIDIC data), cached.
// Prices: shown in the trip currency; the popover converts the one you tapped. The rate updates daily from
// Frankfurter (ECB reference rates, free, no key) unless the trip has a manual rate.

// ---- (i) notes: info(html) puts a small button that opens the note; the HTML travels in a <template>
const info = (html, label = 'About this') => `<button class="info" data-info aria-label="${esc(label)}">${ico('info', 's')}</button><template>${html}</template>`;

// ---- Exchange rate: live daily unless trip.rateManual
const fxPair = () => (trip.cur || '') + '>' + (trip.home || '');
const fxLive = () => { const f = store.peek('fx', null); return !trip.rateManual && f && f.pair === fxPair() && f.rate > 0 ? f : null; };
let fxFail = 0, fxBusy = false;
async function fxRefresh(force) {
  if (fxBusy || trip.rateManual || !/^[A-Z]{3}$/.test(trip.cur || '') || !/^[A-Z]{3}$/.test(trip.home || '') || trip.cur === trip.home) return;
  const f = store.get('fx', null);
  if (!force && f && f.pair === fxPair() && Date.now() - f.at < 6 * 36e5) return;
  if (!navigator.onLine || (!force && Date.now() - fxFail < 6e4)) return;
  fxBusy = true; fxFail = Date.now();
  try {
    const r = await fetch(`https://api.frankfurter.dev/v1/latest?base=${trip.cur}&symbols=${trip.home}`);
    const j = r.ok ? await r.json() : null, v = j && j.rates && +j.rates[trip.home];
    if (v > 0) {
      fxFail = 0; const old = rate(); store.set('fx', { pair: fxPair(), rate: v, at: Date.now(), date: j.date || '' });
      if (Math.abs(old - v) / v > 1e-6 && ['money', 'settings', 'narita', 'local'].includes(view)) safeRender();
    }
  } catch {} finally { fxBusy = false; }
}
const fxLine = () => { const f = fxLive(); return f ? `ECB rate from ${f.date ? new Date(f.date + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'today'}, updated daily` : trip.rateManual ? 'Your own rate, set in Settings' : 'Rate set in Settings'; };
const fmtRate = v => v >= 100 ? Math.round(v).toLocaleString('en') : v >= 1 ? v.toFixed(2) : v.toPrecision(3);

// ---- Kana to romaji (Hepburn), for readings that come without one
const KR = (() => {
  const h = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽぁぃぅぇぉゃゅょゎゔ';
  const r = 'a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ma mi mu me mo ya yu yo ra ri ru re ro wa o n ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo pa pi pu pe po a i u e o ya yu yo wa vu'.split(' ');
  const m = {}; [...h].forEach((c, i) => { m[c] = r[i]; m[String.fromCharCode(c.charCodeAt(0) + 96)] = r[i]; });
  return m;
})();
function romaji(kana) {
  let out = '';
  const s = [...String(kana || '')];
  for (let i = 0; i < s.length; i++) {
    const c = s[i], n = s[i + 1];
    if (c === 'っ' || c === 'ッ') { const nx = KR[n] || ''; out += nx.startsWith('ch') ? 't' : nx[0] || ''; continue; }
    if (c === 'ー') { const v = out.slice(-1); out = out.slice(0, -1) + ({ a: 'ā', i: 'ī', u: 'ū', e: 'ē', o: 'ō' }[v] || v); continue; }
    if (c === 'ん' || c === 'ン') { out += 'n' + (/^[aiueoy]/.test(KR[n] || '') ? "'" : ''); continue; }
    const small = n && /[ゃゅょャュョぁぃぅぇぉァィゥェォ]/.test(n);
    const base = KR[c];
    if (base == null) { out += c; continue; }
    if (small) {
      const sm = KR[n];
      if (/[ゃゅょャュョ]/.test(n)) out += (/^(shi|chi|ji)$/.test(base) ? base.slice(0, -1) : base.slice(0, -1) + 'y') + sm.slice(-1);
      else out += base.slice(0, -1) + sm;
      i++;
    } else out += base;
  }
  return out.replace(/ou/g, 'ō').replace(/uu/g, 'ū');
}

// ---- Japanese words
const JP_ANY = /[぀-ヿ㐀-鿿豈-﫿々〆ヶ]/;
const KANJI = /[㐀-鿿豈-﫿々〆ヶ]/;
const HIRA_ONLY = /^[぀-ゟ]+$/;
const PARTICLES = new Set(['は', 'が', 'を', 'に', 'で', 'と', 'の', 'も', 'へ', 'や', 'か', 'ね', 'よ', 'から', 'まで', 'より', 'です', 'でした', 'では', 'じゃ', 'には', 'とか', 'など']);
let gloss = null;
function glossary() {
  if (gloss) return gloss;
  gloss = new Map();
  const put = (w, o) => { if (w && !gloss.has(w)) gloss.set(w, o); };
  if (typeof SPEAK !== 'undefined') for (const s of SPEAK) for (const t of s.toks) if (!t.slot && t.lit) put(t.jp, { kana: t.kana, ro: t.ro, m: t.lit });
  if (typeof DECKS !== 'undefined') for (const c of DECKS.kanji.cards) {
    put(c.k, { kana: c.kanaAll, ro: c.r, m: c.m, kanji: true });
    const ex = /^(\S+?)(?:\s+([A-Za-zāīūēō' -]+?))?\s*=\s*(.+)$/.exec(c.n || '');
    if (ex && JP_ANY.test(ex[1])) put(ex[1].replace(/[“”"]/g, ''), { ro: ex[2] || '', m: ex[3].replace(/[“”]/g, '') });
  }
  for (const [en, jp] of Object.values(typeof ALLERGY !== 'undefined' ? ALLERGY : {})) put(jp.replace(/\(.*\)/, ''), { m: en });
  return gloss;
}
let jpSeg = null; const jpMemo = new Map(); // making the word breaker is slow, and the same texts come back on every redraw
function jpUnits(text) {
  let u = jpMemo.get(text); if (!u) { if (jpMemo.size > 2000) jpMemo.clear(); jpMemo.set(text, u = jpSplit(text)); } return u;
}
function jpSplit(text) {
  // Words via the browser's Japanese word breaker, then kanji + trailing kana (okurigana, endings) kept together
  let segs;
  try { segs = [...(jpSeg = jpSeg || new Intl.Segmenter('ja', { granularity: 'word' })).segment(text)].map(s => s.segment); }
  catch { segs = text.match(/[㐀-鿿々〆ヶ]+[぀-ゟ]*|[゠-ヿー]+|[぀-ゟ]+|[^぀-ヿ㐀-鿿々〆ヶ]+/g) || [text]; }
  const out = [];
  for (const s of segs) {
    const prev = out[out.length - 1];
    if (prev && prev.jp && KANJI.test(prev.t) && HIRA_ONLY.test(s) && !PARTICLES.has(s) && !/^(です|でし|じゃ)/.test(s)) { prev.t += s; continue; }
    if (prev && prev.jp && /^[゠-ヿー]+$/.test(prev.t) && /^[゠-ヿー]+$/.test(s)) { prev.t += s; continue; }
    out.push({ t: s, jp: JP_ANY.test(s) });
  }
  return out;
}

// ---- Amounts in the trip currency
const reEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let moneyRe = null, moneyKey = '';
function moneyRegex() {
  const k = trip.cur + '|' + trip.curSym + '|' + trip.home;
  if (k === moneyKey) return moneyRe;
  moneyKey = k; moneyRe = null;
  if (!trip.cur || trip.cur === trip.home) return null;
  const sym = [trip.curSym, trip.cur === 'JPY' ? '￥' : ''].filter(Boolean).map(reEsc).join('|');
  const n = '\\d[\\d,]*(?:\\.\\d+)?';
  const parts = [];
  if (sym) parts.push(`(?:${sym})\\s?(${n})(?:\\s?[–-]\\s?(?:${sym})?\\s?(${n}))?(?![\\d万千])`);
  parts.push(`(${n})(?:\\s?[–-]\\s?(${n}))?\\s?(?:${reEsc(trip.cur)}${trip.cur === 'JPY' ? '|円' : ''})(?![A-Za-z])`);
  moneyRe = new RegExp(parts.join('|'), 'g');
  return moneyRe;
}
const amt = s => +String(s || '').replace(/,/g, '');

// ---- Wrapping text
const TAP_SKIP = 'button,a,input,textarea,select,option,label,svg,script,style,template,code,.fc,.fcgrid,.fcopts,.toks,.alts,.jw,.price,.leaflet-container,.info,.pop,[contenteditable],[data-nojw],.mres';
function tapEnhance(root = document.body) {
  const mre = moneyRegex();
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: n => {
      const v = n.nodeValue;
      if (!v || v.length < 1 || !(JP_ANY.test(v) || (mre && /\d/.test(v)))) return NodeFilter.FILTER_REJECT;
      const p = n.parentElement;
      return !p || p.closest(TAP_SKIP) || p.closest('#pop') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    }
  });
  const nodes = []; if (root.nodeType === 3) return; while (walk.nextNode()) nodes.push(walk.currentNode);
  for (const n of nodes) {
    const v = n.nodeValue, frag = document.createDocumentFragment();
    let last = 0, changed = false;
    const pushText = s => { if (!s) return; if (JP_ANY.test(s)) { for (const u of jpUnits(s)) { if (u.jp) { const b = document.createElement('span'); b.className = 'jw'; b.setAttribute('role', 'button'); b.tabIndex = 0; b.lang = 'ja'; b.dataset.jw = ''; b.textContent = u.t; frag.append(b); changed = true; } else frag.append(u.t); } } else frag.append(s); };
    if (mre) {
      mre.lastIndex = 0; let m;
      while ((m = mre.exec(v))) {
        const lo = m[1] || m[3], hi = m[2] || m[4];
        pushText(v.slice(last, m.index));
        const b = document.createElement('span'); b.className = 'price'; b.setAttribute('role', 'button'); b.tabIndex = 0; b.dataset.price = ''; b.dataset.lo = amt(lo); if (hi) b.dataset.hi = amt(hi); b.textContent = m[0];
        frag.append(b); changed = true; last = m.index + m[0].length;
      }
    }
    pushText(v.slice(last));
    if (changed) n.replaceWith(frag);
  }
}
// Only what changed is read, and before the browser has laid it out, so the page is laid out once and not twice
const tapChanged = ms => {
  const at = new Set(), old = document.getElementById('pop');
  for (const m of ms) { if (m.type === 'characterData') { if (m.target.parentElement) at.add(m.target.parentElement); } else for (const n of m.addedNodes) if (n.nodeType === 3) at.add(m.target); else if (n.nodeType === 1 && !/^(jw|price)$/.test(n.className)) at.add(n); }
  for (const n of at) { if (!n.isConnected || old && old.contains(n)) continue; let p = n.parentElement; while (p && !at.has(p)) p = p.parentElement; if (!p) try { tapEnhance(n); } catch {} }
};
const tapObs = new MutationObserver(tapChanged); tapObs.observe(document.body, { childList: true, subtree: true, characterData: true });
const tapFlush = () => tapChanged(tapObs.takeRecords()); // now, for code that measures or scrolls right after a redraw

// ---- The popover
let popAnchor = null;
function popEl() {
  let p = $('#pop');
  if (!p) { p = document.createElement('div'); p.id = 'pop'; p.className = 'pop'; p.setAttribute('popover', 'manual'); p.setAttribute('role', 'dialog'); }
  const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body; // inside an open sheet, or it would be inert
  if (p.parentElement !== host) { if (p.matches(':popover-open')) p.hidePopover(); host.append(p); }
  return p;
}
function popPlace() {
  const p = $('#pop'); if (!p || !popAnchor || !popAnchor.isConnected) return popClose();
  const a = popAnchor.getBoundingClientRect(), vw = innerWidth, vh = innerHeight, w = p.offsetWidth, h = p.offsetHeight, gap = 10;
  if (a.bottom < 0 || a.top > vh) return popClose();
  const below = vh - a.bottom >= h + gap + 12 || a.top < h + gap + 12;
  const left = Math.max(10, Math.min(vw - w - 10, a.left + a.width / 2 - w / 2));
  p.style.left = left + 'px'; p.style.top = (below ? a.bottom + gap : a.top - gap - h) + 'px';
  p.dataset.side = below ? 'below' : 'above';
  p.style.setProperty('--ax', Math.max(16, Math.min(w - 16, a.left + a.width / 2 - left)) + 'px');
}
function popOpen(anchor, html) {
  const p = popEl();
  if (popAnchor && popAnchor !== anchor) popAnchor.classList.remove('on');
  popAnchor = anchor; anchor.classList.add('on');
  p.innerHTML = html;
  try { if (!p.matches(':popover-open')) p.showPopover(); } catch { p.classList.add('shim'); }
  popPlace();
}
function popSet(html) { const p = $('#pop'); if (p) { p.innerHTML = html; popPlace(); } }
function popClose() {
  const p = $('#pop'); if (popAnchor) popAnchor.classList.remove('on'); popAnchor = null;
  if (p) { try { if (p.matches(':popover-open')) p.hidePopover(); } catch {} p.classList.remove('shim'); }
}
document.addEventListener('pointerdown', e => { if (popAnchor && !e.target.closest('#pop') && !e.target.closest('[data-jw],[data-price],[data-info],[data-tok]')) popClose(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && popAnchor) { popClose(); e.stopPropagation(); } if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.jw,span.price')) { e.preventDefault(); e.target.click(); } }, true);
addEventListener('scroll', () => popAnchor && popPlace(), true);
addEventListener('resize', () => popAnchor && popPlace());

// ---- Popover contents
function pricePop(t) {
  const lo = +t.dataset.lo, hi = t.dataset.hi ? +t.dataset.hi : null, r = rate();
  const N = n => { const v = n * r; return v < 10 ? v.toFixed(2) : Math.round(v).toLocaleString('en'); };
  return `<div class="pp"><div class="pbig">${esc(N(lo))}${hi ? '–' + esc(N(hi)) : ''} ${esc(trip.homeSym)}</div>
    <div class="small muted">${esc(t.textContent.trim())} in ${esc(trip.home)}</div>
    <div class="fine">1 ${esc(trip.cur)} = ${esc(fmtRate(r))} ${esc(trip.home)} · ${esc(fxLine())}</div></div>`;
}
const jdCache = () => store.get('jd', {});
async function jotoba(w) {
  const c = jdCache(); if (c[w]) return c[w];
  const r = await fetch('https://jotoba.de/api/search/words', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: w, language: 'English', no_english: true }) });
  if (!r.ok) throw new Error('jotoba ' + r.status);
  const j = await r.json();
  const words = (j.words || []).slice(0, 3).map(x => ({ k: x.reading.kanji || '', kana: x.reading.kana, m: (x.senses || []).filter(s => !s.language || s.language === 'English').slice(0, 3).map(s => s.glosses.slice(0, 3).join(', ')) }));
  const kanji = (j.kanji || []).slice(0, 8).map(x => ({ k: x.literal, m: (x.meanings || []).slice(0, 4).join(', '), on: (x.onyomi || []).join('、'), kun: (x.kunyomi || []).map(s => s.replace('.', '')).join('、') }));
  const out = { words, kanji, at: Date.now() };
  const keys = Object.keys(c); if (keys.length > 400) for (const k of keys.sort((a, b) => c[a].at - c[b].at).slice(0, 100)) delete c[k];
  c[w] = out; store.set('jd', c); return out;
}
const JP_CREDIT = '<a href="https://jotoba.de" target="_blank" rel="noopener">Jotoba</a> · JMdict';
let popWord = null;
function kanjiChips(w, active) {
  const ks = [...new Set([...w].filter(c => KANJI.test(c)))];
  return ks.length > 1 || (ks.length === 1 && w.length > 1) ? `<div class="pk">${ks.map(k => `<button data-jk="${esc(k)}" lang="ja" aria-pressed="${k === active}">${esc(k)}</button>`).join('')}</div>` : '';
}
function wordHTML(w, d, more) {
  const kana = d && d.kana ? String(d.kana).split(' / ')[0] : '';
  const ro = d && d.ro ? d.ro : kana ? romaji(kana) : '';
  return `<div class="pw"><div class="ph"><span class="pj" lang="ja">${esc(w)}</span>${kana || !KANJI.test(w) ? `<button class="ib" data-jsay="${esc(kana || w)}" aria-label="Listen">${ico('vol', 's')}</button>` : ''}</div>
    ${kana && kana !== w ? `<div class="pr"><span lang="ja">${esc(d.kana)}</span>${ro ? ` · ${esc(ro)}` : ''}</div>` : ro ? `<div class="pr">${esc(ro)}</div>` : ''}
    ${d && d.m ? `<div class="pm">${esc(d.m)}</div>` : ''}${d && d.base ? `<div class="small muted">Dictionary form: <span lang="ja">${esc(d.base)}</span></div>` : ''}${more || ''}
    ${kanjiChips(w)}</div>`;
}
async function jwPop(t, w) {
  popWord = w;
  const local = glossary().get(w);
  // Opening a word's breakdown says the word (its reading when known; the speech engine reads kanji words as written)
  if (local && (local.m || local.kana)) { popOpen(t, wordHTML(w, local)); speak(local.kana ? String(local.kana).split(' / ')[0] : w); return; }
  popOpen(t, wordHTML(w, null, `<div class="small muted">${navigator.onLine ? 'Looking it up…' : 'Connect to the internet to look this up.'}</div>`));
  if (!navigator.onLine) return speak(w);
  try {
    const r = await jotoba(w); if (popWord !== w || popAnchor !== t) return;
    const x = r.words.find(x => x.k === w || x.kana === w) || r.words[0];
    speak(x && (x.k === w || x.kana === w) && x.kana ? x.kana : w);
    if (!x) return popSet(wordHTML(w, null, `<div class="small muted">No dictionary entry found.</div>`));
    const base = x.k && x.k !== w && x.kana !== w ? x.k : '';
    popSet(wordHTML(w, { kana: x.kana !== w ? x.kana : '', m: x.m.join('; '), base }, `<div class="fine" style="margin-top:6px">${JP_CREDIT}</div>`));
  } catch { if (popWord === w) { popSet(wordHTML(w, null, `<div class="small muted">Couldn’t look it up just now.</div>`)); speak(w); } }
}
async function jkPop(k) {
  const w = popWord || k, L = glossary().get(k), back = `<button class="linkbtn" data-jback>‹ ${esc(w)}</button>`;
  const show = d => popSet(`<div class="pw">${w !== k ? back : ''}<div class="ph"><span class="pj" lang="ja">${esc(k)}</span></div>
    ${d.r ? `<div class="pr">${esc(d.r)}</div>` : ''}${d.m ? `<div class="pm">${esc(d.m)}</div>` : ''}${d.note ? `<div class="fine">${d.note}</div>` : ''}${kanjiChips(w, k)}</div>`);
  if (L && L.kanji) return show({ r: L.kana + ' · ' + L.ro, m: L.m });
  show({ note: navigator.onLine ? 'Looking it up…' : 'Connect to the internet to look this up.' });
  try {
    const r = await jotoba(w); let x = r.kanji.find(x => x.k === k);
    if (!x) x = (await jotoba(k)).kanji.find(x => x.k === k);
    if (popWord !== w) return;
    show(x ? { r: [x.kun, x.on].filter(Boolean).join(' / '), m: x.m, note: JP_CREDIT } : { note: 'No entry found.' });
  } catch { show({ note: 'Couldn’t look it up just now.' }); }
}
function tokPop(t, i, j) {
  const k = SPEAK[i].toks[j]; popWord = k.jp;
  popOpen(t, wordHTML(k.jp, k.slot ? { m: k.lit || 'Put your own word here' } : { kana: k.kana, ro: k.ro, m: k.lit }));
  if (!k.slot) speak(k.kana);
}

// Clicks for the popover (kept apart from the main handler; the main ACT selector stays as it is)
document.addEventListener('click', e => {
  const t = e.target.closest('[data-jw],[data-info],[data-jk],[data-jback],[data-jsay],span.price[data-price]'); if (!t) return;
  e.stopPropagation(); e.preventDefault();
  const d = t.dataset;
  if (d.jw != null) { if (popAnchor === t) return popClose(); return jwPop(t, t.textContent.trim()); }
  if (d.price != null) { if (popAnchor === t) return popClose(); return popOpen(t, pricePop(t)); }
  if (d.info != null) { if (popAnchor === t) return popClose(); const tp = t.nextElementSibling; return popOpen(t, `<div class="pi">${tp && tp.tagName === 'TEMPLATE' ? tp.innerHTML : ''}</div>`); }
  if (d.jk != null) return jkPop(d.jk);
  if (d.jback != null) { const a = popAnchor, w = popWord; if (a && a.matches('[data-tok]')) { const [i, j] = a.dataset.tok.split('.').map(Number); return tokPop(a, i, j); } return a && jwPop(a, w); }
  if (d.jsay != null) return speak(d.jsay);
}, true);
