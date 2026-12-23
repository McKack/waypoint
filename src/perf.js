// ============ SMOOTHNESS TEST ============
// Settings → Smoothness: records 20 seconds of normal use on this phone and says how many frames came late and what was
// running then. Phone: real frame times from Android (AppInfo.frames, FrameMetrics: page, map surface and GPU). Page: frame
// gaps, and long frames with the script behind them (Long Animation Frames). Stays on the phone (store `perf`).
let pfRun = null;
function pfHTML() {
  const r = store.peek('perf', null), n = r && r.native, rows = [];
  if (n && n.n) rows.push(['Frames drawn', `${n.n}, ${n.late} late (${(n.late / n.n * 100).toFixed(1)}%)`], ['Time per frame', `${n.p50} ms, slowest 5% ${n.p95} ms, worst ${n.max} ms`], ...(n.gpu95 ? [['Graphics chip', `slowest 5% ${n.gpu95} ms`]] : []), ['Screen', `${n.hz} Hz`]);
  if (r) rows.push(['Page', `${r.fps} per second, longest pause ${r.gap} ms`], ...r.slow.map(x => [`${x.ms} ms`, x.what]));
  return `<div class="row between"><span>${ico('sync', 's')} ${pfRun ? 'Recording: use the app as usual' : 'Smoothness test'}</span>${info('Records 20 seconds of normal use and lists frames that came late. Nothing is sent anywhere; copy the result to share it.')}</div>
    ${rows.length && !pfRun ? `<div class="small" style="margin-top:8px">${rows.map(([a, b]) => `<div class="row between" style="gap:12px;align-items:flex-start"><span class="muted">${esc(a)}</span><b style="text-align:end;overflow-wrap:anywhere">${esc(b)}</b></div>`).join('')}</div>` : ''}
    <div class="btns">${pfRun ? '' : `<button class="btn tonal" data-pf="run">Start</button>${r ? `<button class="btn plain" data-pf="copy">Copy result</button>` : ''}`}</div>
    ${NATIVE ? `<label class="row" style="gap:10px;font-weight:600;margin-top:8px"><input type="checkbox" data-maprest${store.get('mapRest', true) ? ' checked' : ''}>Rest the map while it’s still ${info('Stops drawing the map a second after it settles; the last picture stays until you touch it. Turn off if the map flickers or goes blank.')}</label><label class="row" style="gap:10px;font-weight:600;margin-top:8px"><input type="checkbox" data-glassmove${store.get('glassMove', true) ? ' checked' : ''}>Glass follows the map ${info('The colours behind the drawer, search bar and tabs slide along when you move the map. Turn off if moving the map feels slow.')}</label>` : ''}`;
}
const pfShow = () => { const el = $('#pf'); if (el) el.innerHTML = pfHTML(); };
async function pfStart() {
  if (pfRun) return;
  const gaps = [], slow = [], t0 = performance.now(); let last = t0;
  pfRun = true; pfShow(); toast('Recording for 20 seconds. Use the app as usual.');
  const tick = t => { gaps.push(t - last); last = t; if (pfRun) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  let po = null;
  try { po = new PerformanceObserver(l => l.getEntries().forEach(e => { const s = [...e.scripts].sort((a, b) => b.duration - a.duration)[0]; slow.push({ ms: Math.round(e.duration), what: `${view}: ${s ? `${s.sourceFunctionName || s.invoker || 'script'} ${Math.round(s.duration)} ms` : 'drawing'}, layout ${Math.round(e.startTime + e.duration - (e.styleAndLayoutStart || e.startTime + e.duration))} ms` }); })); po.observe({ type: 'long-animation-frame' }); } catch {}
  const pl = nPlug('AppInfo'); let native = null;
  if (pl) try { await pl.frames({ on: true }); } catch {}
  await new Promise(r => setTimeout(r, 2e4));
  if (pl) try { native = await pl.frames({ on: false }); } catch {}
  pfRun = null; if (po) po.disconnect();
  const g = gaps.slice(2);
  store.set('perf', { at: Date.now(), native, fps: Math.round(g.length / ((last - t0) / 1000)), gap: Math.round(Math.max(0, ...g)), slow: slow.sort((a, b) => b.ms - a.ms).slice(0, 6) });
  pfShow(); toast('Smoothness test done. The result is in Settings.');
}
function pfDo(k) {
  if (k === 'run') return pfStart();
  const r = store.get('perf', null); if (r) navigator.clipboard.writeText('Waypoko smoothness ' + JSON.stringify(r)).then(() => toast('Copied'), () => toast('Couldn’t copy'));
}
function pfRest(on) { store.set('mapRest', on); if (bigMap && bigMap.native) bigMap.rest(); }
