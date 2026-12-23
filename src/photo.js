// ============ PHOTOS ON ENTRIES ============
// Kept small: at most 1080 px on the shortest side, JPEG quality 75. Made from the picked file, not from the copy that was
// read for text, so it's only compressed once; drawing it again also drops the location and other data a camera adds
const PHOTO_SHORT = 1080, PHOTO_LONG = 8000, PHOTO_Q = .75;
async function photoCopy(blob, file) {
  let bmp; try { bmp = await createImageBitmap(file && /^image\//.test(file.type) ? file : blob); } catch { bmp = await createImageBitmap(blob); }
  const k = Math.min(1, PHOTO_SHORT / Math.min(bmp.width, bmp.height), PHOTO_LONG / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const out = await new Promise(r => c.toBlob(r, 'image/jpeg', PHOTO_Q)); if (!out) throw new Error('No picture');
  return out;
}
// The viewer: 100% = the whole picture fits the screen. s = zoom, x/y = how far its middle is from the middle of the screen, px
let pv = null;
function photoView(img) {
  if (!img || !img.src) return;
  const d = $('#photo'), id = img.dataset.idb || '', x = items.find(i => (i.photos || []).some(p => p.id === (id || img.dataset.pid)));
  const name = x ? x.no || x.name || 'Photo' : 'Photo', el = $('#photo-i');
  pv = { id, src: img.src, name, s: 1, x: 0, y: 0, raf: 0 };
  $('#photo-t').textContent = name; el.style.transform = ''; el.src = img.src; pvLabel(); d.showModal(); mapTouchArea();
}
const pvLabel = () => { const b = $('#photo [data-pz=fit]'), t = Math.round(pv.s * 100) + '%'; if (b.textContent !== t) { b.textContent = t; b.setAttribute('aria-label', `Zoom ${t}. Tap to fit the screen`); } $('#photo [data-pz=out]').disabled = pv.s <= 1.001; $('#photo [data-pz="in"]').disabled = pv.s >= pvMax() - .001; };
// Up to twice the picture's own pixels, and at least 5 times
function pvMax() { const el = $('#photo-i'); return Math.max(5, el.offsetWidth ? 2 * el.naturalWidth / el.offsetWidth : 5); }
function pvPut(anim) {
  const el = $('#photo-i'), box = $('#photo-b'); if (!pv) return;
  pv.s = Math.min(pvMax(), Math.max(1, pv.s));
  const mx = Math.max(0, (el.offsetWidth * pv.s - box.clientWidth) / 2), my = Math.max(0, (el.offsetHeight * pv.s - box.clientHeight) / 2);
  pv.x = Math.min(mx, Math.max(-mx, pv.x)); pv.y = Math.min(my, Math.max(-my, pv.y));
  el.classList.toggle('anim', !!anim); el.style.transform = `translate(${pv.x.toFixed(1)}px,${pv.y.toFixed(1)}px) scale(${pv.s.toFixed(4)})`; pvLabel();
}
// Zoom to s, keeping the spot at cx, cy (from the middle of the screen) where it is
function pvZoom(s, cx = 0, cy = 0, anim = true) { s = Math.min(pvMax(), Math.max(1, s)); const k = s / pv.s; pv.x = cx - (cx - pv.x) * k; pv.y = cy - (cy - pv.y) * k; pv.s = s; pvPut(anim); }
{
  const box = $('#photo-b'), pts = new Map(); let last = null, tap = 0, tx = 0, ty = 0, moved = 0;
  const mid = () => { const l = [...pts.values()], n = l.length; return { x: l.reduce((a, p) => a + p.x, 0) / n, y: l.reduce((a, p) => a + p.y, 0) / n, d: n > 1 ? Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) : 0 }; };
  const at = e => { const r = box.getBoundingClientRect(); return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }; };
  // Fingers only record where they are; one animation frame moves the picture
  const frame = () => {
    if (!pv) return; pv.raf = 0; if (!pts.size || !last) return; const m = mid();
    pv.x += m.x - last.x; pv.y += m.y - last.y;
    if (m.d && last.d) pvZoom(pv.s * m.d / last.d, m.x, m.y, false); else pvPut();
    last = m;
  };
  const flush = () => { if (pv && pv.raf) { cancelAnimationFrame(pv.raf); frame(); } };
  box.addEventListener('pointerdown', e => { if (!pv || pts.size > 1) return; flush(); try { box.setPointerCapture(e.pointerId); } catch {} pts.set(e.pointerId, at(e)); if (pts.size === 1) moved = 0; else moved = 99; last = mid(); });
  box.addEventListener('pointermove', e => { const p = pts.get(e.pointerId); if (!p || !pv) return; const q = at(e); moved += Math.hypot(q.x - p.x, q.y - p.y); pts.set(e.pointerId, q); if (!pv.raf) pv.raf = requestAnimationFrame(frame); });
  const up = e => {
    if (!pts.has(e.pointerId)) return; flush(); const p = pts.get(e.pointerId); pts.delete(e.pointerId); last = pts.size ? mid() : null;
    if (e.type !== 'pointerup' || pts.size || moved > 10) return;
    if (e.timeStamp - tap < 320 && Math.hypot(p.x - tx, p.y - ty) < 40) { tap = 0; pvZoom(pv.s > 1.05 ? 1 : 2.5, p.x, p.y); } else { tap = e.timeStamp; tx = p.x; ty = p.y; } // double tap
  };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.addEventListener('wheel', e => { e.preventDefault(); if (pv) { const p = at(e); pvZoom(pv.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2), p.x, p.y, false); } }, { passive: false });
  addEventListener('resize', () => { if ($('#photo').open) pvPut(); });
  $('#photo').addEventListener('close', () => { pts.clear(); last = null; if (pv && pv.raf) cancelAnimationFrame(pv.raf); pv = null; $('#photo-i').removeAttribute('src'); mapTouchArea(); });
}
const pvStep = k => k === 'fit' ? pvZoom(1) : pvZoom(pv.s * (k === 'in' ? 1.5 : 1 / 1.5));
const pvBlob = async () => (pv.id && await getPhoto(pv.id)) || (await fetch(pv.src)).blob();
const pvFile = b => (pv.name.replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Photo') + (/png/.test(b.type) ? '.png' : '.jpg');
function pvSaveWeb(b, name) { const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
async function pvShare() {
  try {
    const b = await pvBlob(), name = pvFile(b);
    if (NATIVE) return await nShareBlob(b, name);
    const f = new File([b], name, { type: b.type || 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f] }); else { pvSaveWeb(b, name); toast('Sharing isn’t available here, so it was downloaded'); }
  } catch (e) { if (!/cancel|abort/i.test(String(e && (e.name + ' ' + e.message)))) toast('Couldn’t share the photo'); }
}
async function pvDownload() {
  try {
    const b = await pvBlob(), name = pvFile(b);
    if (!NATIVE) return pvSaveWeb(b, name);
    const r = await nPlug('AppInfo').savePhoto({ data: await blobB64(b), name, type: b.type || 'image/jpeg' });
    if (r && r.old) return await nShareBlob(b, name); // Android 9 and older: pick where to save it
    toast('Saved to Pictures/Waypoko');
  } catch (e) { if (!/cancel|abort/i.test(String(e && e.message))) toast('Couldn’t save the photo'); }
}
// Android's share sheet, with a copy in the app's cache (the copies from earlier shares are cleared first)
async function nShareBlob(b, name) {
  try { await NP.fs.rmdir({ path: 'share', directory: 'CACHE', recursive: true }); } catch {}
  const r = await NP.fs.writeFile({ path: 'share/' + name, data: (await blobB64(b)).replace(/^data:[^,]*,/, ''), directory: 'CACHE', recursive: true });
  await NP.share.share({ files: [r.uri], dialogTitle: 'Share photo' });
}
